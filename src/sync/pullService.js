// @ts-check
/**
 * pull 服务：把对端仓库的新提交拉进本机工作区。
 *
 * 流程（见 doc/pull.md）：
 *   1. 逐个询问「已配对且可达」的设备：REPO_QUERY → hosted？
 *   2. 0 台报错 / 1 台直接用 / 多台要求用户选择（selector 抛 AMBIGUOUS_PEER 带候选）
 *   3. 对选中的那台：CHANNEL_OPEN → 对方开一次性只读通道 → CHANNEL_GRANT
 *   4. 本机 git pull --ff-only <通道 URL> <分支>
 *   5. CHANNEL_CLOSE，结束
 */

import { ErrorCode, WgError } from "../core/errors.js";
import { MessageType } from "../protocol/messages.js";
import { createDeviceCertificate } from "../transport/tls.js";
import { connectSession } from "../transport/session.js";
import { pullFromChannel, runGit } from "../repos/gitRunner.js";
import { selectCandidate } from "./peerSelector.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").SyncCandidate} SyncCandidate
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 * @typedef {import("../transport/session.js").SelfMaterial} SelfMaterial
 * @typedef {import("../transport/tls.js").DeviceCertificate} DeviceCertificate
 */

/**
 * 一次 pull 的结果。
 *
 * @typedef {Object} PullReport
 * @property {string} repoName 仓库名
 * @property {Fingerprint} peerFingerprint 实际提供仓库的对端
 * @property {boolean} updated 是否拉到了新提交
 * @property {number} filesChanged 变更文件数（取不到时为 0）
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
     * 向所有已配对且可达的设备询问，并从选中的那台拉取。
     *
     * @param {{ repoName: string, peerFingerprint?: Fingerprint, peerEndpoint?: { host: string, port: number }, branch?: string, choose?: (candidates: SyncCandidate[]) => Promise<SyncCandidate | null> }} request 请求参数
     * @returns {Promise<PullReport>} 报告
     * @throws {WgError} NO_PEER_HAS_REPO / AMBIGUOUS_PEER / GIT_FAILED 等
     */
    async pull(request)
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
                throw new WgError(ErrorCode.USAGE, "用 --peer 时要同时给出对端指纹（--from）");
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
            const paired = this.registry.findPaired(request.peerFingerprint);
            if (paired === null)
            {
                throw new WgError(ErrorCode.PEER_NOT_PAIRED, "这台设备没有配对过");
            }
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
        return await this.pullFromCandidate(request.repoName, chosen, { branch: request.branch });
    }

    /**
     * 对选中的对端申请通道并执行 git pull。
     *
     * @param {string} repoName 仓库名
     * @param {SyncCandidate} candidate 对端
     * @param {{ branch?: string }} [options] 选项
     * @returns {Promise<PullReport>} 报告
     */
    async pullFromCandidate(repoName, candidate, options = {})
    {
        const workspace = await this.repos.findByName(repoName);
        if (workspace === null)
        {
            throw new WgError(ErrorCode.WORKSPACE_NOT_FOUND, `本机没有托管仓库：${repoName}`);
        }

        const { self, certificate } = await this.createTransport();
        const session = await connectSession(
            { host: candidate.host, port: candidate.port },
            { self, certificate, expectedFingerprint: candidate.fingerprint, logger: this.logger }
        );

        try
        {
            const reply = await session.request(MessageType.CHANNEL_OPEN, { repoName }, { expect: [MessageType.CHANNEL_GRANT], timeoutMs: 30_000 });
            const url = typeof reply.payload.url === "string" ? reply.payload.url : "";
            const token = typeof reply.payload.token === "string" ? reply.payload.token : "";
            if (url.length === 0)
            {
                throw new WgError(ErrorCode.CHANNEL_DENIED, "对端没有给出通道地址");
            }

            const before = await headOf(workspace.path);
            await pullFromChannel(workspace, url, { branch: options.branch });
            const after = await headOf(workspace.path);

            await session.send(MessageType.CHANNEL_CLOSE, { token });

            return {
                repoName,
                peerFingerprint: candidate.fingerprint,
                updated: before !== after,
                filesChanged: 0,
                notes: []
            };
        }
        finally
        {
            await session.close();
        }
    }
}

/**
 * 取当前 HEAD 提交号。
 *
 * @param {string} directory 工作区路径
 * @returns {Promise<string>} 提交号（取不到时为空串）
 */
async function headOf(directory)
{
    const result = await runGit(["rev-parse", "HEAD"], { cwd: directory, timeoutMs: 10_000 });
    return result.code === 0 ? result.stdout.trim() : "";
}
