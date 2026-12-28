// @ts-check
/**
 * 配对服务。
 *
 * 配对流程（详见 doc/pairing.md）：
 *
 *   1. 双方都在局域网中看到对方（mDNS），各自在候选列表里"选对方的指纹"；
 *   2. 双方各自把"对方的公钥短哈希"输入本机（对方屏幕上显示的 8 位十六进制，
 *      带 60 秒时间片，校验规则见 identity/shortHash.js）；
 *   3. 校验通过后，双方通过 PAIR_PUBLIC_KEY 消息互换完整公钥，
 *      并用指纹（= 公钥哈希）再次核对，确认与自己选择的一致；
 *   4. 双方各发一段随机挑战并互相签名验证，证明持有对应私钥；
 *   5. 全部通过 → 写入 peers.json，配对完成；任一步失败 → PAIR_REJECT 并清理状态。
 *
 * 关键点：任何一步失败都不会留下"半配对"设备；配对状态只存在内存，成功后一次性落盘。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").DeviceDescriptor} DeviceDescriptor
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 * @typedef {import("../types.js").PairedDevice} PairedDevice
 */

/**
 * 配对过程中的会话状态。
 *
 * @typedef {Object} PairingState
 * @property {Fingerprint} peerFingerprint 对方指纹
 * @property {"awaiting-local-hash" | "awaiting-remote-hash" | "awaiting-key" | "awaiting-proof" | "done"} phase 当前阶段
 * @property {string | null} localShortHashInput 本机输入的对方短哈希
 * @property {string | null} remoteShortHashInput 对方发来的本机短哈希
 * @property {string | null} peerPublicKey 收到的对方公钥
 * @property {number} startedAt 开始时间戳（毫秒）
 */

/**
 * 配对服务。
 */
export class PairingService
{
    /**
     * @param {Pick<AppContext, "config" | "logger" | "paths" | "identity" | "discovery" | "registry">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["config"]} */
        this.config = deps.config;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {AppContext["paths"]} */
        this.paths = deps.paths;
        /** @type {AppContext["identity"]} */
        this.identity = deps.identity;
        /** @type {AppContext["discovery"]} */
        this.discovery = deps.discovery;
        /** @type {AppContext["registry"]} */
        this.registry = deps.registry;
        /** @type {Map<Fingerprint, PairingState>} */
        this.sessions = new Map();
    }

    /**
     * 列出可配对的候选设备（局域网中看到、且尚未配对的设备）。
     *
     * @returns {Promise<DeviceDescriptor[]>} 候选设备
     */
    async listCandidates()
    {
        throw new NotImplementedError("pairing.listCandidates");
    }

    /**
     * 向指定指纹的设备发起配对请求。
     *
     * @param {Fingerprint} fingerprint 对方指纹（用户从候选列表中选定）
     * @returns {Promise<PairingState>} 本次配对的状态
     */
    async begin(fingerprint)
    {
        void fingerprint;
        throw new NotImplementedError("pairing.begin");
    }

    /**
     * 处理对方发来的 PAIR_BEGIN 请求：登记状态并等待本机用户确认。
     *
     * @param {DeviceDescriptor} peer 对方设备
     * @returns {Promise<PairingState>} 本次配对的状态
     */
    async accept(peer)
    {
        void peer;
        throw new NotImplementedError("pairing.accept");
    }

    /**
     * 提交用户从对方屏幕上看到的短哈希，与对方公钥比对。
     *
     * 对方公钥此时尚未交换，校验推迟到 PAIR_PUBLIC_KEY 到达时进行，
     * 因此这里只记录输入并进入下一阶段。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} shortHash 用户输入的短哈希
     * @returns {Promise<PairingState>} 更新后的状态
     */
    async submitLocalShortHash(fingerprint, shortHash)
    {
        void fingerprint;
        void shortHash;
        throw new NotImplementedError("pairing.submitLocalShortHash");
    }

    /**
     * 收到对方公钥后，校验短哈希、校验指纹、记录公钥。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} publicKeyPem 对方公钥
     * @param {number} [nowMs] 当前时间，默认 Date.now()
     * @returns {Promise<PairingState>} 更新后的状态
     */
    async acceptPublicKey(fingerprint, publicKeyPem, nowMs)
    {
        void fingerprint;
        void publicKeyPem;
        void nowMs;
        throw new NotImplementedError("pairing.acceptPublicKey");
    }

    /**
     * 校验对方的签名证明，全部通过则写入已配对列表。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {{ challenge: string, signature: string }} proof 对方的挑战-签名
     * @returns {Promise<PairedDevice>} 写入后的配对记录
     */
    async complete(fingerprint, proof)
    {
        void fingerprint;
        void proof;
        throw new NotImplementedError("pairing.complete");
    }

    /**
     * 拒绝或中止一次配对，清理内存状态。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} [reason] 原因说明
     * @returns {Promise<void>} 清理完成
     */
    async abort(fingerprint, reason)
    {
        void fingerprint;
        void reason;
        throw new NotImplementedError("pairing.abort");
    }

    /**
     * 查询某设备当前的配对阶段。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @returns {PairingState | null} 状态或 null
     */
    getState(fingerprint)
    {
        void fingerprint;
        throw new NotImplementedError("pairing.getState");
    }
}
