// @ts-check
/**
 * 常驻服务：`wguard serve` 的实现主体。
 *
 * 一个进程里同时干四件事：
 *
 *   1. mDNS —— 把自己广播出去（TXT 带指纹），并持续浏览别人；
 *   2. TLS 监听 —— 在 listenPort 上接已配对设备的连接（IPv4 / IPv6 各自可关，
 *      默认只接受局域网来源，见 core/config.js 与 doc/service.md）；
 *   3. 入站会话 —— 处理 repo.query / channel.open / sync.pullRequest 等请求；
 *   4. 本地 IPC —— 接受 CLI 发来的 ServiceRequest，交给 kernel.dispatch() 执行。
 *
 * 串行模型（全部不允许并发）：同一时刻只处理一个请求，无论它来自 IPC 还是对端设备。
 *   - 空闲   → 接单，置为忙，记下正在处理的仓库；
 *   - 忙     → 新到的请求立刻回 WG_SERVICE_BUSY，不排队；
 *   - 完成   → 置为空闲，记下 lastRequest（命令、仓库、时间）。
 *
 * 它退出后，这台设备对别人就是「找不到、连不上」，但本机 CLI 仍然可以自行运行命令。
 */

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { ErrorCode, WgError } from "../core/errors.js";
import { forbidInteractive } from "../core/interactive.js";
import { MessageType } from "../protocol/messages.js";
import { createDeviceCertificate } from "../transport/tls.js";
import { listenSessions } from "../transport/session.js";
import { pullFromChannel, runGit } from "../repos/gitRunner.js";
import { ipcEndpointOf, startIpcServer } from "./ipc.js";
import { dispatch, toErrorResult } from "./kernel.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").ServiceRequest} ServiceRequest
 * @typedef {import("../types.js").ServiceStatus} ServiceStatus
 * @typedef {import("../types.js").CommandResult} CommandResult
 * @typedef {import("../transport/session.js").Session} Session
 * @typedef {import("../transport/session.js").SelfMaterial} SelfMaterial
 * @typedef {import("../transport/tls.js").DeviceCertificate} DeviceCertificate
 * @typedef {import("../protocol/messages.js").WgMessage} WgMessage
 */

/**
 * 常驻服务。
 */
export class ServiceHost
{
    /**
     * @param {{ context: AppContext }} options 参数
     */
    constructor(options)
    {
        /** @type {AppContext} */
        this.context = options.context;
        /** @type {AppContext} */
        this.context.service = this;

        /** @type {boolean} */
        this.running = false;
        /** @type {boolean} */
        this.busy = false;
        /** @type {string | null} */
        this.currentRepo = null;
        /** @type {string | null} */
        this.currentCommand = null;
        /** @type {{ command: string, repoName: string | null, at: number } | null} */
        this.lastRequest = null;

        /** @type {SelfMaterial | null} */
        this.self = null;
        /** @type {DeviceCertificate | null} */
        this.certificate = null;
        /** @type {{ port: number, host: string, close: () => Promise<void> }[]} */
        this.listeners = [];
        /** @type {{ close: () => Promise<void> } | null} */
        this.ipcServer = null;
    }

