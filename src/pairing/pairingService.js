// @ts-check
/**
 * 配对服务。
 *
 * 流程（详见 doc/pairing.md）：
 *
 *   A（发起方）                                    B（应答方，常驻服务里）
 *   ─ 选 B 的指纹                                  ─ 收到 pair.begin → 记 pending → 回 pair.challenge
 *   ─ 输入 B 的短哈希（本地校验）                    ─ 等 B 的用户确认
 *   ─ 发 pair.challenge / pair.publicKey / pair.confirm
 *   ─ 等 B 的 pair.publicKey / pair.confirm        ─ 用户确认 + 输入 A 的短哈希
 *   ─ 校验 → 写 peers.json                          ─ 校验 → 回 pair.publicKey / pair.confirm → 写 peers.json
 *
 * 关键点：短哈希的校验对象是"TLS 证书里的公钥"（证书 = 身份），
 * 公钥指纹必须等于用户选中的那个指纹；签名必须是针对本次随机 nonce 的。
 */

import crypto from "node:crypto";
import { ErrorCode, WgError } from "../core/errors.js";
import { computeFingerprint, isValidFingerprint } from "../identity/fingerprint.js";
import { verifyShortHash } from "../identity/shortHash.js";
import { signMessage, verifyMessage } from "../identity/keys.js";
import { MessageType } from "../protocol/messages.js";
import { createDeviceCertificate } from "../transport/tls.js";
import { connectSession } from "../transport/session.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").DeviceDescriptor} DeviceDescriptor
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 * @typedef {import("../types.js").PairedDevice} PairedDevice
 * @typedef {import("../transport/session.js").Session} Session
 * @typedef {import("../transport/session.js").SelfMaterial} SelfMaterial
 * @typedef {import("../transport/tls.js").DeviceCertificate} DeviceCertificate
 */

/**
 * 入站（别人请求和我配对）的待确认记录。
 *
 * @typedef {Object} PendingPairing
 * @property {Fingerprint} fingerprint 对方指纹
 * @property {string} alias 对方别名
 * @property {Session} session 对方那条已经握手的会话（由配对流程接管）
 * @property {string} ownNonce 我方发出的随机数
 * @property {string} peerPublicKeyPem 对方证书里的公钥
 * @property {number} receivedAt 收到请求的时间
 */

