// @ts-check
/**
 * 公钥短哈希（带时间因子）。
 *
 * 配对时，一方把自己公钥在"当前 60 秒时间片"下的短哈希报给另一方，另一方用这串短哈希
 * 与"对方公钥"比对，从而在不暴露完整公钥的前提下确认双方看到的是同一把公钥。
 *
 * 时间窗规则（见 doc/identity.md）：
 *   - 时间片长度为 60 秒，步号 step = floor(unixMs / 60000)；
 *   - 短哈希 = SHA-256(公钥字节 || ":" || step) 的前 8 位十六进制；
 *   - 校验时允许与"当前时间片"的短哈希一致；
 *   - 也允许与"上一个时间片"的短哈希一致，但要求距上一个时间片开始不超过 105 秒。
 *     换算：当前时间片已过去 r 秒时，距上一个时间片开始为 60 + r 秒，
 *     因此 r <= 45 秒时上一个时间片的短哈希仍然有效，之后即失效。
 */

import crypto from "node:crypto";
import { normalizePublicKeyBytes } from "./keys.js";

/** 时间片长度（秒）。 */
export const SHORT_HASH_TIME_STEP_SECONDS = 60;

/** 上一个时间片短哈希最长的有效期（自该时间片开始算起，秒）。 */
export const SHORT_HASH_LOOKBACK_MAX_SECONDS = 105;

/** 短哈希的长度（十六进制字符数，等价 32 bit）。 */
export const SHORT_HASH_HEX_LENGTH = 8;

/**
 * 校验结果。
 *
 * @typedef {"match" | "lookback" | "mismatch" | "expired"} ShortHashMatchKind
 */

/**
 * 校验结果详情。
 *
 * @typedef {Object} ShortHashCheck
 * @property {boolean} ok 是否通过
 * @property {ShortHashMatchKind} kind 通过方式或失败原因
 * @property {number} step 参与比对的时间片步号
 */

/**
 * 计算某个时刻所在的时间片步号。
 *
 * @param {number} timestampMs 时间戳（毫秒）
 * @returns {number} 时间片步号
 */
export function timeStepAt(timestampMs)
{
    return Math.floor(timestampMs / 1000 / SHORT_HASH_TIME_STEP_SECONDS);
}

/**
 * 时间片开始时刻。
 *
 * @param {number} step 时间片步号
 * @returns {number} 该时间片开始的时间戳（毫秒）
 */
export function stepStartMs(step)
{
    return step * SHORT_HASH_TIME_STEP_SECONDS * 1000;
}

/**
 * 计算公钥在指定时间片上的短哈希。
 *
 * 输入会先经 `normalizePublicKeyBytes()` 统一成 SPKI DER 字节，
 * 所以双方只要报的是同一把公钥，无论手头拿的是 PEM 还是 DER，算出来都一样。
 *
 * @param {Buffer | Uint8Array | string} publicKey 公钥（SPKI DER 字节，或 PEM 文本）
 * @param {number} step 时间片步号
 * @returns {string} 8 位大写十六进制短哈希
 */
export function computeShortHash(publicKey, step)
{
    const material = normalizePublicKeyBytes(publicKey);
    const digest = crypto
        .createHash("sha256")
        .update(material)
        .update(`:${step}`, "utf8")
        .digest("hex")
        .toUpperCase();

    return digest.slice(0, SHORT_HASH_HEX_LENGTH);
}

/**
 * 计算"此刻"的短哈希，供本机显示给对方。
 *
 * @param {Buffer | Uint8Array | string} publicKey 公钥
 * @param {number} [nowMs] 当前时间，默认 Date.now()
 * @returns {string} 8 位大写十六进制短哈希
 */
export function currentShortHash(publicKey, nowMs = Date.now())
{
    return computeShortHash(publicKey, timeStepAt(nowMs));
}

/**
 * 校验对方报来的短哈希。
 *
 * @param {Buffer | Uint8Array | string} publicKey 对方公钥
 * @param {string} candidate 对方报来的短哈希（大小写、空白不敏感）
 * @param {number} [nowMs] 当前时间，默认 Date.now()
 * @returns {ShortHashCheck} 校验结果
 */
export function verifyShortHash(publicKey, candidate, nowMs = Date.now())
{
    const input = candidate.trim().toUpperCase();
    const currentStep = timeStepAt(nowMs);

    if (input === computeShortHash(publicKey, currentStep))
    {
        return { ok: true, kind: "match", step: currentStep };
    }

    const previousStep = currentStep - 1;
    const matchesPrevious = input === computeShortHash(publicKey, previousStep);
    const elapsedMs = nowMs - stepStartMs(previousStep);

    if (matchesPrevious && elapsedMs <= SHORT_HASH_LOOKBACK_MAX_SECONDS * 1000)
    {
        return { ok: true, kind: "lookback", step: previousStep };
    }

    return { ok: false, kind: matchesPrevious ? "expired" : "mismatch", step: currentStep };
}

/**
 * 判断一个字符串是否可能是合法的短哈希（8 位十六进制）。
 *
 * @param {string} candidate 待判断的文本
 * @returns {boolean} 形如 8 位十六进制时返回 true
 */
export function isShortHashShaped(candidate)
{
    return /^[0-9a-fA-F]{8}$/.test(candidate.trim());
}