    /**
     * 启动：载入身份/配对/托管 → 签证书 → 起 TLS 监听 → 起 IPC → 注册 mDNS。
     *
     * @returns {Promise<void>} 启动完成
     */
    async start()
    {
        if (this.running)
        {
            return;
        }

        // 常驻服务进程不读终端：之后任何提问都会抛错，而不是卡在读 stdin 上
        forbidInteractive();

        const context = this.context;
        const config = context.config;

        await context.registry.load();
        await context.repos.load();

        const material = await context.identity.material();
        /** @type {SelfMaterial} */
        const self =
        {
            fingerprint: material.fingerprint,
            publicKeyPem: material.publicKeyPem,
            privateKeyPem: material.privateKeyPem,
            deviceId: material.deviceId,
            alias: material.alias,
            protocolVersion: config.protocolVersion
        };
        this.self = self;

        try
        {
            this.certificate = await createDeviceCertificate(
                {
                    fingerprint: material.fingerprint,
                    privateKeyPem: material.privateKeyPem,
                    publicKeyPem: material.publicKeyPem
                }
            );
        }
        catch (error)
        {
            throw new WgError(ErrorCode.IO_ERROR, "无法生成本机 TLS 证书", { cause: error });
        }

        /** @type {{ port: number, host: string, close: () => Promise<void> }[]} */
        const listeners = [];
        try
        {
            if (config.listenIpv4)
            {
                listeners.push(await this.listenOn("0.0.0.0", false));
            }
            if (config.listenIpv6)
            {
                listeners.push(await this.listenOn("::", true));
            }
        }
        catch (error)
        {
            await Promise.all(listeners.map((listener) => listener.close().catch(() => undefined)));
            throw new WgError(ErrorCode.IO_ERROR, `无法监听端口 ${config.listenPort}：${describeError(error)}`, { cause: error });
        }
        this.listeners = listeners;

        this.ipcServer = await startIpcServer(
            {
                endpoint: ipcEndpointOf(context.paths),
                handler: (request) => this.handleRequest(request),
                logger: context.logger
            }
        );

        await context.discovery.start();

        await fs.mkdir(context.paths.runtimeDir, { recursive: true, mode: 0o700 });
        await fs.writeFile(path.join(context.paths.runtimeDir, "service.pid"), `${process.pid}\n`, { mode: 0o600 });

        this.running = true;
        context.logger.info("常驻服务已启动，端口 %d", config.listenPort);
    }

    /**
     * 在一个指定地址上起 TLS 监听。
     *
     * @param {string} host 监听地址
     * @param {boolean} ipv6Only 是否只接受 IPv6
     * @returns {Promise<{ port: number, host: string, close: () => Promise<void> }>} 监听句柄
     */
    async listenOn(host, ipv6Only)
    {
        const config = this.context.config;
        if (this.self === null || this.certificate === null)
        {
            throw new WgError(ErrorCode.IO_ERROR, "常驻服务尚未初始化完成");
        }

        return await listenSessions(
            {
                port: config.listenPort,
                host,
                ipv6Only,
                allowExternal: config.allowExternal,
                self: this.self,
                certificate: this.certificate,
                logger: this.context.logger,
                onSession: (session) => this.handleSession(session)
            }
        );
    }

    /**
     * 停止：注销 mDNS → 关 TLS 监听 → 关 IPC → 清 pid 文件。
     *
     * @returns {Promise<void>} 停止完成
     */
    async stop()
    {
        if (!this.running)
        {
            return;
        }
        this.running = false;

        await this.context.discovery.stop();

        for (const listener of this.listeners)
        {
            try
            {
                await listener.close();
            }
            catch (error)
            {
                this.context.logger.debug("关闭监听失败：%s", describeError(error));
            }
        }
        this.listeners = [];

        if (this.ipcServer !== null)
        {
            try
            {
                await this.ipcServer.close();
            }
            catch (error)
            {
                this.context.logger.debug("关闭 IPC 失败：%s", describeError(error));
            }
            this.ipcServer = null;
        }

        try
        {
            await fs.unlink(path.join(this.context.paths.runtimeDir, "service.pid"));
        }
        catch
        {
            // 文件不在就算了
        }

        try
        {
            await this.context.channels.stop();
        }
        catch (error)
        {
            this.context.logger.debug("关闭通道服务失败：%s", describeError(error));
        }
    }

    /**
     * 当前是否在运行。
     *
     * @returns {boolean} 运行中返回 true
     */
    isRunning()
    {
        return this.running;
    }

