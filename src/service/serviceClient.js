// @ts-check
/**
 * CLI 侧的统一调用口：`invoke()`。
 *
 * 有常驻服务时，把请求交给它；没有时，CLI 自己照着做：
 *
 *     1. 端点（<数据目录>/run/service.sock）在监听  → IPC 发 ServiceRequest，等 CommandResult；
 *     2. 端点没人在听（或连接失败 / 超时）        → 本进程建上下文，走同一个 kernel.dispatch()。
 *
 * 无论哪条路，返回的都是同一种 CommandResult，渲染只在一处做（cli/router.js）。
 *
 * 两条分支都已接上：有常驻服务走 IPC，没有就本进程 dispatch（`--client-only` 时禁止降级）。
 */

import { createAppContext } from "../core/context.js";
import { ErrorCode, WgError } from "../core/errors.js";
import { dispatch, toErrorResult } from "./kernel.js";
import { ipcEndpointOf, isServiceRunning, sendRequest } from "./ipc.js";
import { resolvePaths } from "../storage/paths.js";

/**
 * @typedef {import("../types.js").ServiceRequest} ServiceRequest
 * @typedef {import("../types.js").CommandResult} CommandResult
 * @typedef {import("./ipc.js").IpcEndpoint} IpcEndpoint
 * @typedef {import("../core/logger.js").LogLevel} LogLevel
 */

/**
 * 尝试通过 IPC 让常驻服务执行请求。
 *
 * @param {ServiceRequest} request 请求
 * @param {{ endpoint: IpcEndpoint, timeoutMs?: number }} options 选项
 * @returns {Promise<CommandResult | null>} 结果；没有常驻服务在跑时返回 null
 */
export async function tryInvokeOverIpc(request, options)
{
    if (!(await isServiceRunning(options.endpoint)))
    {
        return null;
    }

    try
    {
        return await sendRequest({ endpoint: options.endpoint, request, timeoutMs: options.timeoutMs });
    }
    catch (error)
    {
        if (error instanceof WgError && error.code === ErrorCode.SERVICE_UNAVAILABLE)
        {
            // 常驻服务刚好退出了：按「没有常驻服务」处理，退回自行运行
            return null;
        }
        throw error;
    }
}

/**
 * 执行一条命令请求：有常驻服务走 IPC，没有就由本进程自行处理。
 *
 * `clientOnly` 为 true 时只允许第一种路径：连不上常驻服务直接报
 * `WG_SERVICE_UNAVAILABLE`，不再自行处理（这是命令行参数 `--client-only` 的断言）。
 *
 * @param {ServiceRequest} request 请求
 * @param {{ homeDir?: string, logLevel?: LogLevel, timeoutMs?: number, clientOnly?: boolean }} [options] 选项
 * @returns {Promise<CommandResult>} 结果（不抛异常）
 */
export async function invoke(request, options = {})
{
    const paths = resolvePaths(options.homeDir);
    const endpoint = ipcEndpointOf(paths);

    /** @type {CommandResult | null} */
    let remote = null;
    try
    {
        remote = await tryInvokeOverIpc(request, { endpoint, timeoutMs: options.timeoutMs });
    }
    catch (error)
    {
        return toErrorResult(error);
    }

    if (remote !== null)
    {
        return remote;
    }


    if (options.clientOnly === true)
    {
        return {
            exitCode: 1,
            error:
            {
                code: ErrorCode.SERVICE_UNAVAILABLE,
                message: "没有常驻服务在运行；--client-only 要求本次命令必须由常驻服务执行"
            }
        };
    }

    let context;
    try
    {
        context = await createAppContext({ homeDir: options.homeDir, logLevel: options.logLevel });
    }
    catch (error)
    {
        return toErrorResult(error);
    }

    return dispatch(context, request);
}
