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
 */

import net from "node:net";
import { Bonjour } from "bonjour-service";
import { ErrorCode, WgError } from "../core/errors.js";
import { isValidFingerprint, normalizeFingerprint } from "../identity/fingerprint.js";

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
        if (this.bonjour !== null)
        {
            return;
        }

        const bonjour = new Bonjour(
            {},
            (/** @type {unknown} */ error) =>
            {
                this.options.logger.warn("mDNS 广播错误：%s", describeError(error));
            }
        );

        try
        {
            this.published = bonjour.publish(
                {
                    name: this.options.instanceName,
                    type: this.options.serviceType,
                    port: this.options.port,
                    txt: this.buildTxtRecord()
                }
            );
        }
        catch (error)
        {
            bonjour.destroy();
            throw new WgError(ErrorCode.IO_ERROR, "mDNS 广播启动失败", { cause: error });
        }

        this.bonjour = bonjour;
        this.options.logger.debug("已开始 mDNS 广播：%s", this.options.instanceName);
    }

    /**
     * 停止广播并释放 socket。
     *
     * @returns {Promise<void>} 广播已停止
     */
    async stop()
    {
        const published = this.published;
        const bonjour = this.bonjour;

        this.published = null;
        this.bonjour = null;

        if (published !== null)
        {
            try
            {
                published.stop();
            }
            catch (error)
            {
                this.options.logger.debug("停止 mDNS 服务失败：%s", describeError(error));
            }
        }
        if (bonjour !== null)
        {
            try
            {
                bonjour.destroy();
            }
            catch (error)
            {
                this.options.logger.debug("销毁 mDNS 实例失败：%s", describeError(error));
            }
        }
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
        /** @type {import("bonjour-service").Bonjour | null} */
        this.bonjour = null;
    }

    /**
     * 开始浏览。发现设备时调用 onDevice，设备下线时调用 onDeviceGone。
     *
     * @param {{ onDevice: (device: DeviceDescriptor) => void, onDeviceGone?: (instanceName: string) => void }} handlers 回调
     * @returns {Promise<void>} 浏览启动完成
     */
    async start(handlers)
    {
        if (this.bonjour !== null)
        {
            return;
        }

        const bonjour = new Bonjour(
            {},
            (/** @type {unknown} */ error) =>
            {
                this.logger.warn("mDNS 浏览错误：%s", describeError(error));
            }
        );

        const browser = bonjour.find({ type: this.serviceType });

        browser.on("up", (service) =>
        {
            const descriptor = this.toDeviceDescriptor(service);
            if (descriptor === null)
            {
                return;
            }
            handlers.onDevice(descriptor);
        });

        browser.on("down", (service) =>
        {
            if (handlers.onDeviceGone !== undefined)
            {
                handlers.onDeviceGone(service.name);
            }
        });

        this.bonjour = bonjour;
        this.browser = browser;
        this.logger.debug("已开始 mDNS 浏览：%s", this.serviceType);
    }

    /**
     * 停止浏览。
     *
     * @returns {Promise<void>} 浏览已停止
     */
    async stop()
    {
        const browser = this.browser;
        const bonjour = this.bonjour;

        this.browser = null;
        this.bonjour = null;

        if (browser !== null)
        {
            try
            {
                browser.stop();
            }
            catch (error)
            {
                this.logger.debug("停止 mDNS 浏览失败：%s", describeError(error));
            }
        }
        if (bonjour !== null)
        {
            try
            {
                bonjour.destroy();
            }
            catch (error)
            {
                this.logger.debug("销毁 mDNS 实例失败：%s", describeError(error));
            }
        }
    }

    /**
     * 把 bonjour-service 上报的 service 对象转成 DeviceDescriptor。
     *
     * @param {any} service bonjour-service 的 service 对象
     * @returns {DeviceDescriptor | null} 转换结果；缺少指纹或指纹非法时返回 null
     */
    toDeviceDescriptor(service)
    {
        const txt = /** @type {Record<string, unknown>} */ (service?.txt ?? {});
        const rawFingerprint = txt[TXT_KEY_FINGERPRINT];

        if (typeof rawFingerprint !== "string" || !isValidFingerprint(rawFingerprint))
        {
            this.logger.debug("忽略没有合法指纹的 mDNS 服务：%s", String(service?.name ?? "?"));
            return null;
        }

        const rawAlias = txt[TXT_KEY_ALIAS];
        const rawVersion = txt[TXT_KEY_PROTOCOL_VERSION];
        const addresses = Array.isArray(service.addresses) ? service.addresses : [];

        return {
            fingerprint: normalizeFingerprint(rawFingerprint),
            instanceName: String(service.name ?? ""),
            alias: typeof rawAlias === "string" && rawAlias.length > 0 ? rawAlias : String(service.name ?? ""),
            host: pickAddress(addresses, String(service.host ?? "")),
            port: Number(service.port ?? 0),
            protocolVersion: typeof rawVersion === "string" ? rawVersion : "0",
            seenAt: Date.now(),
            paired: false
        };
    }
}

/**
 * 从一堆地址里挑一个能用的：优先私有 IPv4，其次全局 IPv6，再到 link-local，最后回落到 host。
 *
 * @param {unknown[]} addresses 地址列表
 * @param {string} fallbackHost 回落用的主机名
 * @returns {string} 选中的地址
 */
function pickAddress(addresses, fallbackHost)
{
    /** @type {string[]} */
    const list = [];
    for (const item of addresses)
    {
        if (typeof item === "string" && item.length > 0)
        {
            list.push(item);
        }
    }

    const ipv4 = list.find((address) => net.isIPv4(address) && !address.startsWith("127."));
    if (ipv4 !== undefined)
    {
        return ipv4;
    }
    const globalIpv6 = list.find((address) => net.isIPv6(address) && !address.toLowerCase().startsWith("fe80"));
    if (globalIpv6 !== undefined)
    {
        return globalIpv6;
    }
    if (list.length > 0)
    {
        return list[0];
    }
    return fallbackHost;
}

/**
 * @param {unknown} error 任意错误
 * @returns {string} 描述文本
 */
function describeError(error)
{
    if (error instanceof Error)
    {
        return error.message;
    }
    return String(error);
}