/**
 * 出站（我发起配对）的进行中记录。
 *
 * @typedef {Object} ActivePairing
 * @property {Fingerprint} fingerprint 对方指纹
 * @property {DeviceDescriptor} device 对方设备
 * @property {Session} session 会话
 * @property {string} peerNonce 对方给的随机数
 * @property {string} ownNonce 我方发出的随机数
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

        /** @type {Map<Fingerprint, PendingPairing>} */
        this.pending = new Map();
        /** @type {Map<Fingerprint, ActivePairing>} */
        this.active = new Map();

        /** @type {{ self: SelfMaterial, certificate: DeviceCertificate } | null} */
        this.transport = null;
    }

    /**
     * 准备传输层需要的 self 与证书（懒加载一次，之后复用）。
     *
     * @returns {Promise<{ self: SelfMaterial, certificate: DeviceCertificate }>} 传输材料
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
     * 列出可配对的候选设备（局域网中看到、且尚未配对的设备）。
     *
     * @returns {Promise<DeviceDescriptor[]>} 候选设备
     */
    async listCandidates()
    {
        const identity = await this.identity.load();
        const selfFingerprint = identity === null ? "" : identity.fingerprint;
        const devices = await this.discovery.listDevices();
        return devices.filter((device) => device.fingerprint !== selfFingerprint
            && this.registry.findPaired(device.fingerprint) === null);
    }

    /**
     * 列出等待本机确认的配对请求。
     *
     * @returns {Promise<Array<{ fingerprint: Fingerprint, alias: string, receivedAt: number }>>} 待确认列表
     */
    async listPending()
    {
        return [...this.pending.values()].map((pending) =>
        {
            return { fingerprint: pending.fingerprint, alias: pending.alias, receivedAt: pending.receivedAt };
        });
    }

    /**
     * 向指定指纹的设备发起配对：连上它、发 pair.begin、拿到它的 challenge。
     *
     * @param {Fingerprint} fingerprint 对方指纹（用户从候选列表中选定）
     * @param {{ host: string, port: number }} [endpoint] 直接给的地址（mDNS 看不到时用 --peer）
     * @returns {Promise<{ fingerprint: Fingerprint, alias: string }>} 对端信息（接着要输入对方短哈希）
     * @throws {WgError} 设备不在局域网 / 已配对 / 连不上
     */
    async begin(fingerprint, endpoint)
    {
        if (!isValidFingerprint(fingerprint))
        {
            throw new WgError(ErrorCode.FINGERPRINT_INVALID, `指纹格式不合法：${fingerprint}`);
        }
        if (this.registry.findPaired(fingerprint) !== null)
        {
            throw new WgError(ErrorCode.PAIRING_ALREADY_PAIRED, "这台设备已经配对过了");
        }
        if (this.active.has(fingerprint))
        {
            throw new WgError(ErrorCode.PAIRING_ALREADY_PAIRED, "已经有一个进行中的配对");
        }

        /** @type {DeviceDescriptor | null} */
        let device = null;
        if (endpoint !== undefined)
        {
            device =
            {
                fingerprint,
                instanceName: "",
                alias: fingerprint,
                host: endpoint.host,
                port: endpoint.port,
                protocolVersion: this.config.protocolVersion,
                seenAt: Date.now(),
                paired: false
            };
        }
        else
        {
            device = await this.discovery.findDevice(fingerprint);
        }
        if (device === null)
        {
            throw new WgError(ErrorCode.PEER_UNREACHABLE, "没有在局域网里看到这台设备（先 wguard discover 看看）");
        }

        const { self, certificate } = await this.createTransport();
        const session = await connectSession(
            { host: device.host, port: device.port },
            { self, certificate, expectedFingerprint: fingerprint, logger: this.logger }
        );

        try
        {
            await session.send(MessageType.PAIR_BEGIN, { fingerprint: self.fingerprint, alias: self.alias });
            const reply = await session.next(30_000);
            if (reply.type === MessageType.PAIR_REJECT || reply.type === MessageType.ERROR)
            {
                throw new WgError(ErrorCode.PAIRING_DECLINED, "对端拒绝或暂不能配对");
            }
            if (reply.type !== MessageType.PAIR_CHALLENGE)
            {
                throw new WgError(ErrorCode.PROTOCOL_ERROR, `配对期望 pair.challenge，收到 ${reply.type}`);
            }
            const peerNonce = typeof reply.payload.nonce === "string" ? reply.payload.nonce : "";
            if (peerNonce.length === 0)
            {
                throw new WgError(ErrorCode.PROTOCOL_ERROR, "pair.challenge 缺少 nonce");
            }

            this.active.set(
                fingerprint,
                {
                    fingerprint,
                    device,
                    session,
                    peerNonce,
                    ownNonce: crypto.randomBytes(16).toString("hex")
                }
            );
            return { fingerprint: device.fingerprint, alias: device.alias };
        }
        catch (error)
        {
            await session.close();
            throw error;
        }
    }

    /**
     * 发起方提交"用户输入的对方短哈希"：校验 → 发自己的 challenge / 公钥 / 签名 → 等对方回同两样 → 完成。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} shortHash 用户输入的 8 位短哈希
     * @returns {Promise<PairedDevice>} 配对完成后的记录
     */
    async submitLocalShortHash(fingerprint, shortHash)
    {
        const active = this.active.get(fingerprint);
        if (active === undefined)
        {
            throw new WgError(ErrorCode.USAGE, "没有进行中的配对；先用 wguard pair 发起");
        }

        const { self } = await this.createTransport();

        // 对方公钥来自 TLS 证书（证书 = 身份），先核短哈希
        const check = verifyShortHash(active.session.peerPublicKeyPem, shortHash, Date.now());
        if (!check.ok)
        {
            await this.abort(fingerprint, check.kind === "expired" ? "short-hash-expired" : "short-hash-mismatch");
            throw new WgError(
                check.kind === "expired" ? ErrorCode.SHORT_HASH_EXPIRED : ErrorCode.SHORT_HASH_MISMATCH,
                check.kind === "expired" ? "对方短哈希已过期，请让对方重新报一次" : "短哈希对不上，请核对对方屏幕上的值"
            );
        }

        try
        {
            await active.session.send(MessageType.PAIR_CHALLENGE, { nonce: active.ownNonce });
            await active.session.send(MessageType.PAIR_PUBLIC_KEY, { publicKey: self.publicKeyPem });
            await active.session.send(
                MessageType.PAIR_CONFIRM,
                { signature: signMessage(self.privateKeyPem, active.peerNonce).toString("base64") }
            );

            /** @type {string | null} */
            let peerPublicKeyPem = null;
            /** @type {string | null} */
            let peerSignature = null;
            const deadline = Date.now() + 120_000;

            while (peerPublicKeyPem === null || peerSignature === null)
            {
                const remaining = deadline - Date.now();
                if (remaining <= 0)
                {
                    throw new WgError(ErrorCode.PAIRING_TIMEOUT, "等对方确认超时（对方可能还没点确认）");
                }
                const message = await active.session.next(remaining);
                if (message.type === MessageType.PAIR_REJECT)
                {
                    throw new WgError(ErrorCode.PAIRING_DECLINED, "对端拒绝了配对");
                }
                if (message.type === MessageType.PAIR_PUBLIC_KEY)
                {
                    peerPublicKeyPem = typeof message.payload.publicKey === "string" ? message.payload.publicKey : null;
                }
                if (message.type === MessageType.PAIR_CONFIRM)
                {
                    peerSignature = typeof message.payload.signature === "string" ? message.payload.signature : null;
                }
            }

            const publicKeyOk = computeFingerprint(peerPublicKeyPem) === fingerprint;
            const signatureOk = verifyMessage(
                active.session.peerPublicKeyPem,
                active.ownNonce,
                Buffer.from(peerSignature, "base64")
            );
            if (!publicKeyOk || !signatureOk)
            {
                await this.abort(fingerprint, publicKeyOk ? "bad-signature" : "fingerprint-mismatch");
                throw new WgError(ErrorCode.PAIRING_VERIFY_FAILED, "对端公钥或签名校验失败");
            }

            const record = await this.finishPairing(fingerprint, active.device.alias);
            await active.session.close();
            this.active.delete(fingerprint);
            return record;
        }
        catch (error)
        {
            await this.safeClose(active.session);
            this.active.delete(fingerprint);
            throw error;
        }
    }

    /**
     * 应答方：处理入站消息。
     *
     * 处理 pair.begin 时返回 "detached"（把会话交给配对流程，别再当普通请求读）；
     * 其它配对消息不该走到这里（会话已经交给 pending 持有）。
     *
     * @param {Session} session 会话
     * @param {import("../protocol/messages.js").WgMessage} message 消息
     * @returns {Promise<"detached" | "continue">} 是否把会话从普通请求循环里摘出去
     */
    async handleInbound(session, message)
    {
        if (message.type !== MessageType.PAIR_BEGIN)
        {
            return "continue";
        }

        const fingerprint = session.peerFingerprint;
        if (this.registry.findPaired(fingerprint) !== null)
        {
            await session.send(MessageType.PAIR_REJECT, { reason: "already-paired" });
            return "continue";
        }

        const ownNonce = crypto.randomBytes(16).toString("hex");
        /** @type {PendingPairing} */
        const pending =
        {
            fingerprint,
            alias: typeof message.payload.alias === "string" ? message.payload.alias : "",
            session,
            ownNonce,
            peerPublicKeyPem: session.peerPublicKeyPem,
            receivedAt: Date.now()
        };
        this.pending.set(fingerprint, pending);

        session.socket.once("close", () =>
        {
            if (this.pending.get(fingerprint)?.session === session)
            {
                this.pending.delete(fingerprint);
            }
        });

        await session.send(MessageType.PAIR_CHALLENGE, { nonce: ownNonce });
        this.logger.info("收到来自 %s（%s）的配对请求，等待本机确认", fingerprint, pending.alias);
        return "detached";
    }

    /**
     * 应答方：用户确认后完成配对。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} shortHash 用户输入的对方短哈希
     * @returns {Promise<PairedDevice>} 配对完成后的记录
     */
    async acceptPending(fingerprint, shortHash)
    {
        const pending = this.pending.get(fingerprint);
        if (pending === undefined)
        {
            throw new WgError(ErrorCode.USAGE, "没有等待确认的配对请求");
        }

        const check = verifyShortHash(pending.peerPublicKeyPem, shortHash, Date.now());
        if (!check.ok)
        {
            await this.rejectPending(fingerprint, check.kind === "expired" ? "short-hash-expired" : "short-hash-mismatch");
            throw new WgError(
                check.kind === "expired" ? ErrorCode.SHORT_HASH_EXPIRED : ErrorCode.SHORT_HASH_MISMATCH,
                check.kind === "expired" ? "对方短哈希已过期，请让对方重新报一次" : "短哈希对不上，请核对对方屏幕上的值"
            );
        }

        const { self } = await this.createTransport();

        /** @type {string | null} */
        let peerNonce = null;
        /** @type {string | null} */
        let peerConfirm = null;
        /** @type {string | null} */
        let peerPublicKeyPem = null;
        const deadline = Date.now() + 120_000;

        try
        {
            while (peerNonce === null || peerConfirm === null || peerPublicKeyPem === null)
            {
                const remaining = deadline - Date.now();
                if (remaining <= 0)
                {
                    throw new WgError(ErrorCode.PAIRING_TIMEOUT, "等对方发来公钥和签名超时");
                }
                const message = await pending.session.next(remaining);

                if (message.type === MessageType.PAIR_CHALLENGE)
                {
                    peerNonce = typeof message.payload.nonce === "string" ? message.payload.nonce : null;
                }
                else if (message.type === MessageType.PAIR_PUBLIC_KEY)
                {
                    peerPublicKeyPem = typeof message.payload.publicKey === "string" ? message.payload.publicKey : null;
                }
                else if (message.type === MessageType.PAIR_CONFIRM)
                {
                    peerConfirm = typeof message.payload.signature === "string" ? message.payload.signature : null;
                }
                else if (message.type === MessageType.PAIR_REJECT)
                {
                    throw new WgError(ErrorCode.PAIRING_DECLINED, "对端放弃了配对");
                }
            }

            const publicKeyOk = computeFingerprint(peerPublicKeyPem) === fingerprint;
            const signatureOk = verifyMessage(
                pending.peerPublicKeyPem,
                pending.ownNonce,
                Buffer.from(peerConfirm, "base64")
            );
            if (!publicKeyOk || !signatureOk || peerNonce === null)
            {
                await this.rejectPending(fingerprint, publicKeyOk ? "bad-signature" : "fingerprint-mismatch");
                throw new WgError(ErrorCode.PAIRING_VERIFY_FAILED, "对端公钥或签名校验失败");
            }

            await pending.session.send(MessageType.PAIR_PUBLIC_KEY, { publicKey: self.publicKeyPem });
            await pending.session.send(
                MessageType.PAIR_CONFIRM,
                { signature: signMessage(self.privateKeyPem, peerNonce).toString("base64") }
            );

            const record = await this.finishPairing(fingerprint, pending.alias);
            await this.safeClose(pending.session);
            this.pending.delete(fingerprint);
            return record;
        }
        catch (error)
        {
            await this.safeClose(pending.session);
            this.pending.delete(fingerprint);
            throw error;
        }
    }

    /**
     * 应答方：拒绝一个待确认请求。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} [reason] 原因
     * @returns {Promise<void>} 处理完成
     */
    async rejectPending(fingerprint, reason = "declined")
    {
        const pending = this.pending.get(fingerprint);
        if (pending === undefined)
        {
            return;
        }
        this.pending.delete(fingerprint);
        try
        {
            await pending.session.send(MessageType.PAIR_REJECT, { reason });
        }
        catch
        {
            // 对方可能已经走了
        }
        await this.safeClose(pending.session);
    }

    /**
     * 发起方：中止配对。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} [reason] 原因
     * @returns {Promise<void>} 处理完成
     */
    async abort(fingerprint, reason = "declined")
    {
        const active = this.active.get(fingerprint);
        if (active === undefined)
        {
            return;
        }
        this.active.delete(fingerprint);
        try
        {
            await active.session.send(MessageType.PAIR_REJECT, { reason });
        }
        catch
        {
            // 对方可能已经走了
        }
        await this.safeClose(active.session);
    }

    /**
     * 查询某设备当前的配对情况。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @returns {"active" | "pending" | null} 状态
     */
    getState(fingerprint)
    {
        if (this.active.has(fingerprint))
        {
            return "active";
        }
        if (this.pending.has(fingerprint))
        {
            return "pending";
        }
        return null;
    }

    /**
     * 写入配对记录（两边共用）。
     *
     * @param {Fingerprint} fingerprint 对方指纹
     * @param {string} alias 对方别名
     * @returns {Promise<PairedDevice>} 写入的记录
     */
    async finishPairing(fingerprint, alias)
    {
        const pending = this.pending.get(fingerprint) ?? null;
        const active = this.active.get(fingerprint) ?? null;
        const session = active !== null ? active.session : (pending !== null ? pending.session : null);
        const publicKeyPem = session !== null
            ? session.peerPublicKeyPem
            : (pending !== null ? pending.peerPublicKeyPem : "");

        // 别名优先用握手时对方自报的：--peer 配对时 device.alias 只是指纹，不能当别名
        const handshakeAlias = session !== null && session.peerInfo !== null ? session.peerInfo.alias : "";
        const finalAlias = handshakeAlias.length > 0 ? handshakeAlias : alias;

        /** @type {PairedDevice} */
        const record =
        {
            fingerprint,
            publicKey: publicKeyPem,
            alias: finalAlias.length > 0 ? finalAlias : fingerprint,
            pairedAt: new Date().toISOString()
        };

        await this.registry.addPaired(record);
        this.logger.info("配对完成：%s（%s）", record.alias, record.fingerprint);
        return record;
    }

    /**
     * @param {Session} session 会话
     * @returns {Promise<void>} 关闭完成
     */
    async safeClose(session)
    {
        try
        {
            await session.close();
        }
        catch
        {
            // 已经关了就算了
        }
    }
}