    /**
     * 当前状态（只有三样：是否忙、正在请求哪个项目、最近请求）。
     *
     * `excludeCommand` 用于"自己查自己"：例如 `status` 自己就在忙的这次请求里，
     * 传 "status" 让报告忽略自己这一条，看到的是真实的状态。
     *
     * @param {string | null} [excludeCommand] 忽略指定命令造成的忙碌
     * @returns {ServiceStatus} 状态
     */
    describe(excludeCommand = null)
    {
        const selfBusy = this.busy && this.currentCommand !== excludeCommand;
        return {
            busy: selfBusy,
            currentRepo: selfBusy ? this.currentRepo : null,
            lastRequest: this.lastRequest
        };
    }

    /**
     * 串行闸门：同一时刻只允许一个任务。
     *
     * @template T
     * @param {{ command: string, repoName?: string | null }} owner 任务描述（用于状态与最近请求）
     * @param {() => Promise<T>} task 要执行的任务
     * @returns {Promise<T>} 任务结果
     * @throws {WgError} 已经有任务在跑时抛 WG_SERVICE_BUSY
     */
    async runExclusive(owner, task)
    {
        if (this.busy)
        {
            throw new WgError(ErrorCode.SERVICE_BUSY, `常驻服务正忙（正在处理：${this.currentRepo ?? this.currentCommand ?? "…"}）`);
        }

        this.busy = true;
        this.currentRepo = owner.repoName ?? null;
        this.currentCommand = owner.command;

        try
        {
            return await task();
        }
        finally
        {
            this.busy = false;
            this.currentRepo = null;
            this.currentCommand = null;
            this.lastRequest = { command: owner.command, repoName: owner.repoName ?? null, at: Date.now() };
        }
    }

    /**
     * 处理一条来自 CLI 的 IPC 请求（走串行闸门 → 统一入口 dispatch）。
     *
     * @param {ServiceRequest} request 请求
     * @returns {Promise<CommandResult>} 结果（不抛异常）
     */
    async handleRequest(request)
    {
        try
        {
            return await this.runExclusive(
                { command: request.command, repoName: repositoryOfRequest(request) },
                () => dispatch(this.context, request)
            );
        }
        catch (error)
        {
            return toErrorResult(error);
        }
    }

    /**
     * 处理一条入站会话：逐条读消息，串行执行，处理完关连接。
     *
     * @param {Session} session 已握手的会话
     * @returns {Promise<void>} 处理完成
     */
    async handleSession(session)
    {
        let detached = false;
        try
        {
            for await (const message of session.messages())
            {
                const outcome = await this.handleInbound(session, message);
                if (outcome === "detached")
                {
                    detached = true;
                    break;
                }
            }
        }
        finally
        {
            if (!detached)
            {
                await session.close();
            }
        }
    }

    /**
     * 处理一条入站消息：过串行闸门，失败就把 error 消息回给对方。
     *
     * @param {Session} session 会话
     * @param {WgMessage} message 消息
     * @returns {Promise<"detached" | "continue">} 是否把会话交给别的流程（目前只有配对会这样）
     */
    async handleInbound(session, message)
    {
        const repoName = typeof message.payload.repoName === "string" ? message.payload.repoName : null;

        try
        {
            return await this.runExclusive(
                { command: `inbound:${message.type}`, repoName },
                () => this.dispatchInbound(session, message)
            );
        }
        catch (error)
        {
            const code = error instanceof WgError ? error.code : ErrorCode.UNEXPECTED;
            const text = error instanceof Error ? error.message : String(error);
            try
            {
                await session.send(MessageType.ERROR, { code, message: text });
            }
            catch
            {
                // 对方已经走了，不用再报
            }
            return "continue";
        }
    }

