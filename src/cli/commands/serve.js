// @ts-check
/**
 * `wguard serve` —— 运行常驻服务。
 *
 * 常驻服务是「这台设备能被别人找到、能回应别人请求」的前提：
 * 它在配置的端口上提供 TLS 会话服务，在 mDNS 上应答自己，并处理
 * repo.query / channel.open / sync.pullRequest 这些来自已配对设备的请求。
 */

import { NotImplementedError } from "../../core/errors.js";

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
        void context;
        void args;
        void global;
        throw new NotImplementedError("cli.serve");
    }
};
