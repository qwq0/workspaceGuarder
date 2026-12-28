// @ts-check
/**
 * pull 服务：把对端仓库的新提交拉进本机工作区。
 *
 * 流程（详解见 doc/pull.md）：
 *
 *   1. 本机需要对端提供只读通道：连上所有"已配对且可达"的设备；
 *   2. 对每台设备发 REPO_QUERY(repoName)，对方回答"托管了 / 没托管"；
 *   3. 汇总应答 → 0 台报错，1 台直接用，多台交用户选择（见 sync/peerSelector.js）；
 *   4. 对选中的那台发 CHANNEL_OPEN，对方为该仓库开一条一次性的只读通道并回 CHANNEL_GRANT；
 *   5. 本机 `git pull <通道 URL> <branch>`（只读，不会写入对端）；
 *   6. 结束：吊销通道（对方自动回收），上报结果。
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
 * 一次 pull 的结果。
 *
 * @typedef {Object} PullReport
 * @property {string} repoName 仓库名
 * @property {Fingerprint} peerFingerprint 实际提供仓库的对端
 * @property {boolean} updated 是否拉到了新提交
 * @property {number} filesChanged 变更文件数（来自 git 输出，取不到时为 0）
 * @property {string[]} notes 过程提示（例如跳过不可达设备）
 */

/**
 * pull 服务。
 */
export class PullService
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
     * 向所有已配对且可达的设备询问，并从选中的那台拉取。
     *
     * @param {Object} request 请求参数
     * @param {string} request.repoName 仓库名
     * @param {Fingerprint} [request.peerFingerprint] 指定对端（跳过询问与选择）
     * @param {(candidates: SyncCandidate[]) => Promise<SyncCandidate | null>} [request.choose] 多候选时的选择回调
     * @param {string} [request.branch] 分支名，默认取当前分支
     * @returns {Promise<PullReport>} 报告
     * @throws {import("../core/errors.js").WgError} NO_PEER_HAS_REPO / AMBIGUOUS_PEER / GIT_FAILED 等
     */
    async pull(request)
    {
        void request;
        throw new NotImplementedError("sync.pull");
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
        throw new NotImplementedError("sync.pull.queryCandidates");
    }

    /**
     * 对选中的对端申请通道并执行 git pull。
     *
     * @param {string} repoName 仓库名
     * @param {SyncCandidate} candidate 对端
     * @param {{ branch?: string }} [options] 选项
     * @returns {Promise<PullReport>} 报告
     */
    async pullFromCandidate(repoName, candidate, options)
    {
        void repoName;
        void candidate;
        void options;
        throw new NotImplementedError("sync.pull.pullFromCandidate");
    }
}
