// @ts-check
/**
 * Windows：任务计划程序（schtasks）。
 *
 * 建一个「登录时运行」的任务：
 *   schtasks /Create /TN workspaceGuarder /TR "<node>" "<入口>" serve --home "<数据目录>" /SC ONLOGON /F
 * 不需要管理员权限（当前用户的任务），登录后自动拉起；删任务用 /Delete /F。
 */

import { ErrorCode, WgError } from "../core/errors.js";
import { quoteCommand, runCommand } from "./exec.js";

/**
 * @typedef {import("../types.js").SystemServiceRequest} SystemServiceRequest
 * @typedef {import("./exec.js").CommandResult} CommandResult
 */

/** 计划任务名。 */
export const TASK_NAME = "workspaceGuarder";

/**
 * 拼出要执行的命令行。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {string} 命令行
 */
export function buildTaskCommand(request)
{
    /** @param {string} value 原始参数 @returns {string} 转义后的参数 */
    const quote = (value) => (/\s/.test(value) ? `"${value}"` : value);
    return `${quote(request.nodePath)} ${quote(request.entryPath)} serve --home ${quote(request.home)}`;
}

/**
 * 安装计划（给 --dry-run 用）。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {{ file: string | null, content: string, commands: string[] }} 计划
 */
export function planInstall(request)
{
    const command = buildTaskCommand(request);
    return {
        file: null,
        content: command,
        commands:
        [
            quoteCommand("schtasks", ["/Create", "/TN", TASK_NAME, "/TR", command, "/SC", "ONLOGON", "/F"])
        ]
    };
}

/**
 * 安装：创建计划任务。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {Promise<{ backend: string, file: string | null, taskName: string, command: string, active: boolean }>} 安装结果
 */
export async function install(request)
{
    const command = buildTaskCommand(request);
    const result = await runCommand("schtasks", ["/Create", "/TN", TASK_NAME, "/TR", command, "/SC", "ONLOGON", "/F"]);

    if (result.missing)
    {
        throw new WgError(ErrorCode.PLATFORM_UNSUPPORTED, "找不到 schtasks：这不是 Windows？");
    }
    if (result.code !== 0)
    {
        throw new WgError(ErrorCode.IO_ERROR, `schtasks 创建任务失败：${firstLine(result)}`);
    }

    return { backend: "winschtasks", file: null, taskName: TASK_NAME, command, active: true };
}

/**
 * 卸载：删除计划任务。
 *
 * @returns {Promise<{ backend: string, taskName: string, removed: boolean }>} 卸载结果
 */
export async function uninstall()
{
    const result = await runCommand("schtasks", ["/Delete", "/TN", TASK_NAME, "/F"]);
    if (result.missing)
    {
        throw new WgError(ErrorCode.PLATFORM_UNSUPPORTED, "找不到 schtasks：这不是 Windows？");
    }
    return { backend: "winschtasks", taskName: TASK_NAME, removed: result.code === 0 };
}

/**
 * 查询任务是否存在。
 *
 * @returns {Promise<{ backend: string, file: string, installed: boolean, active: boolean, enabled: boolean, note: string }>} 状态
 */
export async function status()
{
    const result = await runCommand("schtasks", ["/Query", "/TN", TASK_NAME]);

    if (result.missing)
    {
        return {
            backend: "winschtasks",
            file: "",
            installed: false,
            active: false,
            enabled: false,
            note: "找不到 schtasks（不是 Windows？）"
        };
    }

    const installed = result.code === 0;
    return {
        backend: "winschtasks",
        file: "",
        installed,
        active: installed,
        enabled: installed,
        note: installed ? `任务名 ${TASK_NAME}` : ""
    };
}

/**
 * @param {CommandResult} result 命令结果
 * @returns {string} 一行描述
 */
function firstLine(result)
{
    const text = (result.stderr.trim().length > 0 ? result.stderr : result.stdout).trim();
    const line = text.split("\n")[0] ?? "";
    return line.length > 0 ? line : `退出码 ${result.code}`;
}