    /**
     * 入站消息分发。
     *
     * @param {Session} session 会话
     * @param {WgMessage} message 消息
     * @returns {Promise<"detached" | "continue">} 是否把会话从普通请求循环里摘出去
     */
    async dispatchInbound(session, message)
    {
        if (message.type === MessageType.PAIR_BEGIN)
        {
            return await this.context.pairing.handleInbound(session, message);
        }

        const paired = this.context.registry.findPaired(session.peerFingerprint);
        if (paired === null)
        {
            throw new WgError(ErrorCode.PEER_NOT_PAIRED, "没有配对过的设备不能发这种消息");
        }

        if (message.type === MessageType.REPO_QUERY)
        {
            const repoName = typeof message.payload.repoName === "string" ? message.payload.repoName : "";
            const hosted = await this.context.repos.has(repoName);
            await session.send(MessageType.REPO_QUERY_RESULT, { repoName, hosted });
            return "continue";
        }

        if (message.type === MessageType.CHANNEL_OPEN)
        {
            const repoName = typeof message.payload.repoName === "string" ? message.payload.repoName : "";
            try
            {
                const grant = await this.context.channels.openReadOnlyChannel(
                    {
                        repoName,
                        peerFingerprint: session.peerFingerprint,
                        advertiseHost: session.socket.localAddress ?? "127.0.0.1"
                    }
                );
                await session.send(
                    MessageType.CHANNEL_GRANT,
                    { token: grant.token, url: grant.url, mode: grant.mode, expiresAt: grant.expiresAt, repoName }
                );
            }
            catch (error)
            {
                await session.send(MessageType.CHANNEL_DENY, { reason: error instanceof Error ? error.message : String(error) });
            }
            return "continue";
        }

        if (message.type === MessageType.CHANNEL_CLOSE)
        {
            const token = typeof message.payload.token === "string" ? message.payload.token : "";
            await this.context.channels.revoke(token);
            return "continue";
        }

        if (message.type === MessageType.SYNC_PULL_REQUEST)
        {
            await this.handleSyncPullRequest(session, message);
            return "continue";
        }

        throw new WgError(ErrorCode.PROTOCOL_ERROR, `暂不支持的消息：${message.type}`);
    }

    /**
     * 处理对端的「请从我这里 pull」请求（对方 push，我方作为接收方）。
     *
     * @param {Session} session 会话
     * @param {WgMessage} message 消息
     * @returns {Promise<void>} 处理完成
     */
    async handleSyncPullRequest(session, message)
    {
        const repoName = typeof message.payload.repoName === "string" ? message.payload.repoName : "";
        const url = typeof message.payload.url === "string" ? message.payload.url : "";
        const branch = typeof message.payload.branch === "string" ? message.payload.branch : undefined;

        const workspace = await this.context.repos.findByName(repoName);
        if (workspace === null)
        {
            await session.send(MessageType.SYNC_PULL_RESULT, { ok: false, updated: false, message: "本机没有托管这个仓库" });
            return;
        }
        if (url.length === 0)
        {
            await session.send(MessageType.SYNC_PULL_RESULT, { ok: false, updated: false, message: "请求里缺少通道地址" });
            return;
        }

        try
        {
            const before = await headOf(workspace.path);
            await pullFromChannel(workspace, url, { branch });
            const after = await headOf(workspace.path);
            await session.send(MessageType.SYNC_PULL_RESULT, { ok: true, updated: before !== after, message: "" });
        }
        catch (error)
        {
            await session.send(
                MessageType.SYNC_PULL_RESULT,
                { ok: false, updated: false, message: error instanceof Error ? error.message : String(error) }
            );
        }
    }
}

/**
 * 从请求里猜一个"正在请求哪个项目"的值（pull / push 的第一个位置参数）。
 *
 * @param {ServiceRequest} request 请求
 * @returns {string | null} 仓库名或 null
 */
function repositoryOfRequest(request)
{
    if (request.command === "pull" || request.command === "push")
    {
        return request.args[0] ?? null;
    }
    return null;
}

/**
 * @param {unknown} error 任意错误
 * @returns {string} 描述文本
 */
function describeError(error)
{
    return error instanceof Error ? error.message : String(error);
}

/**
 * 取当前 HEAD 提交号。
 *
 * @param {string} directory 工作区路径
 * @returns {Promise<string>} 提交号（取不到时为空串）
 */
async function headOf(directory)
{
    const result = await runGit(["rev-parse", "HEAD"], { cwd: directory, timeoutMs: 10_000 });
    return result.code === 0 ? result.stdout.trim() : "";
}
