// @ts-check
/**
 * push 服务：让对端把本机仓库的新提交 pull 过去。
 *
 * 注意本项目的 push 语义（详解见 doc/push.md）：
 *
 *   - git 层面**始终使用 pull**，本项目从不执行 git push，也不开放 receive-pack；
 *   - 本机 push 时，发起方（本机）为对端开只读通道，然后给对端发 SYNC_PULL_REQUEST，
 *     由**对端**在它自己的托管工作区里执行 `git pull <本机通道 URL> <branch>`；
 *   - 也就是说"push"是"请对方从我这里拉"，数据流向与 pull 相反，但通道仍只读。
 *
 * 流程：
 *   1. 连上所有已配对且可达的设备，发 REPO_QUERY(repoName) 问谁托管了同名仓库；
 *   2. 0 台报错，1 台直接用，多台交用户选择（见 sync/peerSelector.js）；
 *   3. 对选中的那台：本机 CHANNEL_OPEN 开只读通道 → 发 SYNC_PULL_REQUEST(repoName, url, branch)；
 *   4. 对端执行 git pull 并回 SYNC_PULL_RESULT；
 *   5. 结束：吊销通道，上报结果。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").SyncCandidate} SyncCandidate
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/**
 * 一次 push 的结果。
 *
 * @typedef {Object} PushReport
 * @property {string} repoName 仓库名
 * @property {Fingerprint} peerFingerprint 实际接收提交的对端
 * @property {boolean} updated 对端是否真的拉到了新提交
 * @property {string[]} notes 过程提示
 */

/**
 * push 服务。
 */
export class PushService
{
    /**
     * @param {Pick<AppContext, "config" | "logger" | "identity" | "discovery" | "registry" | "repos" | "channels">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["config"]} */
        this.config = deps.config;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {AppContext["identity"]} */
        this.identity = deps.identity;
        /** @type {AppContext["discovery"]} */
        this.discovery = deps.discovery;
        /** @type {AppContext["registry"]} */
        this.registry = deps.registry;
        /** @type {AppContext["repos"]} */
        this.repos = deps.repos;
        /** @type {AppContext["channels"]} */
        this.channels = deps.channels;
    }

    /**
     * 向所有已配对且可达的设备询问，并把本机仓库的提交"推送"给选中的那一台。
     *
     * @param {Object} request 请求参数
     * @param {string} request.repoName 仓库名
     * @param {Fingerprint} [request.peerFingerprint] 指定对端（跳过询问与选择）
     * @param {(candidates: SyncCandidate[]) => Promise<SyncCandidate | null>} [request.choose] 多候选时的选择回调
     * @param {string} [request.branch] 分支名，默认取当前分支
     * @returns {Promise<PushReport>} 报告
     * @throws {import("../core/errors.js").WgError} NO_PEER_HAS_REPO / AMBIGUOUS_PEER / GIT_FAILED 等
     */
    async push(request)
    {
        void request;
        throw new NotImplementedError("sync.push");
    }

    /**
     * 询问所有可达设备是否托管了某仓库，得到候选列表。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<SyncCandidate[]>} 候选列表
     */
    async queryCandidates(repoName)
    {
        void repoName;
        throw new NotImplementedError("sync.push.queryCandidates");
    }

    /**
     * 对选中的对端开通道，并请它执行 pull。
     *
     * @param {string} repoName 仓库名
     * @param {SyncCandidate} candidate 对端
     * @param {{ branch?: string }} [options] 选项
     * @returns {Promise<PushReport>} 报告
     */
    async pushToCandidate(repoName, candidate, options)
    {
        void repoName;
        void candidate;
        void options;
        throw new NotImplementedError("sync.push.pushToCandidate");
    }
}
