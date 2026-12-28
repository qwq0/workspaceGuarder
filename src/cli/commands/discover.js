// @ts-check
/**
 * `wguard discover` —— 浏览局域网内的其它设备。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const discoverCommand =
{
    name: "discover",
    summary: "浏览局域网中的 workspaceGuarder 设备",
    usage: "wguard discover [--timeout <秒>]",
    details:
    [
        "通过 mDNS 浏览 _wsguarder._tcp 服务，列出看到的设备指纹、别名与地址。",
        "列表里会标出哪些设备已经配对（paired）、哪些还没配对（new）。"
    ],
    options:
    [
        { flag: "--timeout <秒>", description: "浏览时长，默认 5 秒" }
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
        throw new NotImplementedError("cli.discover");
    }
};
