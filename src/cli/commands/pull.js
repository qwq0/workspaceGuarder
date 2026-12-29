// @ts-check
/**
 * `wguard pull` —— 从某台托管了同名仓库的设备拉取提交。
 */

import { parseCommandArgs } from "../args.js";
import { parseHostPort } from "../endpoint.js";
import { ErrorCode, WgError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const pullCommand =
{
    name: "pull",
    summary: "从其它设备拉取同名仓库的提交",
    usage: "wguard pull <仓库名> [--from <指纹>] [--branch <分支>]",
    details:
    [
        "本机会询问所有已配对且可达的设备「是否托管了这个仓库」：",
        "  · 只有一台有  → 直接用它；",
        "  · 有多台都有  → 列出列表让你选；",
        "  · 一台都没有  → 报错退出。",
        "选定后对方为这个仓库开一条一次性只读通道，本机用 git pull 从通道拉取。"
    ],
    options:
    [
        { flag: "<仓库名>", description: "要拉取的仓库名（托管时登记的名字）" },
        { flag: "--from <指纹>", description: "直接指定对端，跳过询问与选择" },
        { flag: "--peer <host:port>", description: "手动指定对端地址（mDNS 看不到时，要配合 --from）" },
        { flag: "--branch <分支>", description: "分支名，默认取当前分支" }
    ],
    /**
     * @param {import("../../types.js").AppContext} context 应用上下文
     * @param {string[]} args 命令参数
     * @param {import("../router.js").GlobalOptions} global 全局参数
     * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
     */
    async run(context, args, global)
    {
        const parsed = parseCommandArgs(args, { values: ["from", "branch", "peer"] });
        const repoName = parsed.positionals[0];

        if (repoName === undefined)
        {
            throw new WgError(ErrorCode.USAGE, "用法：wguard pull <仓库名> [--from <指纹>] [--branch <分支>]");
        }

        /** @type {Record<string, unknown>} */
        const answers = global.answers ?? {};
        const peerFingerprint = parsed.values.from
            ?? (typeof answers.peer === "string" ? answers.peer : undefined);
        const peerEndpoint = parsed.values.peer === undefined ? undefined : parseHostPort(parsed.values.peer);

        try
        {
            const report = await context.pull.pull(
                {
                    repoName,
                    peerFingerprint,
                    peerEndpoint,
                    branch: parsed.values.branch
                }
            );

            const lines =
            [
                report.updated
                    ? `已从 ${report.peerFingerprint} 拉取 ${repoName}：有更新`
                    : `已从 ${report.peerFingerprint} 检查 ${repoName}：已是最新`
            ];
            return { exitCode: 0, lines, data: report };
        }
        catch (error)
        {
            if (error instanceof WgError && error.code === ErrorCode.AMBIGUOUS_PEER)
            {
                return ambiguousResult(repoName, error);
            }
            throw error;
        }
    }
};

/**
 * 多台设备都有同名仓库时，把候选交回给 CLI 去问用户。
 *
 * @param {string} repoName 仓库名
 * @param {WgError} error 带 extra.candidates 的错误
 * @returns {import("../../types.js").CommandResult} 带 needs 的结果
 */
function ambiguousResult(repoName, error)
{
    const raw = /** @type {any} */ (error.extra.candidates);
    /** @type {import("../../types.js").SyncCandidate[]} */
    const candidates = Array.isArray(raw) ? raw : [];

    return {
        exitCode: 0,
        lines: candidates.map((item) => `${item.alias}  ${item.fingerprint}  ${item.host}:${item.port}`),
        needs:
        {
            id: "peer",
            kind: "choose",
            message: `有 ${candidates.length} 台设备都托管了 ${repoName}，选择一台：`,
            options: candidates.map((item) => item.fingerprint)
        }
    };
}
