// @ts-check
/**
 * 设备指纹。
 *
 * 指纹 = 公钥（SPKI DER）的 SHA-256 前 20 位十六进制，加上 `WG-` 前缀后按 5 位一组分 4 组。
 * 例：`WG-7A2B4-C9D1E-3F5A6-B8C0D`。
 *
 * 指纹只用于人眼识别（配对时选择对方），不参与任何密码学运算；
 * 真正验证身份仍然靠公钥本身。
 */

import crypto from "node:crypto";
import { ErrorCode, WgError } from "../core/errors.js";
import { normalizePublicKeyBytes } from "./keys.js";

/**
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/** 指纹前缀。 */
export const FINGERPRINT_PREFIX = "WG";

/** 指纹中十六进制字符的总长度（不含分隔符）。 */
export const FINGERPRINT_HEX_LENGTH = 20;

/** 每组字符数。 */
export const FINGERPRINT_GROUP_SIZE = 5;

/** 分组数量。 */
export const FINGERPRINT_GROUP_COUNT = 4;

/** 合法指纹的完整形式：WG-XXXXX-XXXXX-XXXXX-XXXXX。 */
const FINGERPRINT_PATTERN = /^WG(?:-[0-9A-F]{5}){4}$/;

/**
 * 由公钥计算指纹。
 *
 * 输入会先经 `normalizePublicKeyBytes()` 统一成 SPKI DER 字节，
 * 所以传 PEM 或传 DER 得到的是同一个指纹。
 *
 * @param {Buffer | Uint8Array | string} publicKey 公钥（SPKI DER 字节，或 PEM 文本）
 * @returns {Fingerprint} 格式化后的指纹
 */
export function computeFingerprint(publicKey)
{
    const material = normalizePublicKeyBytes(publicKey);
    const digest = crypto.createHash("sha256").update(material).digest("hex").toUpperCase();
    return formatFingerprint(digest.slice(0, FINGERPRINT_HEX_LENGTH));
}

/**
 * 把裸十六进制串格式化为带前缀与分组的指纹。
 *
 * @param {string} hex 十六进制串（至少 20 位；多余的字符会被忽略）
 * @returns {Fingerprint} 格式化后的指纹
 * @throws {WgError} 长度不足时抛出 FINGERPRINT_INVALID
 */
export function formatFingerprint(hex)
{
    const normalized = hex.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
    if (normalized.length < FINGERPRINT_HEX_LENGTH)
    {
        throw new WgError(ErrorCode.FINGERPRINT_INVALID, `指纹长度不足：${hex}`);
    }

    /** @type {string[]} */
    const groups = [];
    for (let index = 0; index < FINGERPRINT_GROUP_COUNT; index += 1)
    {
        const start = index * FINGERPRINT_GROUP_SIZE;
        groups.push(normalized.slice(start, start + FINGERPRINT_GROUP_SIZE));
    }
    return `${FINGERPRINT_PREFIX}-${groups.join("-")}`;
}

/**
 * 归一化用户输入的指纹：去掉大小写差异、空格与分隔符，并补回标准写法。
 *
 * @param {string} text 用户输入
 * @returns {Fingerprint} 标准写法指纹
 * @throws {WgError} 输入不是合法指纹时抛出 FINGERPRINT_INVALID
 */
export function normalizeFingerprint(text)
{
    const compact = text.trim().toUpperCase().replace(/\s+/g, "");
    const withoutPrefix = compact.startsWith(`${FINGERPRINT_PREFIX}-`)
        ? compact.slice(FINGERPRINT_PREFIX.length + 1)
        : compact;
    const hex = withoutPrefix.replace(/-/g, "");

    if (!/^[0-9A-F]{20}$/.test(hex))
    {
        throw new WgError(ErrorCode.FINGERPRINT_INVALID, `指纹格式不合法：${text}`);
    }
    return formatFingerprint(hex);
}

/**
 * 判断输入是否是合法指纹（接受标准写法与用户随手输入的变体）。
 *
 * @param {string} text 待判断的文本
 * @returns {boolean} 合法时返回 true
 */
export function isValidFingerprint(text)
{
    try
    {
        normalizeFingerprint(text);
        return true;
    }
    catch
    {
        return false;
    }
}

/**
 * 判断一个已经是标准写法的字符串是否合法。
 *
 * @param {string} text 待判断的文本
 * @returns {boolean} 标准写法时返回 true
 */
export function isCanonicalFingerprint(text)
{
    return FINGERPRINT_PATTERN.test(text);
}
