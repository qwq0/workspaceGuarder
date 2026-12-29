// @ts-check
/**
 * macOS：launchd 用户级 LaunchAgent。
 *
 * 写 `~/Library/LaunchAgents/local.workspaceguarder.serve.plist`，
 * 然后用 `launchctl bootstrap gui/<uid> <plist>` 加载（老系统回落到 `launchctl load -w`）。
 * `RunAtLoad` + `KeepAlive` 让它在登录后起来，挂了自动重启。
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { ErrorCode, WgError } from "../core/errors.js";
import { quoteCommand, runCommand } from "./exec.js";

/**
 * @typedef {import("../types.js").SystemServiceRequest} SystemServiceRequest
 * @typedef {import("./exec.js").CommandResult} CommandResult
 */

/** launchd 标签。 */
export const LABEL = "local.workspaceguarder.serve";

/** plist 文件路径。 */
export function plistFilePath()
{
    return path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
}

/**
 * 生成 plist 内容。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {string} plist 文本
 */
export function buildPlistContent(request)
{
    const logDirectory = path.join(request.home, "run");

    return [
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
        "<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">",
        "<plist version=\"1.0\">",
        "<dict>",
        "    <key>Label</key>",
        `    <string>${LABEL}</string>`,
        "    <key>ProgramArguments</key>",
        "    <array>",
        `        <string>${xmlEscape(request.nodePath)}</string>`,
        `        <string>${xmlEscape(request.entryPath)}</string>`,
        "        <string>serve</string>",
        "        <string>--home</string>",
        `        <string>${xmlEscape(request.home)}</string>`,
        "    </array>",
        "    <key>RunAtLoad</key>",
        "    <true/>",
        "    <key>KeepAlive</key>",
        "    <true/>",
        "    <key>StandardOutPath</key>",
        `    <string>${xmlEscape(path.join(logDirectory, "serve.log"))}</string>`,
        "    <key>StandardErrorPath</key>",
        `    <string>${xmlEscape(path.join(logDirectory, "serve.err.log"))}</string>`,
        "</dict>",
        "</plist>",
        ""
    ].join("\n");
}

/**
 * 安装计划（给 --dry-run 用）。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {{ file: string, content: string, commands: string[] }} 计划
 */
export function planInstall(request)
{
    return {
        file: plistFilePath(),
        content: buildPlistContent(request),
        commands:
        [
            quoteCommand("launchctl", ["bootstrap", `gui/${uid()}`, plistFilePath()])
        ]
    };
}

/**
 * 安装：写 plist → 加载。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {Promise<{ backend: string, file: string, active: boolean }>} 安装结果
 */
export async function install(request)
{
    const file = plistFilePath();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.mkdir(path.join(request.home, "run"), { recursive: true });
    await fs.writeFile(file, buildPlistContent(request), "utf8");

    const bootstrap = await runCommand("launchctl", ["bootstrap", `gui/${uid()}`, file]);
    if (bootstrap.code === 0)
    {
        return { backend: "launchd", file, active: true };
    }
    if (bootstrap.missing)
    {
        throw new WgError(ErrorCode.PLATFORM_UNSUPPORTED, "找不到 launchctl：这不是 macOS？");
    }

    const load = await runCommand("launchctl", ["load", "-w", file]);
    if (load.code !== 0)
    {
        throw new WgError(
            ErrorCode.IO_ERROR,
            `已写入 ${file}，但 launchctl 加载失败：${firstLine(bootstrap)} / ${firstLine(load)}`
        );
    }
    return { backend: "launchd", file, active: true };
}

/**
 * 卸载：bootout（失败就 unload）→ 删 plist。
 *
 * @returns {Promise<{ backend: string, file: string, removed: boolean }>} 卸载结果
 */
export async function uninstall()
{
    const file = plistFilePath();
    await runCommand("launchctl", ["bootout", `gui/${uid()}/${LABEL}`]);
    await runCommand("launchctl", ["unload", "-w", file]);

    let removed = true;
    try
    {
        await fs.unlink(file);
    }
    catch
    {
        removed = false;
    }
    return { backend: "launchd", file, removed };
}

/**
 * 查询状态。
 *
 * @returns {Promise<{ backend: string, file: string, installed: boolean, active: boolean, enabled: boolean, note: string }>} 状态
 */
export async function status()
{
    const file = plistFilePath();

    let installed = true;
    try
    {
        await fs.access(file);
    }
    catch
    {
        installed = false;
    }

    const list = await runCommand("launchctl", ["list", LABEL]);
    return {
        backend: "launchd",
        file,
        installed,
        active: list.code === 0,
        enabled: installed,
        note: list.missing ? "找不到 launchctl（不是 macOS？）" : ""
    };
}

/**
 * @returns {number} 当前用户 uid
 */
function uid()
{
    return typeof process.getuid === "function" ? process.getuid() : 0;
}

/**
 * @param {string} value 原始文本
 * @returns {string} XML 转义后的文本
 */
function xmlEscape(value)
{
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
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
