// @ts-check
/**
 * `wguard status` —— 一屏看全本机状态。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const statusCommand =
{
    name: "status",
    summary: "显示本机身份、配对与托管概况",
    usage: "wguard status",
    details:
    [
        "输出内容：数据目录、本机指纹、别名、已配对设备数、托管仓库数、是否在广播 mDNS。"
    ],
    options: [],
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
        throw new NotImplementedError("cli.status");
    }
};
