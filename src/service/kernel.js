// @ts-check
/**
 * 统一入口。
 *
 * 不管由谁来执行一条命令，都从 dispatch() 进：
 *
 *   - 常驻服务：IPC 收到 ServiceRequest → dispatch()；
 *   - CLI 自行运行（没有常驻服务在跑）：建好上下文 → dispatch()。
 *
 * 两条路查同一张命令表、调同一个 command.run()、返回同一种 CommandResult，
 * 所以「有常驻服务」和「没有常驻服务」的行为不会分叉。
 */

import { ErrorCode, NotImplementedError, WgError } from "../core/errors.js";
import { commands } from "../cli/commands/index.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").ServiceRequest} ServiceRequest
 * @typedef {import("../types.js").CommandResult} CommandResult
 * @typedef {import("../cli/router.js").GlobalOptions} GlobalOptions
 */

/**
 * 执行一条命令请求。不抛异常：任何失败都会变成带 error 的 CommandResult。
 *
 * @param {AppContext} context 应用上下文
 * @param {ServiceRequest} request 请求
 * @returns {Promise<CommandResult>} 结果
 */
export async function dispatch(context, request)
{
    const command = commands.find((item) => item.name === request.command) ?? null;

    if (command === null)
    {
        return {
            exitCode: 2,
            error:
            {
                code: ErrorCode.USAGE,
                message: `未知命令：${request.command}`
            }
        };
    }

    try
    {
        /** @type {GlobalOptions} */
        const global = /** @type {any} */ ({ ...(request.options ?? {}) });
        global.answers = request.answers ?? {};
        return await command.run(context, request.args ?? [], global);
    }
    catch (error)
    {
        return toErrorResult(error);
    }
}

/**
 * 把任意错误翻译成 CommandResult，退出码与 CLI 约定一致。
 *
 * @param {unknown} error 捕获到的错误
 * @returns {CommandResult} 结果
 */
export function toErrorResult(error)
{
    if (error instanceof NotImplementedError)
    {
        return {
            exitCode: 3,
            error: { code: error.code, message: `功能尚未实现：${error.feature}` }
        };
    }
    if (error instanceof WgError)
    {
        return {
            exitCode: 1,
            error: { code: error.code, message: error.message, extra: error.extra }
        };
    }
    if (error instanceof Error)
    {
        return {
            exitCode: 1,
            error: { code: ErrorCode.UNEXPECTED, message: error.message }
        };
    }
    return {
        exitCode: 1,
        error: { code: ErrorCode.UNEXPECTED, message: String(error) }
    };
}
