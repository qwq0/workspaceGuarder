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
 *
 * 状态：骨架（ipcEndpointOf 已实现，其余方法待实现）。
 */

import path from "node:path";
import process from "node:process";
import { NotImplementedError } from "../core/errors.js";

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
    void endpoint;
    throw new NotImplementedError("service.ipc.isServiceRunning");
}

/**
 * 启动 IPC 服务端，把收到的每条请求交给 handler。
 *
 * @param {Object} options 参数
 * @param {IpcEndpoint} options.endpoint 端点
 * @param {(request: ServiceRequest) => Promise<CommandResult>} options.handler 处理器（通常是 kernel.dispatch）
 * @param {Logger} options.logger 日志器
 * @returns {Promise<{ close: () => Promise<void> }>} 关闭句柄
 */
export async function startIpcServer(options)
{
    void options;
    throw new NotImplementedError("service.ipc.startIpcServer");
}

/**
 * 向常驻服务发送一条请求并等待结果。
 *
 * @param {Object} options 参数
 * @param {IpcEndpoint} options.endpoint 端点
 * @param {ServiceRequest} options.request 请求
 * @param {number} [options.timeoutMs] 超时，默认 120 秒
 * @returns {Promise<CommandResult>} 结果
 */
export async function sendRequest(options)
{
    void options;
    throw new NotImplementedError("service.ipc.sendRequest");
}
