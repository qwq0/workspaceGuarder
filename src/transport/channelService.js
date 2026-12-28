// @ts-check
/**
 * 只读通道服务。
 *
 * 通道是「对某个已配对设备、对某个托管仓库、在有限时间内开放的一次性只读 Git 入口」：
 *
 *   - 本机为对端建通道时，在本机网卡上开一个只服务该仓库的 Git 智能 HTTP 端点，
 *     只实现 info/refs?service=git-upload-pack 与 git-upload-pack 这两个只读接口；
 *     任何 receive-pack（push）请求一律 403。
 *   - 令牌（token）一次一发，绑定对端指纹、仓库名与过期时间；过期或对端断开后立即失效。
 *   - 通道只在内存中登记，不落盘，进程退出即全部失效。
 *
 * URL 形如：http://<本机地址>:<端口>/ch/<token>/<repoName>.git
 * 地址取「对端连进来时用的本地地址」（socket.localAddress），保证对端能访问到。
 */

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import zlib from "node:zlib";
import { ErrorCode, WgError } from "../core/errors.js";
import process from "node:process";
import { isAllowedSource } from "./access.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").ChannelGrant} ChannelGrant
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/** 只读广告前缀（pkt-line）。 */
const ADVERTISE_PREFIX = "001e# service=git-upload-pack\n0000";

/**
 * 只读通道服务。
 */
