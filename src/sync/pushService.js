// @ts-check
/**
 * push 服务：让对端把本机仓库的新提交 pull 过去。
 *
 * 注意本项目的 push 语义（见 doc/push.md）：
 *   - git 层面**始终使用 pull**，本项目从不执行 git push，也不开放 receive-pack；
 *   - 本机 push 时，发起方（本机）为对端开只读通道，然后给对端发 SYNC_PULL_REQUEST，
 *     由**对端**在它自己的托管工作区里执行 `git pull --ff-only <本机通道 URL> <branch>`。
 */

import { ErrorCode, WgError } from "../core/errors.js";
import { MessageType } from "../protocol/messages.js";
import { createDeviceCertificate } from "../transport/tls.js";
import { connectSession } from "../transport/session.js";
import { currentBranch } from "../repos/gitRunner.js";
import { selectCandidate } from "./peerSelector.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").SyncCandidate} SyncCandidate
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 * @typedef {import("../transport/session.js").SelfMaterial} SelfMaterial
 * @typedef {import("../transport/tls.js").DeviceCertificate} DeviceCertificate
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
        /** @type {{ self: SelfMaterial, certificate: DeviceCertificate } | null} */
        this.transport = null;
    }

    /**
     * 传输层材料（懒加载）。
     *
     * @returns {Promise<{ self: SelfMaterial, certificate: DeviceCertificate }>} 材料
     */
    async createTransport()
    {
        if (this.transport === null)
        {
            const material = await this.identity.material();
            /** @type {SelfMaterial} */
            const self =
            {
                fingerprint: material.fingerprint,
                publicKeyPem: material.publicKeyPem,
                privateKeyPem: material.privateKeyPem,
                deviceId: material.deviceId,
                alias: material.alias,
                protocolVersion: this.config.protocolVersion
            };
            const certificate = await createDeviceCertificate(
                {
                    fingerprint: material.fingerprint,
                    privateKeyPem: material.privateKeyPem,
                    publicKeyPem: material.publicKeyPem
                }
            );
            this.transport = { self, certificate };
        }
        return this.transport;
    }

    /**
     * 问一圈「谁托管了 repoName」，得到候选列表（逐个询问，不并发）。
     *
     * @param {string} repoName 仓库名
     * @returns {Promise<SyncCandidate[]>} 候选列表
     */
    async queryCandidates(repoName)
    {
        const reachable = await this.registry.listReachable();
        const { self, certificate } = await this.createTransport();
        /** @type {SyncCandidate[]} */
        const candidates = [];

        for (const peer of reachable)
        {
            try
            {
                const session = await connectSession(
                    { host: peer.host, port: peer.port },
                    { self, certificate, expectedFingerprint: peer.fingerprint, logger: this.logger }
                );
                await this.registry.touch(peer.fingerprint, { host: peer.host, port: peer.port });
                try
                {
                    const reply = await session.request(MessageType.REPO_QUERY, { repoName }, { expect: [MessageType.REPO_QUERY_RESULT], timeoutMs: 15_000 });
                    if (reply.payload.hosted === true)
                    {
                        candidates.push(
                            {
                                fingerprint: peer.fingerprint,
                                alias: peer.alias,
                                repoName,
                                host: peer.host,
                                port: peer.port
                            }
                        );
                    }
                }
                finally
                {
                    await session.close();
                }
            }
            catch (error)
            {
                this.logger.debug("询问 %s 失败：%s", peer.fingerprint, error instanceof Error ? error.message : String(error));
            }
        }

        return candidates;
    }

    /**
     * 向所有已配对且可达的设备询问，并把本机仓库的提交"推送"给选中的那一台。
     *
     * @param {{ repoName: string, peerFingerprint?: Fingerprint, peerEndpoint?: { host: string, port: number }, branch?: string, choose?: (candidates: SyncCandidate[]) => Promise<SyncCandidate | null> }} request 请求参数
     * @returns {Promise<PushReport>} 报告
     * @throws {WgError} NO_PEER_HAS_REPO / AMBIGUOUS_PEER / GIT_FAILED 等
     */
    async push(request)
    {
        await this.repos.load();

        const workspace = await this.repos.findByName(request.repoName);
        if (workspace === null)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_FOUND, `本机没有托管仓库：${request.repoName}`);
        }

        /** @type {SyncCandidate[]} */
        let candidates;
        if (request.peerEndpoint !== undefined)
        {
            if (request.peerFingerprint === undefined)
            {
                throw new WgError(ErrorCode.USAGE, "用 --peer 时要同时给出对端指纹（--to）");
            }
            const paired = this.registry.findPaired(request.peerFingerprint);
            if (paired === null)
            {
                throw new WgError(ErrorCode.PEER_NOT_PAIRED, "这台设备没有配对过");
            }
            candidates =
            [
                {
                    fingerprint: request.peerFingerprint,
                    alias: paired.alias,
                    repoName: request.repoName,
                    host: request.peerEndpoint.host,
                    port: request.peerEndpoint.port
                }
            ];
        }
        else if (request.peerFingerprint !== undefined)
        {
            const reachable = await this.registry.listReachable();
            const found = reachable.find((item) => item.fingerprint === request.peerFingerprint);
            if (found === undefined)
            {
                throw new WgError(ErrorCode.PEER_UNREACHABLE, "这台设备现在不可达");
            }
            candidates =
            [
                {
                    fingerprint: found.fingerprint,
                    alias: found.alias,
                    repoName: request.repoName,
                    host: found.host,
                    port: found.port
                }
            ];
        }
        else
        {
            candidates = await this.queryCandidates(request.repoName);
        }

        const chosen = await selectCandidate(candidates, { choose: request.choose });
        return await this.pushToCandidate(request.repoName, chosen, { branch: request.branch });
    }

    /**
     * 对选中的对端开通道，并请它执行 pull。
     *
     * @param {string} repoName 仓库名
     * @param {SyncCandidate} candidate 对端
     * @param {{ branch?: string }} [options] 选项
     * @returns {Promise<PushReport>} 报告
     */
    async pushToCandidate(repoName, candidate, options = {})
    {
        const workspace = await this.repos.findByName(repoName);
        if (workspace === null)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_FOUND, `本机没有托管仓库：${repoName}`);
        }

        const branch = options.branch ?? await currentBranch(workspace.path);
        if (branch === null)
        {
            throw new WgError(ErrorCode.GIT_FAILED, "当前处于 detached HEAD 或拿不到分支名，请用 --branch 指定");
        }

        const { self, certificate } = await this.createTransport();
        const session = await connectSession(
            { host: candidate.host, port: candidate.port },
            { self, certificate, expectedFingerprint: candidate.fingerprint, logger: this.logger }
        );

        /** @type {import("../types.js").ChannelGrant | null} */
        let grant = null;

        try
        {
            const localAddress = session.socket.localAddress ?? "127.0.0.1";
            grant = await this.channels.openReadOnlyChannel(
                {
                    repoName,
                    peerFingerprint: candidate.fingerprint,
                    advertiseHost: localAddress
                }
            );

            const reply = await session.request(
                MessageType.SYNC_PULL_REQUEST,
                { repoName, url: grant.url, branch },
                { expect: [MessageType.SYNC_PULL_RESULT], timeoutMs: 180_000 }
            );

            const ok = reply.payload.ok === true;
            if (!ok)
            {
                throw new WgError(
                    ErrorCode.GIT_FAILED,
                    `对端 pull 失败：${typeof reply.payload.message === "string" ? reply.payload.message : "未知原因"}`
                );
            }

            return {
                repoName,
                peerFingerprint: candidate.fingerprint,
                updated: reply.payload.updated === true,
                notes: []
            };
        }
        finally
        {
            if (grant !== null)
            {
                await this.channels.revoke(grant.token);
            }
            await session.close();
        }
    }
}
