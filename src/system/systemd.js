// @ts-check
/**
 * Linux：systemd 用户级服务。
 *
 * 写 `~/.config/systemd/user/wguard.service`，然后
 * `systemctl --user daemon-reload` + `systemctl --user enable --now wguard.service`。
 * 不需要 root；用户登录后由 systemd 拉起，进程挂了 `Restart=on-failure` 会自动重启。
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ErrorCode, WgError } from "../core/errors.js";
import { quoteCommand, runCommand } from "./exec.js";

/**
 * @typedef {import("../types.js").SystemServiceRequest} SystemServiceRequest
 * @typedef {import("./exec.js").CommandResult} CommandResult
 */

/** 单元名。 */
export const UNIT_NAME = "wguard.service";

/** 单元文件路径。 */
export function unitFilePath()
{
    return path.join(os.homedir(), ".config", "systemd", "user", UNIT_NAME);
}

/**
 * 生成 unit 文件内容。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {string} unit 文本
 */
export function buildUnitContent(request)
{
    return [
        "[Unit]",
        "Description=workspaceGuarder device service",
        "After=network-online.target",
        "Wants=network-online.target",
        "",
        "[Service]",
        "Type=simple",
        `ExecStart=${systemdQuote(request.nodePath)} ${systemdQuote(request.entryPath)} serve --home ${systemdQuote(request.home)}`,
        "Restart=on-failure",
        "RestartSec=3",
        "",
        "[Install]",
        "WantedBy=default.target",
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
        file: unitFilePath(),
        content: buildUnitContent(request),
        commands:
        [
            quoteCommand("systemctl", ["--user", "daemon-reload"]),
            quoteCommand("systemctl", ["--user", "enable", "--now", UNIT_NAME])
        ]
    };
}

/**
 * 安装：写 unit 文件 → daemon-reload → enable --now。
 *
 * @param {SystemServiceRequest} request 路径信息
 * @returns {Promise<{ backend: string, file: string, active: boolean }>} 安装结果
 */
export async function install(request)
{
    const probe = await runCommand("systemctl", ["--version"]);
    if (probe.missing)
    {
        throw new WgError(
            ErrorCode.PLATFORM_UNSUPPORTED,
            "找不到 systemctl：这台机器没有 systemd（容器里？）；可以手动运行 wguard serve，或改用其它方式自启"
        );
    }

    const file = unitFilePath();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buildUnitContent(request), "utf8");

    const reload = await runCommand("systemctl", ["--user", "daemon-reload"]);
    if (reload.code !== 0)
    {
        throw new WgError(
            ErrorCode.IO_ERROR,
            `已写入 ${file}，但 systemctl --user daemon-reload 失败：${firstLine(reload)}`
        );
    }

    const enable = await runCommand("systemctl", ["--user", "enable", "--now", UNIT_NAME]);
    if (enable.code !== 0)
    {
        throw new WgError(
            ErrorCode.IO_ERROR,
            `已写入 ${file}，但 systemctl --user enable --now 失败：${firstLine(enable)}`
        );
    }

    return { backend: "systemd", file, active: true };
}

/**
 * 卸载：disable --now → 删文件 → daemon-reload。
 *
 * @returns {Promise<{ backend: string, file: string, removed: boolean }>} 卸载结果
 */
export async function uninstall()
{
    const file = unitFilePath();
    await runCommand("systemctl", ["--user", "disable", "--now", UNIT_NAME]);

    let removed = true;
    try
    {
        await fs.unlink(file);
    }
    catch
    {
        removed = false;
    }

    await runCommand("systemctl", ["--user", "daemon-reload"]);
    return { backend: "systemd", file, removed };
}

/**
 * 查询安装与运行状态。
 *
 * @returns {Promise<{ backend: string, file: string, installed: boolean, active: boolean, enabled: boolean, note: string }>} 状态
 */
export async function status()
{
    const file = unitFilePath();

    let installed = true;
    try
    {
        await fs.access(file);
    }
    catch
    {
        installed = false;
    }

    const active = await runCommand("systemctl", ["--user", "is-active", UNIT_NAME]);
    const enabled = await runCommand("systemctl", ["--user", "is-enabled", UNIT_NAME]);

    const note = active.missing
        ? "找不到 systemctl（没有 systemd？）"
        : "";

    return {
        backend: "systemd",
        file,
        installed,
        active: active.stdout.trim() === "active",
        enabled: enabled.stdout.trim() === "enabled",
        note
    };
}

/**
 * systemd 的 ExecStart 参数转义：含空白就加双引号，`%` 要写成 `%%`。
 *
 * @param {string} value 原始值
 * @returns {string} 转义后的值
 */
function systemdQuote(value)
{
    const escaped = value.replace(/%/g, "%%");
    if (/[\s"']/.test(escaped))
    {
        return `"${escaped.replace(/"/g, "\\\"")}"`;
    }
    return escaped;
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
