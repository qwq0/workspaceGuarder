// @ts-check
/**
 * `wguard identity` —— 查看本机身份信息。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const identityCommand =
{
    name: "identity",
    summary: "显示本机指纹、公钥与当前短哈希",
    usage: "wguard identity [show|hash]",
    details:
    [
        "show  显示指纹、别名、deviceId、公钥（默认子命令）。",
        "hash  只显示当前 8 位短哈希，配对时念给对方或让对方输入。",
        "短哈希每 60 秒变化一次，旧值在时间窗内仍然有效（详见 doc/identity.md）。"
    ],
    options:
    [
        { flag: "show", description: "显示完整身份信息（默认）" },
        { flag: "hash", description: "只显示当前短哈希" }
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
        throw new NotImplementedError("cli.identity");
    }
};
