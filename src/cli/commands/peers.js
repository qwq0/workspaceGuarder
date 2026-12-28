// @ts-check
/**
 * `wguard peers` —— 查看/管理已配对设备。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const peersCommand =
{
    name: "peers",
    summary: "列出已配对设备，或删除某条配对记录",
    usage: "wguard peers [list|remove <指纹>]",
    details:
    [
        "list    列出 peers.json 里的全部已配对设备（默认）。",
        "remove  删除一条配对记录：之后本机不再与该设备通信，也不再为它开通道。"
    ],
    options:
    [
        { flag: "list", description: "列出已配对设备（默认）" },
        { flag: "remove <指纹>", description: "删除指定设备的配对记录" }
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
        throw new NotImplementedError("cli.peers");
    }
};
