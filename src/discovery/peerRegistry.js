// @ts-check
/**
 * 已知设备注册表。
 *
 * 两张表：
 *   - paired：已经完成配对的设备，持久化到 peers.json；
 *   - seen：本次运行期间通过 mDNS 看到的设备，仅存内存。
 *
 * 状态：骨架。除类型与签名外尚未实现。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").PairedDevice} PairedDevice
 * @typedef {import("../types.js").DeviceDescriptor} DeviceDescriptor
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/**
 * 可达判定阈值（毫秒）：超过这么久没有任何发现/握手刷新，就视为不可达。
 * 约等于 3 个 mDNS TTL，详见 doc/discovery.md。
 */
export const REACHABLE_TTL_MS = 90 * 1000;

/**
 * 设备注册表。
 */
export class PeerRegistry
{
    /**
     * @param {Pick<AppContext, "paths" | "logger">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["paths"]} */
        this.paths = deps.paths;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {Map<Fingerprint, PairedDevice>} */
        this.paired = new Map();
        /** @type {Map<Fingerprint, DeviceDescriptor>} */
        this.seen = new Map();
    }

    /**
     * 从 peers.json 载入已配对设备。
     *
     * @returns {Promise<void>} 载入完成
     */
    async load()
    {
        throw new NotImplementedError("registry.load");
    }

    /**
     * 列出已配对设备。
     *
     * @returns {Promise<PairedDevice[]>} 已配对设备
     */
    async listPaired()
    {
        throw new NotImplementedError("registry.listPaired");
    }

    /**
     * 查询某设备是否已配对。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @returns {PairedDevice | null} 已配对设备或 null
     */
    findPaired(fingerprint)
    {
        void fingerprint;
        throw new NotImplementedError("registry.findPaired");
    }

    /**
     * 新增一条配对记录并落盘。
     *
     * @param {PairedDevice} device 配对信息
     * @returns {Promise<void>} 写入完成
     */
    async addPaired(device)
    {
        void device;
        throw new NotImplementedError("registry.addPaired");
    }

    /**
     * 删除一条配对记录并落盘。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @returns {Promise<void>} 删除完成
     */
    async removePaired(fingerprint)
    {
        void fingerprint;
        throw new NotImplementedError("registry.removePaired");
    }

    /**
     * 记录一次 mDNS 发现（内存）。
     *
     * @param {DeviceDescriptor} device 发现到的设备
     * @returns {void}
     */
    markSeen(device)
    {
        void device;
        throw new NotImplementedError("registry.markSeen");
    }

    /**
     * 记录一次成功握手，并更新 lastSeenAt / lastHost / lastPort。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @param {{ host: string, port: number, timestampMs?: number }} info 连接信息
     * @returns {Promise<void>} 更新完成
     */
    async touch(fingerprint, info)
    {
        void fingerprint;
        void info;
        throw new NotImplementedError("registry.touch");
    }

    /**
     * 列出当前可达（最近一次 mDNS 发现或握手在有效期内）的已配对设备。
     *
     * @returns {Promise<Array<PairedDevice & { host: string, port: number }>>} 可达设备
     */
    async listReachable()
    {
        throw new NotImplementedError("registry.listReachable");
    }
}
