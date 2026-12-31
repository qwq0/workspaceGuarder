// @ts-check
/**
 * `pull` / `push` 共用：决定这一次操作哪个仓库。
 *
 * 规则：
 *   1. 显式给了仓库名 → 以显式名为准；当前目录本身也是个 Git 仓库、且不是同一个仓库时，只提示一行。
 *   2. 没给仓库名 → 看当前目录本身（要求当前目录下直接有 .git，不向上找父目录）：
 *      · 当前目录已在托管列表里 → 用那条记录里的仓库名；
 *      · 当前目录没托管，但同名仓库托管在别的路径 → 直接报错（WG_WORKSPACE_EXISTS）；
 *      · 当前目录没托管 → 问用户：t 托管 / o 仅本次执行 / c 取消。
 *
 * 提问沿用 CLI 的两阶段交互：返回 needs，用户答完带着答案（global.answers[ANSWER_ID]）再跑一遍。
 */

import fs from "node:fs";
import path from "node:path";
import { ErrorCode, WgError } from "../../core/errors.js";
import { isGitWorkTree } from "../../repos/gitRunner.js";

/**
 * @typedef {import("../../types.js").AppContext} AppContext
 * @typedef {import("../../types.js").CommandNeeds} CommandNeeds
 * @typedef {import("../../types.js").CommandResult} CommandResult
 */

/** 存放「当前目录要不要托管」答案的键名。 */
export const ANSWER_ID = "hostCurrent";

/** 三个单字母选项：托管 / 仅本次执行 / 取消。 */
export const CHOICE_HOST = "t";
export const CHOICE_ONCE = "o";
export const CHOICE_CANCEL = "c";

/**
 * 解析结果。
 *
 * @typedef {Object} TargetRepo
 * @property {string | null} repoName 仓库名；取消或需要提问时为 null
 * @property {string[]} lines 过程提示（例如显式仓库名与当前目录不一致）
 * @property {CommandNeeds | null} needs 需要向用户提问时的提问描述
 * @property {boolean} cancelled 用户选了取消执行
 * @property {(() => Promise<void>) | null} cleanup 仅本次执行：执行完要取消托管
 */

/**
 * 决定这次 `pull` / `push` 操作哪个仓库。
 *
 * @param {Pick<AppContext, "repos">} context 应用上下文（只用托管列表）
 * @param {{ repoName?: string, answers?: Record<string, unknown>, commandName: string }} options 选项
 * @returns {Promise<TargetRepo>} 解析结果
 * @throws {WgError} 没给名字且当前目录不是 Git 仓库（WG_USAGE）、同名仓库托管在别处（WG_WORKSPACE_EXISTS）
 */
