// @ts-check
/**
 * `wguard init` —— 初始化数据目录与设备身份。
 */

import { parseCommandArgs } from "../args.js";
import { saveConfig } from "../../core/config.js";

/** @type {import("./index.js").CliCommand} */
export const initCommand =
{
    name: "init",
    summary: "初始化数据目录并生成设备身份",
    usage: "wguard init [--alias <别名>] [--port <端口>]",
    details:
    [
        "在数据目录（默认 ~/.workspaceguarder）下生成 Ed25519 密钥对、identity.json 与 config.json，",
        "完成后打印本机指纹，供配对时给对方核对。已存在身份时不覆盖。"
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
        void global;
        const parsed = parseCommandArgs(args, { values: ["alias", "port"] });

        /** @type {Partial<import("../../types.js").AppConfig>} */
        const override = {};
        if (parsed.values.alias !== undefined)
        {
            override.deviceAlias = parsed.values.alias;
        }
        if (parsed.values.port !== undefined)
        {
            override.listenPort = Number.parseInt(parsed.values.port, 10);
        }

        const config = await saveConfig(context.paths, { ...context.config, ...override });
        context.config.deviceAlias = config.deviceAlias;
        context.config.listenPort = config.listenPort;

        const existing = await context.identity.load();
        if (existing !== null)
        {
            return {
                exitCode: 0,
                lines:
                [
                    `本机已有身份，未做改动：${existing.fingerprint}`,
                    `别名：${context.config.deviceAlias}　数据目录：${context.paths.home}`
                ],
                data: { alreadyInitialized: true, identity: existing }
            };
        }

        const identity = await context.identity.create({ overwrite: false });

        return {
            exitCode: 0,
            lines:
            [
                `已生成本机身份：${identity.fingerprint}`,
                `别名：${context.config.deviceAlias}`,
                `数据目录：${context.paths.home}`,
                "",
                "下一步：wguard serve 让其它设备能找到你；wguard pair 与另一台设备配对。"
            ],
            data: { alreadyInitialized: false, identity }
        };
    }
};
