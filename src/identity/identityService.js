// @ts-check
/**
 * 身份服务：本机密钥与身份的加载、生成、查询。
 *
 * 数据落盘位置（见 storage/paths.js）：
 *   - identity.json  指纹、公钥、deviceId、创建时间（权限 0600）
 *   - private.key.pem  私钥（权限 0600，永不出网）
 *
 * 原则：指纹必须与公钥对得上；对不上就拒绝加载（视为文件损坏）。
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import { ErrorCode, WgError } from "../core/errors.js";
import { readJson, writeJson } from "../storage/jsonStore.js";
import { computeFingerprint, normalizeFingerprint } from "./fingerprint.js";
import { generateKeyPair, signMessage } from "./keys.js";
import { currentShortHash as computeCurrentShortHash, SHORT_HASH_TIME_STEP_SECONDS } from "./shortHash.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").DeviceIdentity} DeviceIdentity
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/**
 * 本机身份服务。
 */
export class IdentityService
{
    /**
     * @param {Pick<AppContext, "paths" | "config" | "logger">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["paths"]} */
        this.paths = deps.paths;
        /** @type {AppContext["config"]} */
        this.config = deps.config;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {DeviceIdentity | null} */
        this.identity = null;
        /** @type {string | null} */
        this.privateKeyPem = null;
    }

    /**
     * 读取已有的本机身份；不存在时返回 null。
     *
     * @returns {Promise<DeviceIdentity | null>} 身份或 null
     * @throws {WgError} 身份文件损坏、指纹与公钥对不上、私钥缺失时抛 IDENTITY_MISSING
     */
    async load()
    {
        if (this.identity !== null && this.privateKeyPem !== null)
        {
            return this.identity;
        }

        const raw = await readJson(this.paths.identityFile, /** @type {unknown} */ (null));
        if (raw === null)
        {
            return null;
        }

        const identity = validateIdentity(raw);
        const derived = computeFingerprint(identity.publicKey);
        if (derived !== identity.fingerprint)
        {
            throw new WgError(
                ErrorCode.IDENTITY_MISSING,
                "identity.json 里的指纹与公钥对不上，身份文件可能已损坏"
            );
        }

        let privateKeyPem = "";
        try
        {
            privateKeyPem = await fs.readFile(this.paths.privateKeyFile, "utf8");
        }
        catch (error)
        {
            throw new WgError(ErrorCode.IDENTITY_MISSING, "找不到私钥文件 private.key.pem", { cause: error });
        }

        this.identity = identity;
        this.privateKeyPem = privateKeyPem;
        return identity;
    }

    /**
     * 确保本机身份存在：不存在则生成密钥对、计算指纹并落盘。
     *
     * @returns {Promise<DeviceIdentity>} 本机身份
     */
    async ensure()
    {
        const loaded = await this.load();
        if (loaded !== null)
        {
            return loaded;
        }
        return this.create({ overwrite: false });
    }

    /**
     * 生成全新身份；已存在时抛 IDENTITY_EXISTS，除非 overwrite 为 true。
     *
     * @param {{ overwrite?: boolean }} [options] 选项
     * @returns {Promise<DeviceIdentity>} 新身份
     */
    async create(options = {})
    {
        const existing = await this.load();
        if (existing !== null && options.overwrite !== true)
        {
            throw new WgError(ErrorCode.IDENTITY_EXISTS, "本机已有身份，不覆盖（需要重建请显式指定 overwrite）");
        }

        const pair = generateKeyPair();
        const fingerprint = computeFingerprint(pair.publicKeyDer);
        const deviceId = crypto.randomBytes(4).toString("hex");

        /** @type {DeviceIdentity} */
        const identity =
        {
            fingerprint,
            publicKey: pair.publicKeyPem,
            deviceId,
            createdAt: new Date().toISOString()
        };

        await fs.mkdir(this.paths.home, { recursive: true, mode: 0o700 });
        await fs.writeFile(this.paths.privateKeyFile, pair.privateKeyPem, { mode: 0o600 });
        await writeJson(this.paths.identityFile, identity);

        this.identity = identity;
        this.privateKeyPem = pair.privateKeyPem;
        this.logger.info("已生成本机身份：%s", fingerprint);
        return identity;
    }

    /**
     * 供界面展示的自述信息。
     *
     * @returns {Promise<Record<string, string>>} 展示用字段
     */
    async describeSelf()
    {
        const identity = await this.ensure();
        const shortHash = await this.currentShortHash();

        return {
            fingerprint: identity.fingerprint,
            alias: this.config.deviceAlias,
            deviceId: identity.deviceId,
            publicKey: identity.publicKey.trim(),
            createdAt: identity.createdAt,
            shortHash,
            shortHashTtlSeconds: String(SHORT_HASH_TIME_STEP_SECONDS)
        };
    }

    /**
     * 计算此刻的公钥短哈希（配对时给对方看）。
     *
     * @returns {Promise<string>} 8 位十六进制短哈希
     */
    async currentShortHash()
    {
        const identity = await this.ensure();
        return computeCurrentShortHash(identity.publicKey, Date.now());
    }

    /**
     * 用本机私钥签名。
     *
     * @param {Buffer | string} message 待签名数据
     * @returns {Promise<Buffer>} 签名
     */
    async sign(message)
    {
        await this.ensure();
        if (this.privateKeyPem === null)
        {
            throw new WgError(ErrorCode.IDENTITY_MISSING, "私钥尚未加载");
        }
        return signMessage(this.privateKeyPem, message);
    }

    /**
     * 当前身份对应的指纹；未加载时返回 null。
     *
     * @returns {Fingerprint | null} 指纹
     */
    fingerprint()
    {
        return this.identity === null ? null : this.identity.fingerprint;
    }

    /**
     * 拿一份"身份材料"给传输层用（TLS 证书、握手签名都需要它）。
     *
     * @returns {Promise<{ fingerprint: Fingerprint, publicKeyPem: string, privateKeyPem: string, deviceId: string, alias: string }>} 身份材料
     */
    async material()
    {
        const identity = await this.ensure();
        if (this.privateKeyPem === null)
        {
            throw new WgError(ErrorCode.IDENTITY_MISSING, "私钥尚未加载");
        }
        return {
            fingerprint: identity.fingerprint,
            publicKeyPem: identity.publicKey,
            privateKeyPem: this.privateKeyPem,
            deviceId: identity.deviceId,
            alias: this.config.deviceAlias
        };
    }
}

/**
 * 校验 identity.json 的形状。
 *
 * @param {unknown} raw 解析出来的值
 * @returns {DeviceIdentity} 合法身份
 * @throws {WgError} 结构不对时抛 IDENTITY_MISSING
 */
function validateIdentity(raw)
{
    if (raw === null || typeof raw !== "object")
    {
        throw new WgError(ErrorCode.IDENTITY_MISSING, "identity.json 结构不对");
    }

    const record = /** @type {Record<string, unknown>} */ (raw);
    const hasStrings = typeof record.fingerprint === "string"
        && typeof record.publicKey === "string"
        && typeof record.deviceId === "string"
        && typeof record.createdAt === "string";

    if (!hasStrings)
    {
        throw new WgError(ErrorCode.IDENTITY_MISSING, "identity.json 字段缺失或类型不对");
    }

    return {
        fingerprint: normalizeFingerprint(/** @type {string} */ (record.fingerprint)),
        publicKey: /** @type {string} */ (record.publicKey),
        deviceId: /** @type {string} */ (record.deviceId),
        createdAt: /** @type {string} */ (record.createdAt)
    };
}
