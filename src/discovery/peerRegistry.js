// @ts-check
/**
 * 已知设备注册表。
 *
 * 两张表：
 *   - paired：已经完成配对的设备，持久化到 peers.json；
 *   - seen：本次运行期间通过 mDNS 看到的设备，仅存内存。
 */

import { ErrorCode, WgError } from "../core/errors.js";
import { readJson, writeJson } from "../storage/jsonStore.js";
import { isValidFingerprint, normalizeFingerprint } from "../identity/fingerprint.js";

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
     * 从 peers.json 载入已配对设备（重复调用会覆盖内存里的表）。
     *
     * @returns {Promise<void>} 载入完成
     */
    async load()
    {
        const raw = await readJson(this.paths.peersFile, /** @type {unknown} */ (null));
        this.paired.clear();

        if (raw === null || typeof raw !== "object")
        {
            return;
        }

        const record = /** @type {Record<string, unknown>} */ (raw);
        const list = Array.isArray(record.peers) ? record.peers : [];

        for (const item of list)
        {
            const device = validatePairedDevice(item);
            if (device === null)
            {
                this.logger.warn("peers.json 里有一条记录不合法，已跳过");
                continue;
            }
            this.paired.set(device.fingerprint, device);
        }
    }

    /**
     * 列出已配对设备。
     *
     * @returns {Promise<PairedDevice[]>} 已配对设备
     */
    async listPaired()
    {
        return [...this.paired.values()];
    }

    /**
     * 查询某设备是否已配对。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @returns {PairedDevice | null} 已配对设备或 null
     */
    findPaired(fingerprint)
    {
        return this.paired.get(fingerprint) ?? null;
    }

    /**
     * 新增一条配对记录并落盘。
     *
     * @param {PairedDevice} device 配对信息
     * @returns {Promise<void>} 写入完成
     */
    async addPaired(device)
    {
        this.paired.set(device.fingerprint, device);
        await this.persist();
    }

    /**
     * 删除一条配对记录并落盘。
     *
     * @param {Fingerprint} fingerprint 设备指纹
     * @returns {Promise<void>} 删除完成
     */
    async removePaired(fingerprint)
    {
        if (!this.paired.has(fingerprint))
        {
            throw new WgError(ErrorCode.PEER_NOT_PAIRED, `没有与 ${fingerprint} 的配对记录`);
        }
        this.paired.delete(fingerprint);
        await this.persist();
    }

    /**
     * 记录一次 mDNS 发现（内存）。
     *
     * @param {DeviceDescriptor} device 发现到的设备
     * @returns {void}
     */
    markSeen(device)
    {
        this.seen.set(device.fingerprint, device);
    }

    /**
     * 某台设备从 mDNS 上消失。
     *
     * @param {string} instanceName 实例名
     * @returns {void}
     */
    markGone(instanceName)
    {
        for (const [fingerprint, device] of this.seen)
        {
            if (device.instanceName === instanceName)
            {
                this.seen.delete(fingerprint);
            }
        }
    }

    /**
     * 列出本次运行期间看到过的设备（内存快照）。
     *
     * @returns {DeviceDescriptor[]} 设备列表
     */
    listSeen()
    {
        return [...this.seen.values()];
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
        const device = this.paired.get(fingerprint);
        if (device === undefined)
        {
            return;
        }
        device.lastSeenAt = new Date(info.timestampMs ?? Date.now()).toISOString();
        device.lastHost = info.host;
        device.lastPort = info.port;
        await this.persist();
    }

    /**
     * 列出当前可达（最近一次 mDNS 发现或握手在有效期内）的已配对设备。
     *
     * @returns {Promise<Array<PairedDevice & { host: string, port: number }>>} 可达设备
     */
    async listReachable()
    {
        const now = Date.now();
        /** @type {Array<PairedDevice & { host: string, port: number }>} */
        const result = [];

        for (const device of this.paired.values())
        {
            const seen = this.seen.get(device.fingerprint) ?? null;
            const seenFresh = seen !== null && now - seen.seenAt <= REACHABLE_TTL_MS;

            const lastSeenMs = device.lastSeenAt === undefined ? 0 : Date.parse(device.lastSeenAt);
            const lastFresh = Number.isFinite(lastSeenMs) && now - lastSeenMs <= REACHABLE_TTL_MS;

            if (!seenFresh && !lastFresh)
            {
                continue;
            }

            const host = seenFresh ? seen.host : device.lastHost;
            const port = seenFresh ? seen.port : device.lastPort;

            if (host === undefined || host.length === 0 || port === undefined || port <= 0)
            {
                continue;
            }
            result.push({ ...device, host, port });
        }

        return result;
    }

    /**
     * 把当前配对表写回 peers.json。
     *
     * @returns {Promise<void>} 写入完成
     */
    async persist()
    {
        await writeJson(this.paths.peersFile, { peers: [...this.paired.values()] });
    }
}

/**
 * 校验 peers.json 里的一条记录。
 *
 * @param {unknown} raw 原始值
 * @returns {PairedDevice | null} 合法记录；不合法返回 null
 */
function validatePairedDevice(raw)
{
    if (raw === null || typeof raw !== "object")
    {
        return null;
    }
    const record = /** @type {Record<string, unknown>} */ (raw);
    if (typeof record.fingerprint !== "string" || !isValidFingerprint(record.fingerprint))
    {
        return null;
    }
    if (typeof record.publicKey !== "string" || typeof record.alias !== "string" || typeof record.pairedAt !== "string")
    {
        return null;
    }

    /** @type {PairedDevice} */
    const device =
    {
        fingerprint: normalizeFingerprint(record.fingerprint),
        publicKey: record.publicKey,
        alias: record.alias,
        pairedAt: record.pairedAt
    };

    if (typeof record.lastSeenAt === "string")
    {
        device.lastSeenAt = record.lastSeenAt;
    }
    if (typeof record.lastHost === "string")
    {
        device.lastHost = record.lastHost;
    }
    if (typeof record.lastPort === "number")
    {
        device.lastPort = record.lastPort;
    }
    return device;
}
