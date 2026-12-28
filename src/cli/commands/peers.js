// @ts-check
/**
 * `wguard peers` —— 查看/管理已配对设备。
 */

import { parseCommandArgs } from "../args.js";
import { renderTable } from "../format.js";
import { ErrorCode, WgError } from "../../core/errors.js";
import { normalizeFingerprint } from "../../identity/fingerprint.js";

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
        void global;
        const parsed = parseCommandArgs(args);
        const subcommand = parsed.positionals[0] ?? "list";

        await context.registry.load();

        if (subcommand === "list")
        {
            const peers = await context.registry.listPaired();
            if (peers.length === 0)
            {
                return { exitCode: 0, lines: ["还没有配对过的设备"], data: [] };
            }
            const rows = peers.map((peer) =>
            {
                return [
                    peer.alias,
                    peer.fingerprint,
                    peer.pairedAt,
                    peer.lastSeenAt ?? "-"
                ];
            });
            return {
                exitCode: 0,
                lines: [renderTable(["别名", "指纹", "配对时间", "最后出现"], rows)],
                data: peers
            };
        }

        if (subcommand === "remove")
        {
            const raw = parsed.positionals[1];
            if (raw === undefined)
            {
                throw new WgError(ErrorCode.USAGE, "用法：wguard peers remove <指纹>");
            }
            const fingerprint = normalizeFingerprint(raw);
            await context.registry.removePaired(fingerprint);
            return {
                exitCode: 0,
                lines: [`已删除配对记录：${fingerprint}`],
                data: { removed: fingerprint }
            };
        }

        throw new WgError(ErrorCode.USAGE, `peers 的子命令只有 list / remove，收到：${subcommand}`);
    }
};
