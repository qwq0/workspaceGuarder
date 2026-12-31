// @ts-check
/**
 * `wguard push` —— 把本机仓库的提交推给某台设备。
 */

import { parseCommandArgs } from "../args.js";
import { parseHostPort } from "../endpoint.js";
import { ErrorCode, WgError } from "../../core/errors.js";
import { resolveTargetRepo } from "./targetRepo.js";

/** @type {import("./index.js").CliCommand} */
export const pushCommand =
{
    name: "push",
    summary: "把本机仓库的提交推给其它设备",
    usage: "wguard push [仓库名] [--to <指纹>] [--branch <分支>]",
    details:
    [
        "push 在本项目里不是 git push：本机开一条只读通道，然后请对端从本机 pull。",
        "本机会询问所有已配对且可达的设备「是否托管了同名仓库」：",
        "  · 只有一台有  → 直接用它；",
        "  · 有多台都有  → 列出列表让你选；",
        "  · 一台都没有  → 报错退出。",
        "git 层面全程只发生 pull，receive-pack 从不开放（详见 doc/push.md）。",
        "",
        "省略仓库名时用当前目录的 Git 仓库（要求当前目录下直接有 .git）：",
        "  · 当前目录已托管  → 用托管的仓库名；",
        "  · 未托管  → 问你要不要托管：t 托管 / o 仅本次执行 / c 取消。"
    ],
    options:
    [
        { flag: "[仓库名]", description: "要推送的仓库名（托管时登记的名字）；省略时用当前目录的仓库" },
        { flag: "--to <指纹>", description: "直接指定对端，跳过询问与选择" },
        { flag: "--peer <host:port>", description: "手动指定对端地址（mDNS 看不到时，要配合 --to）" },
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
        const parsed = parseCommandArgs(args, { values: ["to", "branch", "peer"] });

        const target = await resolveTargetRepo(
            context,
            { repoName: parsed.positionals[0], answers: global.answers, commandName: "push" }
        );
        if (target.needs !== null)
        {
            return { exitCode: 0, lines: target.lines, needs: target.needs };
        }
        if (target.repoName === null)
        {
            return { exitCode: 1, lines: [...target.lines, "已取消"] };
        }
        const repoName = target.repoName;

        /** @type {Record<string, unknown>} */
        const answers = global.answers ?? {};
        const peerFingerprint = parsed.values.to
            ?? (typeof answers.peer === "string" ? answers.peer : undefined);
        const peerEndpoint = parsed.values.peer === undefined ? undefined : parseHostPort(parsed.values.peer);

        try
        {
            const report = await context.push.push(
                {
                    repoName,
                    peerFingerprint,
                    peerEndpoint,
                    branch: parsed.values.branch
                }
            );

            const lines =
            [
                ...target.lines,
                report.updated
                    ? `已让 ${report.peerFingerprint} 拉取 ${repoName}：对方有更新`
                    : `已让 ${report.peerFingerprint} 拉取 ${repoName}：对方已是最新`
            ];
            return { exitCode: 0, lines, data: report };
        }
        catch (error)
        {
            if (error instanceof WgError && error.code === ErrorCode.AMBIGUOUS_PEER)
            {
                return ambiguousResult(repoName, error, target.lines);
            }
            if (target.lines.length !== 0 && error instanceof WgError)
            {
                // 托管/提示行也要让人看到，所以带在错误结果里一起返回
                return {
                    exitCode: 1,
                    lines: target.lines,
                    error: { code: error.code, message: error.message, extra: error.extra }
                };
            }
            throw error;
        }
        finally
        {
            if (target.cleanup !== null)
            {
                await target.cleanup();
            }
        }
    }
};

/**
 * 多台设备都有同名仓库时，把候选交回给 CLI 去问用户。
 *
 * @param {string} repoName 仓库名
 * @param {WgError} error 带 extra.candidates 的错误
 * @param {string[]} [notes] 之前产生的提示行
 * @returns {import("../../types.js").CommandResult} 带 needs 的结果
 */
function ambiguousResult(repoName, error, notes = [])
{
    const raw = /** @type {any} */ (error.extra.candidates);
    /** @type {import("../../types.js").SyncCandidate[]} */
    const candidates = Array.isArray(raw) ? raw : [];

    return {
        exitCode: 0,
        lines: [...notes, ...candidates.map((item) => `${item.alias}  ${item.fingerprint}  ${item.host}:${item.port}`)],
        needs:
        {
            id: "peer",
            kind: "choose",
            message: `有 ${candidates.length} 台设备都托管了 ${repoName}，选择一台：`,
            options: candidates.map((item) => item.fingerprint)
        }
    };
}
