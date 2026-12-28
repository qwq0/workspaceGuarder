// @ts-check
/**
 * 设备级配置：默认值、归一化、读写。
 *
 * config.json 只保存设备级设置；身份、配对、托管列表各自有独立的文件。
 */

import os from "node:os";
import { readJson, writeJson } from "../storage/jsonStore.js";
import { ErrorCode, WgError } from "./errors.js";

/**
 * @typedef {import("../types.js").AppConfig} AppConfig
 * @typedef {import("../types.js").AppPaths} AppPaths
 */

/** 默认的 mDNS 服务类型，长度不超过 15 个字符（mDNS 规范限制）。 */
export const DEFAULT_MDNS_SERVICE_TYPE = "_wsguarder._tcp";

/** 默认监听端口。选定在动态端口段之前，便于配置。 */
export const DEFAULT_LISTEN_PORT = 47811;

/** 当前协议版本。握手时双方版本不一致则拒绝通信。 */
export const PROTOCOL_VERSION = "1";

/** 只读通道默认存活秒数。 */
export const DEFAULT_CHANNEL_TTL_SECONDS = 120;

/**
 * 全量默认配置。
 *
 * @type {AppConfig}
 */
export const DEFAULT_CONFIG = Object.freeze(
    {
        deviceAlias: "",
        listenPort: DEFAULT_LISTEN_PORT,
        serviceEnabled: true,
        listenIpv4: true,
        listenIpv6: true,
        allowExternal: false,
        mdnsEnabled: true,
        mdnsServiceType: DEFAULT_MDNS_SERVICE_TYPE,
        protocolVersion: PROTOCOL_VERSION,
        channelTtlSeconds: DEFAULT_CHANNEL_TTL_SECONDS,
        logLevel: "info"
    }
);

/**
 * 把不完整的配置补全并校验，得到可用的 AppConfig。
 *
 * @param {Partial<AppConfig>} [input] 用户提供的部分配置
 * @returns {AppConfig} 归一化后的配置
 * @throws {WgError} 字段类型或取值非法时抛出 CONFIG_INVALID
 */
export function normalizeConfig(input = {})
{
    const merged = { ...DEFAULT_CONFIG, ...input };

    merged.deviceAlias = merged.deviceAlias.trim().length > 0 ? merged.deviceAlias.trim() : os.hostname();
    merged.listenPort = normalizePort(merged.listenPort);
    merged.channelTtlSeconds = normalizeTtl(merged.channelTtlSeconds);
    merged.serviceEnabled = Boolean(merged.serviceEnabled);
    merged.listenIpv4 = Boolean(merged.listenIpv4);
    merged.listenIpv6 = Boolean(merged.listenIpv6);
    merged.allowExternal = Boolean(merged.allowExternal);
    merged.mdnsEnabled = Boolean(merged.mdnsEnabled);
    merged.mdnsServiceType = normalizeServiceType(merged.mdnsServiceType);
    merged.protocolVersion = String(merged.protocolVersion);
    merged.logLevel = normalizeLogLevel(merged.logLevel);

    if (!merged.listenIpv4 && !merged.listenIpv6)
    {
        throw new WgError(ErrorCode.CONFIG_INVALID, "listenIpv4 与 listenIpv6 至少要启用一个");
    }

    return merged;
}

/**
 * 读取 config.json；文件不存在时返回默认配置（不落盘）。
 *
 * @param {AppPaths} paths 数据目录路径
 * @returns {Promise<AppConfig>} 归一化后的配置
 */
export async function loadConfig(paths)
{
    const raw = await readJson(paths.configFile, /** @type {Partial<AppConfig> | null} */ (null));
    if (raw === null)
    {
        return normalizeConfig();
    }
    return normalizeConfig(raw);
}

/**
 * 写入 config.json。
 *
 * @param {AppPaths} paths 数据目录路径
 * @param {Partial<AppConfig>} config 配置内容
 * @returns {Promise<AppConfig>} 归一化后的配置（即实际写入的内容）
 */
export async function saveConfig(paths, config)
{
    const normalized = normalizeConfig(config);
    await writeJson(paths.configFile, normalized);
    return normalized;
}

/**
 * @param {number} value 端口号
 * @returns {number} 合法端口
 * @throws {WgError} 端口不在 1..65535 时抛出 CONFIG_INVALID
 */
function normalizePort(value)
{
    if (!Number.isInteger(value) || value < 1 || value > 65535)
    {
        throw new WgError(ErrorCode.CONFIG_INVALID, `监听端口不合法：${value}`);
    }
    return value;
}

/**
 * @param {number} value 秒数
 * @returns {number} 合法秒数
 * @throws {WgError} 秒数不在 1..3600 时抛出 CONFIG_INVALID
 */
function normalizeTtl(value)
{
    if (!Number.isInteger(value) || value < 1 || value > 3600)
    {
        throw new WgError(ErrorCode.CONFIG_INVALID, `通道存活秒数不合法：${value}`);
    }
    return value;
}

/**
 * @param {string} value 服务类型
 * @returns {string} 合法服务类型
 * @throws {WgError} 服务类型不符合 `_name._tcp` 形式时抛出 CONFIG_INVALID
 */
function normalizeServiceType(value)
{
    const pattern = /^_[a-z0-9-]{1,15}\._(?:tcp|udp)$/;
    if (!pattern.test(value))
    {
        throw new WgError(ErrorCode.CONFIG_INVALID, `mDNS 服务类型不合法：${value}`);
    }
    return value;
}

/**
 * @param {string} value 日志级别
 * @returns {import("./logger.js").LogLevel} 合法日志级别
 * @throws {WgError} 级别不在已知集合内时抛出 CONFIG_INVALID
 */
function normalizeLogLevel(value)
{
    /** @type {import("./logger.js").LogLevel[]} */
    const levels = ["debug", "info", "warn", "error", "silent"];
    if (!levels.includes(/** @type {import("./logger.js").LogLevel} */ (value)))
    {
        throw new WgError(ErrorCode.CONFIG_INVALID, `日志级别不合法：${value}`);
    }
    return /** @type {import("./logger.js").LogLevel} */ (value);
}
