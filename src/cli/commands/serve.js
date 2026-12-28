// @ts-check
/**
 * `wguard serve` —— 运行常驻服务。
 *
 * 常驻服务是「这台设备能被别人找到、能回应别人请求」的前提：
 * 它在配置的端口上提供 TLS 会话服务，在 mDNS 上应答自己，并处理
 * repo.query / channel.open / sync.pullRequest 这些来自已配对设备的请求。
 *
 * 前台运行（默认）：日志写 stderr，Ctrl-C 停止。`--daemon` 留到后续实现。
 */

import process from "node:process";
import { parseCommandArgs } from "../args.js";
import { ErrorCode, WgError } from "../../core/errors.js";
import { ServiceHost } from "../../service/serviceHost.js";
import { ipcEndpointOf, isServiceRunning } from "../../service/ipc.js";

/** @type {import("./index.js").CliCommand} */
export const serveCommand =
{
    name: "serve",
    summary: "运行常驻服务（别人能连上你、你也一直在线）",
    usage: "wguard serve [--foreground|--daemon] [--ipv4|--no-ipv4] [--ipv6|--no-ipv6] [--allow-external]",
    details:
    [
        "常驻服务负责：mDNS 广播与应答、TLS 监听、处理已配对设备的请求（repo.query /",
        "channel.open / sync.pullRequest）、以及配对中的握手。",
        "",
        "没有它，别的设备连不上你，你也没法回应对方的 pull / push 请求；",
        "但 CLI 的本地命令（identity、host、status 等）仍然照常可用。",
        "",
        "默认监听 IPv4 与 IPv6，且只接受局域网（私有网段 + link-local + 回环）的连接；",
        "是否监听 v4/v6、是否接受局域网外的连接，都可以在 config.json 里配置或在这里用参数临时覆盖。"
    ],
    options:
    [
        { flag: "--foreground", description: "前台运行，日志直接打到终端（默认）" },
        { flag: "--daemon", description: "转入后台运行（后续实现）" },
        { flag: "--ipv4 / --no-ipv4", description: "是否监听 IPv4（临时覆盖配置）" },
        { flag: "--ipv6 / --no-ipv6", description: "是否监听 IPv6（临时覆盖配置）" },
        { flag: "--allow-external", description: "接受局域网之外的连接（临时覆盖配置）" }
    ],
    /**
     * @param {import("../../types.js").AppContext} context 应用上下文
     * @param {string[]} args 命令参数
     * @param {import("../router.js").GlobalOptions} global 全局参数
     * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
     */
    async run(context, args, global)
    {
        void global;
        const parsed = parseCommandArgs(args, { flags: ["foreground", "daemon", "ipv4", "ipv6", "allow-external"] });
        const config = context.config;

        if (parsed.flags.ipv4 === false)
        {
            config.listenIpv4 = false;
        }
        if (parsed.flags.ipv6 === false)
        {
            config.listenIpv6 = false;
        }
        if (parsed.flags["allow-external"] === true)
        {
            config.allowExternal = true;
        }
        if (!config.listenIpv4 && !config.listenIpv6)
        {
            throw new WgError(ErrorCode.CONFIG_INVALID, "listenIpv4 与 listenIpv6 至少要启用一个");
        }
        if (parsed.flags.daemon === true)
        {
            return {
                exitCode: 1,
                error: { code: ErrorCode.NOT_IMPLEMENTED, message: "后台运行（--daemon）尚未实现，请前台运行" }
            };
        }

        const endpoint = ipcEndpointOf(context.paths);
        if (await isServiceRunning(endpoint))
        {
            return {
                exitCode: 1,
                error: { code: ErrorCode.SERVICE_RUNNING, message: "常驻服务已经在运行" }
            };
        }

        const host = new ServiceHost({ context });
        await host.start();

        process.stdout.write(
            [
                `常驻服务已启动：${context.config.deviceAlias}`,
                `  指纹：${host.self === null ? "?" : host.self.fingerprint}`,
                `  监听：${describeListeners(context)}  端口 ${context.config.listenPort}`,
                `  mDNS：${context.config.mdnsEnabled ? context.config.mdnsServiceType : "已禁用"}`
            ].join("\n") + "\n按 Ctrl-C 停止\n"
        );

        await waitForSignal();
        await host.stop();

        return {
            exitCode: 0,
            lines: ["常驻服务已停止"],
            data: { stopped: true }
        };
    }
};

/**
 * 描述当前监听配置。
 *
 * @param {import("../../types.js").AppContext} context 应用上下文
 * @returns {string} 文本
 */
function describeListeners(context)
{
    const parts = [];
    if (context.config.listenIpv4)
    {
        parts.push("IPv4 0.0.0.0");
    }
    if (context.config.listenIpv6)
    {
        parts.push("IPv6 ::");
    }
    return parts.join(" + ");
}

/**
 * 等一个终止信号。
 *
 * @returns {Promise<void>} 收到信号后 resolve
 */
function waitForSignal()
{
    return new Promise((resolve) =>
    {
        process.once("SIGINT", resolve);
        process.once("SIGTERM", resolve);
    });
}
