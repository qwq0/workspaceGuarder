// @ts-check
/**
 * 发现服务：组合 mDNS 广播、mDNS 浏览与设备注册表。
 *
 * 职责：
 *   - 启动时把自己的指纹写进 mDNS TXT 记录并开始广播；
 *   - 浏览局域网设备，把结果交给 PeerRegistry；
 *   - 对外提供"当前能看到哪些设备"的查询接口（带配对状态）。
 *
 * start() 是幂等的：已经在跑就返回 false，不会重复广播。
 */

import { MdnsAdvertiser, MdnsBrowser, TXT_KEY_ALIAS, TXT_KEY_FINGERPRINT, TXT_KEY_PROTOCOL_VERSION } from "./mdns.js";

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
     * @returns {Promise<boolean>} 本次调用真的启动了返回 true；已经在跑或已禁用返回 false
     */
    async start()
    {
        if (this.advertiser !== null || this.browser !== null)
        {
            return false;
        }
        if (!this.config.mdnsEnabled)
        {
            this.logger.debug("mDNS 已禁用，跳过广播与浏览");
            return false;
        }

        const material = await this.identity.material();
        const record = await this.describeSelfRecord();

        const advertiser = new MdnsAdvertiser(
            {
                serviceType: this.config.mdnsServiceType,
                instanceName: record.instanceName,
                port: this.config.listenPort,
                fingerprint: material.fingerprint,
                protocolVersion: this.config.protocolVersion,
                alias: this.config.deviceAlias,
                logger: this.logger
            }
        );
        await advertiser.start();
        this.advertiser = advertiser;

        const browser = new MdnsBrowser(
            {
                serviceType: this.config.mdnsServiceType,
                logger: this.logger
            }
        );
        await browser.start(
            {
                onDevice: (device) => this.registry.markSeen(device),
                onDeviceGone: (instanceName) => this.registry.markGone(instanceName)
            }
        );
        this.browser = browser;

        return true;
    }

    /**
     * 停止广播与浏览。
     *
     * @returns {Promise<void>} 停止完成
     */
    async stop()
    {
        const browser = this.browser;
        const advertiser = this.advertiser;
        this.browser = null;
        this.advertiser = null;

        if (browser !== null)
        {
            await browser.stop();
        }
        if (advertiser !== null)
        {
            await advertiser.stop();
        }
    }

    /**
     * 列出当前看到的设备（带配对标记）。
     *
     * @returns {Promise<DeviceDescriptor[]>} 设备列表
     */
    async listDevices()
    {
        return this.registry.listSeen().map((device) =>
        {
            return { ...device, paired: this.registry.findPaired(device.fingerprint) !== null };
        });
    }

    /**
     * 按指纹查找设备。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @returns {Promise<DeviceDescriptor | null>} 设备或 null
     */
    async findDevice(fingerprint)
    {
        const device = this.registry.listSeen().find((item) => item.fingerprint === fingerprint) ?? null;
        return device;
    }

    /**
     * 组装要写进 mDNS TXT 记录的自己那一条。
     *
     * @returns {Promise<{ instanceName: string, txt: Record<string, string> }>} 广播数据
     */
    async describeSelfRecord()
    {
        const material = await this.identity.material();

        return {
            instanceName: `${this.config.deviceAlias}-${material.deviceId}`,
            txt:
            {
                [TXT_KEY_FINGERPRINT]: material.fingerprint,
                [TXT_KEY_PROTOCOL_VERSION]: this.config.protocolVersion,
                [TXT_KEY_ALIAS]: this.config.deviceAlias
            }
        };
    }
}
