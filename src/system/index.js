// @ts-check
/**
 * 系统后台服务注册：按平台分发。
 *
 *   Linux   → systemd 用户级服务（~/.config/systemd/user/wguard.service）
 *   macOS   → launchd 用户级 LaunchAgent（~/Library/LaunchAgents/local.workspaceguarder.serve.plist）
 *   Windows → 任务计划程序（schtasks /SC ONLOGON）
 *
 * 三种方式都是「用户级、登录后启动、不用 root / 管理员」。
 * 实际执行的都是 `wguard serve --home <数据目录>`。
 */

import process from "node:process";
import { fileURLToPath } from "node:url";
import { ErrorCode, WgError } from "../core/errors.js";
import * as launchd from "./launchd.js";
import * as systemd from "./systemd.js";
import * as winschtasks from "./winschtasks.js";

/**
 * @typedef {import("../types.js").SystemServiceRequest} SystemServiceRequest
 */

/**
 * 系统服务的状态。
 *
 * @typedef {Object} SystemServiceStatus
 * @property {"systemd" | "launchd" | "winschtasks"} backend 后端类型
 * @property {string} file 单元 / plist 文件路径（Windows 为空串）
 * @property {boolean} installed 服务定义是否已存在
 * @property {boolean} active 是否在运行
 * @property {boolean} enabled 是否已启用（开机 / 登录自启）
 * @property {string} note 补充说明（例如找不到 systemctl）
 */

/**
 * 安装计划（给 --dry-run 用）。
 *
 * @typedef {Object} SystemServicePlan
 * @property {string | null} file 将写入的文件（Windows 为 null，不写文件）
 * @property {string} content 文件内容或命令行
 * @property {string[]} commands 将执行的外部命令
 */

/**
 * 从应用上下文生成系统服务需要的信息。
 *
 * @param {import("../types.js").AppContext} context 应用上下文
 * @returns {SystemServiceRequest} 路径信息
 */
export function buildSystemServiceRequest(context)
{
    return {
        nodePath: process.execPath,
        entryPath: fileURLToPath(new URL("../cli/main.js", import.meta.url)),
        home: context.paths.home
    };
}

/**
 * 当前平台用哪种后端。
 *
 * @param {string} [platform] 平台名，默认 process.platform
 * @returns {"systemd" | "launchd" | "winschtasks" | "unsupported"} 后端
 */
export function detectBackend(platform = process.platform)
{
    if (platform === "linux")
    {
        return "systemd";
    }
    if (platform === "darwin")
    {
        return "launchd";
    }
    if (platform === "win32")
    {
        return "winschtasks";
    }
    return "unsupported";
}

/**
 * 安装系统服务。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @param {string} [platform] 平台名（默认当前平台）
 * @returns {Promise<Record<string, unknown>>} 安装结果
 */
export async function installSystemService(request, platform = process.platform)
{
    return await backend(platform).install(request);
}

/**
 * 卸载系统服务。
 *
 * @param {string} [platform] 平台名（默认当前平台）
 * @returns {Promise<Record<string, unknown>>} 卸载结果
 */
export async function uninstallSystemService(platform = process.platform)
{
    return await backend(platform).uninstall();
}

/**
 * 查询系统服务状态。
 *
 * @param {string} [platform] 平台名（默认当前平台）
 * @returns {Promise<SystemServiceStatus>} 状态
 */
export async function systemServiceStatus(platform = process.platform)
{
    return /** @type {SystemServiceStatus} */ (await backend(platform).status());
}

/**
 * 生成安装计划（--dry-run 用，不执行任何命令）。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @param {string} [platform] 平台名（默认当前平台）
 * @returns {SystemServicePlan} 计划
 */
export function planSystemServiceInstall(request, platform = process.platform)
{
    return backend(platform).planInstall(request);
}

/**
 * 按平台取后端实现。
 *
 * @param {string} platform 平台名
 * @returns {typeof systemd | typeof launchd | typeof winschtasks} 后端模块
 */
function backend(platform)
{
    switch (detectBackend(platform))
    {
        case "systemd":
            return systemd;
        case "launchd":
            return launchd;
        case "winschtasks":
            return winschtasks;
        default:
            throw new WgError(ErrorCode.PLATFORM_UNSUPPORTED, `暂不支持在 ${platform} 上注册系统服务`);
    }
}