export async function resolveTargetRepo(context, options)
{
    const answers = options.answers ?? {};
    const cwd = process.cwd();
    const explicit = typeof options.repoName === "string" && options.repoName.trim().length > 0
        ? options.repoName
        : undefined;

    await context.repos.load();
    const inRepo = await isCurrentDirRepo(cwd);

    if (explicit !== undefined)
    {
        return await resolveExplicit(context, explicit, cwd, inRepo);
    }

    if (!inRepo)
    {
        throw new WgError(
            ErrorCode.USAGE,
            `既没有给出仓库名，当前目录也不是 Git 仓库（用法：wguard ${options.commandName} <仓库名>）`
        );
    }

    const hosted = await context.repos.findByPath(cwd);
    if (hosted !== null)
    {
        return { repoName: hosted.repoName, lines: [], needs: null, cancelled: false, cleanup: null };
    }

    const repoName = path.basename(cwd);
    const sameName = await context.repos.findByName(repoName);
    if (sameName !== null)
    {
        throw new WgError(
            ErrorCode.WORKSPACE_EXISTS,
            `仓库名 ${repoName} 已经托管在其它路径：${sameName.path}，而当前目录是 ${cwd}`
        );
    }

    const raw = answers[ANSWER_ID];
    const choice = parseChoice(raw);

    if (choice === CHOICE_HOST)
    {
        const workspace = await context.repos.add(cwd);
        return {
            repoName: workspace.repoName,
            lines: [`已托管当前目录：${workspace.repoName} → ${workspace.path}`],
            needs: null,
            cancelled: false,
            cleanup: null
        };
    }

    if (choice === CHOICE_ONCE)
    {
        const workspace = await context.repos.add(cwd);
        const repo = context.repos;
        /** @type {() => Promise<void>} */
        const cleanup = async () =>
        {
            try
            {
                await repo.remove(workspace.repoName);
            }
            catch (error)
            {
                // 记录已经不在了（比如中途被别处移除）也算清理完成
            }
        };
        return {
            repoName: workspace.repoName,
            lines: [`临时托管当前目录：${workspace.repoName} → ${workspace.path}（本次执行完就取消托管）`],
            needs: null,
            cancelled: false,
            cleanup
        };
    }

    if (choice === CHOICE_CANCEL)
    {
        return { repoName: null, lines: [], needs: null, cancelled: true, cleanup: null };
    }

    const prefix = raw === undefined ? "" : "输入无效。\n";
    return {
        repoName: null,
        lines: [],
        needs:
        {
            id: ANSWER_ID,
            kind: "text",
            message: `${prefix}当前目录 ${cwd} 还没有托管（仓库名 ${repoName}），要托管吗？`
                + ` ${CHOICE_HOST} 托管  ${CHOICE_ONCE} 仅本次执行  ${CHOICE_CANCEL} 取消`
        },
        cancelled: false,
        cleanup: null
    };
}

/**
 * 显式给了仓库名：以它为准，当前目录是另一个仓库时只提示一行。
 *
 * @param {Pick<AppContext, "repos">} context 应用上下文
 * @param {string} repoName 显式给出的仓库名
 * @param {string} cwd 当前目录
 * @param {boolean} inRepo 当前目录本身是否是 Git 仓库
 * @returns {Promise<TargetRepo>} 解析结果
 */
async function resolveExplicit(context, repoName, cwd, inRepo)
{
    /** @type {string[]} */
    const lines = [];

    if (inRepo)
    {
        const target = await context.repos.findByName(repoName);
        const targetPath = target === null ? null : path.resolve(target.path);

        if (targetPath !== cwd)
        {
            const here = await context.repos.findByPath(cwd);
            const hereName = here === null ? path.basename(cwd) : here.repoName;
            const where = targetPath === null ? "本机没有托管" : `托管在 ${targetPath}`;
            lines.push(
                `提示：当前目录 ${cwd} 也是一个 Git 仓库（${hereName}），`
                + `和正在操作的仓库 ${repoName}（${where}）不是同一个`
            );
        }
    }

    return { repoName, lines, needs: null, cancelled: false, cleanup: null };
}

/**
 * 当前目录本身是不是 Git 仓库：只认目录下直接有 .git，不向上找父目录。
 *
 * @param {string} directory 目录
 * @returns {Promise<boolean>} 是仓库返回 true
 */
export async function isCurrentDirRepo(directory)
{
    if (!fs.existsSync(path.join(directory, ".git")))
    {
        return false;
    }
    return await isGitWorkTree(directory);
}

/**
 * 把用户回答归一成 t / o / c。
 *
 * @param {unknown} raw 原始答案
 * @returns {string | null} t 托管 / o 仅本次 / c 取消；无法识别返回 null
 */
function parseChoice(raw)
{
    if (typeof raw !== "string")
    {
        return null;
    }

    const text = raw.trim().toLowerCase();
    if (text === CHOICE_HOST || text === "托管")
    {
        return CHOICE_HOST;
    }
    if (text === CHOICE_ONCE || text === "仅本次" || text === "临时")
    {
        return CHOICE_ONCE;
    }
    if (text === CHOICE_CANCEL || text === "取消")
    {
        return CHOICE_CANCEL;
    }
    return null;
}
