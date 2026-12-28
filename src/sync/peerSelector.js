// @ts-check
/**
 * 候选对端的选择规则（pull 与 push 共用）。
 *
 * 规则来自需求：
 *   - 可达设备里**没有**任何一台托管着目标仓库  → 报错 NO_PEER_HAS_REPO；
 *   - 恰好**只有一台**托管着目标仓库            → 直接使用它；
 *   - **超过一台**                              → 交给用户选择（CLI 里是交互式列表）。
 *
 * 这里的 classifyCandidates 是纯函数，方便测试；真正与用户交互的部分由
 * 调用方通过 chooser 回调注入（CLI 用终端选择，库调用可以自己实现）。
 */

import { ErrorCode, WgError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").SyncCandidate} SyncCandidate
 * @typedef {import("../types.js").CandidateResolution} CandidateResolution
 */

/**
 * 对候选集合分类。
 *
 * @param {SyncCandidate[]} candidates 询问过所有可达设备后，声明托管了目标仓库的那些
 * @returns {CandidateResolution} 分类结果
 */
export function classifyCandidates(candidates)
{
    /** @type {SyncCandidate[]} */
    const list = [...candidates];

    if (list.length === 0)
    {
        return { status: "none", candidates: list, selected: null };
    }
    if (list.length === 1)
    {
        return { status: "single", candidates: list, selected: list[0] };
    }
    return { status: "ambiguous", candidates: list, selected: null };
}

/**
 * 依据分类结果得出唯一对端；无法唯一确定时按需求报错或问用户。
 *
 * @param {SyncCandidate[]} candidates 候选集合
 * @param {Object} [options] 选项
 * @param {(candidates: SyncCandidate[]) => Promise<SyncCandidate | null>} [options.choose] 多个候选时的选择回调，返回 null 视为取消
 * @returns {Promise<SyncCandidate>} 选中的对端
 * @throws {WgError} 无候选时 NO_PEER_HAS_REPO；用户取消时 ABORTED
 */
export async function selectCandidate(candidates, options = {})
{
    const resolution = classifyCandidates(candidates);

    if (resolution.status === "none")
    {
        throw new WgError(ErrorCode.NO_PEER_HAS_REPO, "所有可达设备都没有托管这个仓库");
    }
    if (resolution.status === "single" && resolution.selected !== null)
    {
        return resolution.selected;
    }

    if (options.choose === undefined)
    {
        throw new WgError(
            ErrorCode.AMBIGUOUS_PEER,
            `有 ${resolution.candidates.length} 台设备都托管了这个仓库，需要选择其中一台`,
            { extra: { candidates: resolution.candidates } }
        );
    }

    const chosen = await options.choose(resolution.candidates);
    if (chosen === null)
    {
        throw new WgError(ErrorCode.ABORTED, "已取消选择");
    }
    return chosen;
}
