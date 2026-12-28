// @ts-check
/**
 * 发现服务：组合 mDNS 广播、mDNS 浏览与设备注册表。
 *
 * 职责：
 *   - 启动时把自己的指纹写进 mDNS TXT 记录并开始广播；
 *   - 浏览局域网设备，把结果交给 PeerRegistry；
 *   - 对外提供"当前能看到哪些设备"的查询接口（带配对状态）。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").DeviceDescriptor} DeviceDescriptor
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/**
 * 发现服务。
 */
export class DiscoveryService
{
    /**
     * @param {Pick<AppContext, "config" | "logger" | "identity" | "registry">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["config"]} */
        this.config = deps.config;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {AppContext["identity"]} */
        this.identity = deps.identity;
        /** @type {AppContext["registry"]} */
        this.registry = deps.registry;
        /** @type {import("./mdns.js").MdnsAdvertiser | null} */
        this.advertiser = null;
        /** @type {import("./mdns.js").MdnsBrowser | null} */
        this.browser = null;
    }

    /**
     * 启动广播与浏览。
     *
     * @returns {Promise<void>} 启动完成
     */
    async start()
    {
        throw new NotImplementedError("discovery.start");
    }

    /**
     * 停止广播与浏览。
     *
     * @returns {Promise<void>} 停止完成
     */
    async stop()
    {
        throw new NotImplementedError("discovery.stop");
    }

    /**
     * 列出当前看到的设备（带配对标记）。
     *
     * @returns {Promise<DeviceDescriptor[]>} 设备列表
     */
    async listDevices()
    {
        throw new NotImplementedError("discovery.listDevices");
    }

    /**
     * 按指纹查找设备。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @returns {Promise<DeviceDescriptor | null>} 设备或 null
     */
    async findDevice(fingerprint)
    {
        void fingerprint;
        throw new NotImplementedError("discovery.findDevice");
    }

    /**
     * 组装要写进 mDNS TXT 记录的自己那一条。
     *
     * @returns {Promise<{ instanceName: string, txt: Record<string, string> }>} 广播数据
     */
    async describeSelfRecord()
    {
        throw new NotImplementedError("discovery.describeSelfRecord");
    }
}