export class ChannelService
{
    /**
     * @param {Pick<AppContext, "config" | "logger" | "identity" | "repos">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["config"]} */
        this.config = deps.config;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {AppContext["identity"]} */
        this.identity = deps.identity;
        /** @type {AppContext["repos"]} */
        this.repos = deps.repos;
        /** @type {Map<string, ChannelGrant>} */
        this.grants = new Map();
        /** @type {http.Server | null} */
        this.server = null;
        /** @type {number} */
        this.port = 0;
    }

    /**
     * 为本机托管的一个仓库开启只读通道。
     *
     * @param {{ repoName: string, peerFingerprint: Fingerprint, advertiseHost?: string }} request 通道参数
     * @returns {Promise<ChannelGrant>} 通道授权（含令牌与访问 URL）
     * @throws {WgError} 仓库不存在时抛 WG_WORKSPACE_NOT_FOUND
     */
    async openReadOnlyChannel(request)
    {
        await this.ensureServer();

        const workspace = await this.repos.findByName(request.repoName);
        if (workspace === null)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_FOUND, `本机没有托管仓库：${request.repoName}`);
        }

        const token = crypto.randomBytes(16).toString("hex");
        const issuedAt = Date.now();
        const host = request.advertiseHost ?? "127.0.0.1";
        const authority = host.includes(":") ? `[${host}]` : host;

        /** @type {ChannelGrant} */
        const grant =
        {
            token,
            repoName: request.repoName,
            mode: "read-only",
            peerFingerprint: request.peerFingerprint,
            url: `http://${authority}:${this.port}/ch/${token}/${encodeURIComponent(request.repoName)}.git`,
            issuedAt,
            expiresAt: issuedAt + this.config.channelTtlSeconds * 1000
        };

        this.grants.set(token, grant);
        return grant;
    }

    /**
     * 立即吊销一条通道。
     *
     * @param {string} token 通道令牌
     * @returns {Promise<void>} 吊销完成
     */
    async revoke(token)
    {
        this.grants.delete(token);
    }

    /**
     * 列出当前仍然有效的通道。
     *
     * @returns {ChannelGrant[]} 通道列表
     */
    listActive()
    {
        const now = Date.now();
        return [...this.grants.values()].filter((grant) => grant.expiresAt > now);
    }

    /**
     * 校验并返回令牌对应的通道授权。
     *
     * @param {string} token 通道令牌
     * @returns {ChannelGrant} 通道授权
     * @throws {WgError} 无效或过期时抛 WG_CHANNEL_EXPIRED
     */
    requireGrant(token)
    {
        const grant = this.grants.get(token);
        if (grant === undefined || grant.expiresAt <= Date.now())
        {
            throw new WgError(ErrorCode.CHANNEL_EXPIRED, "通道不存在或已过期");
        }
        return grant;
    }

    /**
     * 清理已过期的通道。
     *
     * @returns {Promise<void>} 清理完成
     */
    async prune()
    {
        const now = Date.now();
        for (const [token, grant] of this.grants)
        {
            if (grant.expiresAt <= now)
            {
                this.grants.delete(token);
            }
        }
    }

    /**
     * 停止通道服务并关闭监听端口。
     *
     * @returns {Promise<void>} 停止完成
     */
    async stop()
    {
        this.grants.clear();
        const server = this.server;
        this.server = null;
        this.port = 0;
        if (server !== null)
        {
            await new Promise((resolve) => server.close(() => resolve(undefined)));
        }
    }

    /**
     * 懒启动 HTTP 服务（监听所有地址，靠来源过滤 + 令牌保护）。
     *
     * @returns {Promise<void>} 启动完成
     */
    async ensureServer()
    {
        if (this.server !== null)
        {
            return;
        }

        const server = http.createServer((request, response) =>
        {
            void this.handleRequest(request, response);
        });

        await new Promise((resolve, reject) =>
        {
            server.once("error", reject);
            server.listen(0, "::", () =>
            {
                server.off("error", reject);
                resolve(undefined);
            });
        });

        const address = server.address();
        this.port = typeof address === "object" && address !== null ? address.port : 0;
        this.server = server;
    }

    /**
     * 处理一个通道 HTTP 请求。
     *
     * @param {http.IncomingMessage} request 请求
     * @param {http.ServerResponse} response 响应
     * @returns {Promise<void>} 处理完成
     */
    async handleRequest(request, response)
    {
        try
        {
            const remote = request.socket.remoteAddress ?? "";
            if (!isAllowedSource(remote, this.config.allowExternal))
            {
                deny(response, 403);
                return;
            }

            const url = new URL(request.url ?? "/", "http://localhost");
            const parts = url.pathname.split("/").filter((part) => part.length > 0);
            if (parts.length < 4 || parts[0] !== "ch")
            {
                deny(response, 403);
                return;
            }

            const token = parts[1];
            const requestedRepo = decodeURIComponent(parts[2]).replace(/\.git$/, "");
            const tail = parts.slice(3).join("/");

            const grant = this.grants.get(token);
            if (grant === undefined || grant.expiresAt <= Date.now() || grant.repoName !== requestedRepo)
            {
                deny(response, 403);
                return;
            }

            const workspace = await this.repos.findByName(grant.repoName);
            if (workspace === null)
            {
                deny(response, 403);
                return;
            }

            if (request.method === "GET" && tail === "info/refs" && url.searchParams.get("service") === "git-upload-pack")
            {
                await this.answerAdvertisement(response, workspace.path);
                return;
            }
            if (request.method === "POST" && tail === "git-upload-pack")
            {
                await this.answerUploadPack(request, response, workspace.path);
                return;
            }

            // 包括 git-receive-pack：通道只读，一律拒绝
            this.logger.warn("拒绝通道请求（只读）：%s %s", request.method ?? "?", url.pathname);
            deny(response, 403);
        }
        catch (error)
        {
            this.logger.debug("通道请求处理失败：%s", error instanceof Error ? error.message : String(error));
            if (!response.headersSent)
            {
                deny(response, 500);
                return;
            }
            response.end();
        }
    }

    /**
     * 回应 info/refs?service=git-upload-pack。
     *
     * @param {http.ServerResponse} response 响应
     * @param {string} repositoryPath 仓库路径
     * @returns {Promise<void>} 处理完成
     */
    async answerAdvertisement(response, repositoryPath)
    {
        const chunks = await runGitCapture(["upload-pack", "--stateless-rpc", "--advertise-refs", repositoryPath]);

        response.writeHead(
            200,
            {
                "Content-Type": "application/x-git-upload-pack-advertisement",
                "Cache-Control": "no-cache"
            }
        );
        response.end(Buffer.concat([Buffer.from(ADVERTISE_PREFIX, "utf8"), chunks]));
    }

    /**
     * 回应 POST git-upload-pack：把请求体喂给 upload-pack，把它的输出原样写回。
     *
     * @param {http.IncomingMessage} request 请求
     * @param {http.ServerResponse} response 响应
     * @param {string} repositoryPath 仓库路径
     * @returns {Promise<void>} 处理完成
     */
    async answerUploadPack(request, response, repositoryPath)
    {
        const child = spawn(
            "git",
            ["upload-pack", "--stateless-rpc", repositoryPath],
            { env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }
        );

        response.writeHead(
            200,
            {
                "Content-Type": "application/x-git-upload-pack-result",
                "Cache-Control": "no-cache"
            }
        );

        if (request.headers["content-encoding"] === "gzip")
        {
            request.pipe(zlib.createGunzip()).pipe(child.stdin);
        }
        else
        {
            request.pipe(child.stdin);
        }
        child.stdout.pipe(response);

        await new Promise((resolve) =>
        {
            let done = false;
            const finish = () =>
            {
                if (done)
                {
                    return;
                }
                done = true;
                resolve(undefined);
            };
            child.once("close", finish);
            child.once("error", finish);
            response.once("close", () =>
            {
                child.kill();
                finish();
            });
        });
    }
}

/**
 * 把状态码 403 / 500 写回去并结束。
 *
 * @param {http.ServerResponse} response 响应
 * @param {number} status 状态码
 * @returns {void}
 */
function deny(response, status)
{
    if (!response.headersSent)
    {
        response.writeHead(status, { "Content-Type": "text/plain" });
    }
    response.end(status === 403 ? "forbidden\n" : "error\n");
}

/**
 * 跑一个 git 子命令并把 stdout 收集成 Buffer。
 *
 * @param {string[]} args git 参数
 * @returns {Promise<Buffer>} stdout 内容
 */
async function runGitCapture(args)
{
    return await new Promise((resolve, reject) =>
    {
        const child = spawn("git", args, { env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
        /** @type {Buffer[]} */
        const chunks = [];
        /** @type {Buffer[]} */
        const errors = [];

        child.stdout.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        child.stderr.on("data", (chunk) => errors.push(Buffer.from(chunk)));
        child.once("error", reject);
        child.once("close", (code) =>
        {
            if (code !== 0)
            {
                reject(new WgError(ErrorCode.GIT_FAILED, `git ${args[0]} 失败：${Buffer.concat(errors).toString("utf8").trim()}`));
                return;
            }
            resolve(Buffer.concat(chunks));
        });
    });
}
