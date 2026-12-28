// @ts-check
/**
 * mDNS 广播与浏览。
 *
 * 依赖 bonjour-service。服务类型默认 `_wsguarder._tcp`，TXT 记录携带设备指纹：
 *
 *     fp    = WG-XXXXX-XXXXX-XXXXX-XXXXX   设备指纹（必填，用于识别设备）
 *     ver   = 1                            协议版本
 *     alias = 设备别名（UTF-8，可省略）
 *
 * 对端收到广播后即可拿到指纹，与"已配对列表"或"待配对候选"比对。
 * 广播本身不提供任何信任，只是发现手段；真实性在配对阶段用公钥验证。
 *
 * 状态：骨架。start/stop 等方法尚未实现。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").DeviceDescriptor} DeviceDescriptor
 * @typedef {import("../core/logger.js").Logger} Logger
 */

/** TXT 记录里指纹的键名。 */
export const TXT_KEY_FINGERPRINT = "fp";

/** TXT 记录里协议版本的键名。 */
export const TXT_KEY_PROTOCOL_VERSION = "ver";

/** TXT 记录里设备别名的键名。 */
export const TXT_KEY_ALIAS = "alias";

/**
 * 广播所需的参数。
 *
 * @typedef {Object} AdvertiserOptions
 * @property {string} serviceType mDNS 服务类型
 * @property {string} instanceName 实例名（建议 `<别名>-<deviceId>`）
 * @property {number} port 端口
 * @property {string} fingerprint 设备指纹
 * @property {string} protocolVersion 协议版本
 * @property {string} alias 设备别名
 * @property {Logger} logger 日志器
 */

/**
 * 把本机注册到 mDNS。
 */
export class MdnsAdvertiser
{
    /**
     * @param {AdvertiserOptions} options 广播参数
     */
    constructor(options)
    {
        /** @type {AdvertiserOptions} */
        this.options = options;
        /** @type {import("bonjour-service").Service | null} */
        this.published = null;
        /** @type {import("bonjour-service").Bonjour | null} */
        this.bonjour = null;
    }

    /**
     * 组装 TXT 记录。
     *
     * @returns {Record<string, string>} TXT 记录
     */
    buildTxtRecord()
    {
        return {
            [TXT_KEY_FINGERPRINT]: this.options.fingerprint,
            [TXT_KEY_PROTOCOL_VERSION]: this.options.protocolVersion,
            [TXT_KEY_ALIAS]: this.options.alias
        };
    }

    /**
     * 开始广播。
     *
     * @returns {Promise<void>} 广播启动完成
     */
    async start()
    {
        throw new NotImplementedError("discovery.mdns.advertiser.start");
    }

    /**
     * 停止广播并释放 socket。
     *
     * @returns {Promise<void>} 广播已停止
     */
    async stop()
    {
        throw new NotImplementedError("discovery.mdns.advertiser.stop");
    }
}

/**
 * 浏览局域网内的其它 workspaceGuarder 设备。
 */
export class MdnsBrowser
{
    /**
     * @param {{ serviceType: string, logger: Logger }} options 浏览参数
     */
    constructor(options)
    {
        /** @type {string} */
        this.serviceType = options.serviceType;
        /** @type {Logger} */
        this.logger = options.logger;
        /** @type {import("bonjour-service").Browser | null} */
        this.browser = null;
    }

    /**
     * 开始浏览。发现设备时调用 onDevice，设备下线时调用 onDeviceGone。
     *
     * @param {{ onDevice: (device: DeviceDescriptor) => void, onDeviceGone?: (instanceName: string) => void }} handlers 回调
     * @returns {Promise<void>} 浏览启动完成
     */
    async start(handlers)
    {
        void handlers;
        throw new NotImplementedError("discovery.mdns.browser.start");
    }

    /**
     * 停止浏览。
     *
     * @returns {Promise<void>} 浏览已停止
     */
    async stop()
    {
        throw new NotImplementedError("discovery.mdns.browser.stop");
    }

    /**
     * 把 bonjour-service 上报的 service 对象转成 DeviceDescriptor。
     *
     * @param {any} service bonjour-service 的 service 对象
     * @returns {DeviceDescriptor | null} 转换结果；缺少指纹时返回 null
     */
    toDeviceDescriptor(service)
    {
        void service;
        throw new NotImplementedError("discovery.mdns.browser.toDeviceDescriptor");
    }
}
