// @ts-check
/**
 * 本地 IPC：CLI 与常驻服务之间的本地通道。
 *
 * 形态（Linux / macOS）：Unix domain socket 上的 JSON Lines，
 * 文件在 `<数据目录>/run/service.sock`，权限 0600（只有本机同一用户能连）。
 * 形态（Windows）：没有 Unix socket 权限模型，回落到 `127.0.0.1` 的随机端口，
 * 端口号写在 `<数据目录>/run/service.port`（同样 0600）。
 *
 * 两端说的都是同一种 JSON：
 *     客户端 → 服务端：ServiceRequest  { command, args, options }
 *     服务端 → 客户端：CommandResult   { exitCode, lines?, data?, error? }
 * 一连接一请求：发完读完即关。超时（默认 120 秒）或连接失败，客户端按「没有常驻服务」处理。
 */

import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import { ErrorCode, WgError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppPaths} AppPaths
 * @typedef {import("../types.js").ServiceRequest} ServiceRequest
 * @typedef {import("../types.js").CommandResult} CommandResult
 * @typedef {import("../core/logger.js").Logger} Logger
 */

/**
 * IPC 端点描述。
 *
 * @typedef {Object} IpcEndpoint
 * @property {"unix" | "tcp"} kind 端点类型
 * @property {string} [path] Unix socket 路径（kind 为 unix 时）
 * @property {string} [host] 监听地址（kind 为 tcp 时，恒为 127.0.0.1）
 * @property {string} [portFile] 端口号文件路径（kind 为 tcp 时）
 */

/**
 * 根据数据目录决定 IPC 端点。纯函数，不做磁盘操作。
 *
 * @param {AppPaths} paths 数据目录路径
 * @returns {IpcEndpoint} 端点描述
 */
export function ipcEndpointOf(paths)
{
    if (process.platform === "win32")
    {
        return {
            kind: "tcp",
            host: "127.0.0.1",
            portFile: path.join(paths.runtimeDir, "service.port")
        };
    }
    return {
        kind: "unix",
        path: path.join(paths.runtimeDir, "service.sock")
    };
}

/**
 * 判断常驻服务的 IPC 端点是否在监听。
 *
 * @param {IpcEndpoint} endpoint 端点
 * @returns {Promise<boolean>} 在监听时返回 true
 */
export async function isServiceRunning(endpoint)
{
    const target = await resolveTarget(endpoint);
    if (target === null)
    {
        return false;
    }

    return await new Promise((resolve) =>
    {
        const socket = net.connect(target);
        const timer = setTimeout(() =>
        {
            socket.destroy();
            resolve(false);
        }, 500);

        socket.once("connect", () =>
        {
            clearTimeout(timer);
            socket.destroy();
            resolve(true);
        });
        socket.once("error", () =>
        {
            clearTimeout(timer);
            socket.destroy();
            resolve(false);
        });
    });
}

/**
 * 启动 IPC 服务端，把收到的每条请求交给 handler。
 *
 * @param {Object} options 参数
 * @param {IpcEndpoint} options.endpoint 端点
 * @param {(request: ServiceRequest) => Promise<CommandResult>} options.handler 处理器（通常是 ServiceHost 的串行入口）
 * @param {Logger} options.logger 日志器
 * @returns {Promise<{ close: () => Promise<void> }>} 关闭句柄
 */
export async function startIpcServer(options)
{
    const endpoint = options.endpoint;
    const server = net.createServer((socket) =>
    {
        void handleConnection(socket, options.handler, options.logger);
    });

    /** @type {string | null} */
    let cleanupFile = null;

    if (endpoint.kind === "unix" && endpoint.path !== undefined)
    {
        const socketPath = endpoint.path;
        await fs.mkdir(path.dirname(socketPath), { recursive: true, mode: 0o700 });
        try
        {
            await fs.unlink(socketPath);
        }
        catch
        {
            // 没有遗留文件就继续
        }

        await new Promise((resolve, reject) =>
        {
            server.once("error", reject);
            server.listen(socketPath, () =>
            {
                server.off("error", reject);
                resolve(undefined);
            });
        });
        await fs.chmod(socketPath, 0o600);
        cleanupFile = socketPath;
    }
    else
    {
        await new Promise((resolve, reject) =>
        {
            server.once("error", reject);
            server.listen(0, endpoint.host ?? "127.0.0.1", () =>
            {
                server.off("error", reject);
                resolve(undefined);
            });
        });

        const address = server.address();
        const port = typeof address === "object" && address !== null ? address.port : 0;
        if (endpoint.portFile !== undefined)
        {
            await fs.mkdir(path.dirname(endpoint.portFile), { recursive: true, mode: 0o700 });
            await fs.writeFile(endpoint.portFile, `${port}\n`, { mode: 0o600 });
            cleanupFile = endpoint.portFile;
        }
    }

    return {
        close: async () =>
        {
            await new Promise((resolve) => server.close(() => resolve(undefined)));
            if (cleanupFile !== null)
            {
                try
                {
                    await fs.unlink(cleanupFile);
                }
                catch
                {
                    // 文件已经不在就算了
                }
            }
        }
    };
}

/**
 * 向常驻服务发送一条请求并等待结果。
 *
 * @param {Object} options 参数
 * @param {IpcEndpoint} options.endpoint 端点
 * @param {ServiceRequest} options.request 请求
 * @param {number} [options.timeoutMs] 超时，默认 120 秒
 * @returns {Promise<CommandResult>} 结果
 * @throws {WgError} 连不上常驻服务时抛 WG_SERVICE_UNAVAILABLE；超时抛 WG_TIMEOUT
 */
