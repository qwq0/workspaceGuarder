// @ts-check
/**
 * 身份服务：本机密钥与身份的加载、生成、查询。
 *
 * 数据落盘位置（见 storage/paths.js）：
 *   - identity.json  指纹、公钥、deviceId、创建时间
 *   - private.key.pem  私钥（权限 0600，永不出网）
 *
 * 状态：骨架。除类型与签名外尚未实现，所有方法抛 NotImplementedError。
 */

import { NotImplementedError } from "../core/errors.js";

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
    }

    /**
     * 读取已有的本机身份；不存在时返回 null。
     *
     * @returns {Promise<DeviceIdentity | null>} 身份或 null
     */
    async load()
    {
        throw new NotImplementedError("identity.load");
    }

    /**
     * 确保本机身份存在：不存在则生成密钥对、计算指纹并落盘。
     *
     * @returns {Promise<DeviceIdentity>} 本机身份
     */
    async ensure()
    {
        throw new NotImplementedError("identity.ensure");
    }

    /**
     * 生成全新身份；已存在时抛 IDENTITY_EXISTS，除非 overwrite 为 true。
     *
     * @param {{ overwrite?: boolean }} [options] 选项
     * @returns {Promise<DeviceIdentity>} 新身份
     */
    async create(options)
    {
        void options;
        throw new NotImplementedError("identity.create");
    }

    /**
     * 供界面展示的自述信息：指纹、别名、deviceId、公钥指纹与当前短哈希。
     *
     * @returns {Promise<Record<string, string>>} 展示用字段
     */
    async describeSelf()
    {
        throw new NotImplementedError("identity.describeSelf");
    }

    /**
     * 计算此刻的公钥短哈希（配对时给对方看）。
     *
     * @returns {Promise<string>} 8 位十六进制短哈希
     */
    async currentShortHash()
    {
        throw new NotImplementedError("identity.currentShortHash");
    }

    /**
     * 用本机私钥签名。
     *
     * @param {Buffer | string} message 待签名数据
     * @returns {Promise<Buffer>} 签名
     */
    async sign(message)
    {
        void message;
        throw new NotImplementedError("identity.sign");
    }

    /**
     * 当前身份对应的指纹；未加载时返回 null。
     *
     * @returns {Fingerprint | null} 指纹
     */
    fingerprint()
    {
        throw new NotImplementedError("identity.fingerprint");
    }
}
