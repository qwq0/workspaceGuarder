// @ts-check
/**
 * `wguard identity` —— 查看本机身份信息。
 */

import { parseCommandArgs } from "../args.js";
import { renderFields } from "../format.js";
import { ErrorCode, WgError } from "../../core/errors.js";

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
        void global;
        const parsed = parseCommandArgs(args);
        const subcommand = parsed.positionals[0] ?? "show";

        if (subcommand !== "show" && subcommand !== "hash")
        {
            throw new WgError(ErrorCode.USAGE, `identity 的子命令只有 show / hash，收到：${subcommand}`);
        }

        const identity = await context.identity.load();
        if (identity === null)
        {
            return {
                exitCode: 1,
                error:
                {
                    code: ErrorCode.IDENTITY_MISSING,
                    message: "还没有本机身份，先运行 wguard init"
                }
            };
        }

        const shortHash = await context.identity.currentShortHash();

        if (subcommand === "hash")
        {
            return {
                exitCode: 0,
                lines: [`${shortHash}    （60 秒内有效）`],
                data: { shortHash }
            };
        }

        const lines = renderFields(
            [
                ["指纹", identity.fingerprint],
                ["别名", context.config.deviceAlias],
                ["设备 id", identity.deviceId],
                ["创建时间", identity.createdAt],
                ["短哈希", `${shortHash}（60 秒内有效）`],
                ["公钥", firstLineOf(identity.publicKey)]
            ]
        );

        return {
            exitCode: 0,
            lines: [lines],
            data:
            {
                fingerprint: identity.fingerprint,
                alias: context.config.deviceAlias,
                deviceId: identity.deviceId,
                createdAt: identity.createdAt,
                shortHash
            }
        };
    }
};

/**
 * 公钥多行 PEM 只展示首行，避免刷屏。
 *
 * @param {string} pem PEM 文本
 * @returns {string} 首行
 */
function firstLineOf(pem)
{
    return pem.split("\n")[0];
}