export async function sendRequest(options)
{
    const target = await resolveTarget(options.endpoint);
    if (target === null)
    {
        throw new WgError(ErrorCode.SERVICE_UNAVAILABLE, "常驻服务没有在运行");
    }

    const timeoutMs = options.timeoutMs ?? 120_000;

    return await new Promise((resolve, reject) =>
    {
        const socket = net.connect(target);
        let settled = false;

        const timer = setTimeout(() =>
        {
            finish(reject, new WgError(ErrorCode.TIMEOUT, "等待常驻服务响应超时"));
        }, timeoutMs);

        /**
         * @param {(value: any) => void} fn 成功或失败的回调
         * @param {any} value 值
         * @returns {void}
         */
        const finish = (fn, value) =>
        {
            if (settled)
            {
                return;
            }
            settled = true;
            clearTimeout(timer);
            socket.destroy();
            fn(value);
        };

        socket.once("connect", () =>
        {
            socket.write(`${JSON.stringify(options.request)}\n`);
        });
        socket.once("error", (error) =>
        {
            finish(reject, new WgError(ErrorCode.SERVICE_UNAVAILABLE, `连接常驻服务失败：${error.message}`, { cause: error }));
        });
        socket.once("close", () =>
        {
            finish(reject, new WgError(ErrorCode.SERVICE_UNAVAILABLE, "常驻服务在返回结果前断开了连接"));
        });

        void (async () =>
        {
            try
            {
                for await (const value of readJsonLines(socket))
                {
                    finish(resolve, validateResult(value));
                    return;
                }
            }
            catch (error)
            {
                finish(reject, error instanceof WgError
                    ? error
                    : new WgError(ErrorCode.SERVICE_UNAVAILABLE, "读取常驻服务响应失败", { cause: error }));
            }
        })();
    });
}

/**
 * 处理一条 IPC 连接：读一条请求 → 交给 handler → 写回结果 → 关连接。
 *
 * @param {net.Socket} socket 连接
 * @param {(request: ServiceRequest) => Promise<CommandResult>} handler 处理器
 * @param {Logger} logger 日志器
 * @returns {Promise<void>} 处理完成
 */
async function handleConnection(socket, handler, logger)
{
    try
    {
        for await (const value of readJsonLines(socket))
        {
            const request = validateRequest(value);
            const result = await handler(request);
            socket.write(`${JSON.stringify(result)}\n`);
            return;
        }
    }
    catch (error)
    {
        logger.debug("IPC 连接出错：%s", error instanceof Error ? error.message : String(error));
    }
    finally
    {
        socket.end();
    }
}

/**
 * 把端点描述解析成可直接 net.connect 的目标；TCP 端点要读端口文件。
 *
 * @param {IpcEndpoint} endpoint 端点
 * @returns {Promise<{ path: string } | { host: string, port: number } | null>} 目标；不存在时返回 null
 */
async function resolveTarget(endpoint)
{
    if (endpoint.kind === "unix" && endpoint.path !== undefined)
    {
        return { path: endpoint.path };
    }
    if (endpoint.kind === "tcp" && endpoint.portFile !== undefined)
    {
        try
        {
            const text = await fs.readFile(endpoint.portFile, "utf8");
            const port = Number.parseInt(text.trim(), 10);
            if (!Number.isInteger(port) || port <= 0 || port > 65535)
            {
                return null;
            }
            return { host: endpoint.host ?? "127.0.0.1", port };
        }
        catch
        {
            return null;
        }
    }
    return null;
}

/**
 * 逐行读取 JSON。
 *
 * @param {AsyncIterable<Buffer | string>} readable 可读流
 * @returns {AsyncGenerator<unknown, void, void>} 解析出来的值
 */
async function* readJsonLines(readable)
{
    let buffer = "";

    for await (const chunk of readable)
    {
        buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");

        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex >= 0)
        {
            const line = buffer.slice(0, newlineIndex).trim();
            buffer = buffer.slice(newlineIndex + 1);
            if (line.length > 0)
            {
                yield JSON.parse(line);
            }
            newlineIndex = buffer.indexOf("\n");
        }
    }

    const tail = buffer.trim();
    if (tail.length > 0)
    {
        yield JSON.parse(tail);
    }
}

/**
 * 校验一条请求。
 *
 * @param {unknown} value 解析出来的值
 * @returns {ServiceRequest} 合法请求
 * @throws {WgError} 结构不对时抛 WG_PROTOCOL_ERROR
 */
function validateRequest(value)
{
    if (value === null || typeof value !== "object")
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "IPC 请求不是对象");
    }
    const record = /** @type {Record<string, unknown>} */ (value);
    if (typeof record.command !== "string" || record.command.length === 0)
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "IPC 请求缺少 command");
    }

    /** @type {ServiceRequest} */
    const request =
    {
        command: record.command,
        args: Array.isArray(record.args) ? record.args.map((item) => String(item)) : []
    };
    if (record.options !== null && typeof record.options === "object")
    {
        request.options = /** @type {Record<string, unknown>} */ (record.options);
    }
    return request;
}

/**
 * 校验一条响应。
 *
 * @param {unknown} value 解析出来的值
 * @returns {CommandResult} 合法结果
 * @throws {WgError} 结构不对时抛 WG_PROTOCOL_ERROR
 */
function validateResult(value)
{
    if (value === null || typeof value !== "object")
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "IPC 响应不是对象");
    }
    const record = /** @type {Record<string, unknown>} */ (value);
    if (typeof record.exitCode !== "number")
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "IPC 响应缺少 exitCode");
    }
    return /** @type {CommandResult} */ (record);
}
