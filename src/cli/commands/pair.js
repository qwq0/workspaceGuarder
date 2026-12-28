// @ts-check
/**
 * `wguard pair` —— 与另一台设备完成配对。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const pairCommand =
{
    name: "pair",
    summary: "与另一台设备配对（双方都要确认）",
    usage: "wguard pair [--device <指纹>] [--hash <短哈希>]",
    details:
    [
        "流程（双方都要执行，详见 doc/pairing.md）：",
        "  1. 本机列出可配对的设备，由你选择对方的指纹；",
        "  2. 本机显示自己的当前短哈希，同时要求你输入对方屏幕上显示的短哈希；",
        "  3. 双方互换公钥并用指纹再核对一次，然后互相签名挑战；",
        "  4. 全部通过后配对信息写入 peers.json。",
        "任何一步不匹配都会中止配对，且不会留下半配对记录。"
    ],
    options:
    [
        { flag: "--device <指纹>", description: "直接指定对方指纹（跳过选择列表）" },
        { flag: "--hash <短哈希>", description: "直接提供对方的 8 位短哈希（跳过交互输入）" }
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
        throw new NotImplementedError("cli.pair");
    }
};
