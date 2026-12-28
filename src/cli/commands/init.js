// @ts-check
/**
 * `wguard init` —— 初始化数据目录与设备身份。
 */

import { NotImplementedError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const initCommand =
{
    name: "init",
    summary: "初始化数据目录并生成设备身份",
    usage: "wguard init [--alias <别名>] [--port <端口>]",
    details:
    [
        "在数据目录（默认 ~/.workspaceguarder）下生成 Ed25519 密钥对、identity.json 与 config.json，",
        "完成后打印本机指纹，供配对时给对方核对。"
    ],
    options:
    [
        { flag: "--alias <别名>", description: "设备别名，默认取主机名" },
        { flag: "--port <端口>", description: "监听端口，默认 47811" }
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
        throw new NotImplementedError("cli.init");
    }
};
