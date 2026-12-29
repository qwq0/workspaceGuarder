// @ts-check
/**
 * 统一错误类型与错误码。
 *
 * 约定：库内所有"预期内"的失败都以 WgError 抛出，并附带一个稳定的、可判定的
 * 错误码（见 ErrorCode）。CLI 与上层调用者只根据错误码做分支，不解析 message。
 */

/**
 * 错误码常量表。
 *
 * @enum {string}
 */
export const ErrorCode = Object.freeze(
    {
        NOT_IMPLEMENTED: "WG_NOT_IMPLEMENTED",
        CONFIG_INVALID: "WG_CONFIG_INVALID",
        IO_ERROR: "WG_IO_ERROR",
        USAGE: "WG_USAGE",
        UNEXPECTED: "WG_UNEXPECTED",

        IDENTITY_MISSING: "WG_IDENTITY_MISSING",
        IDENTITY_EXISTS: "WG_IDENTITY_EXISTS",
        FINGERPRINT_INVALID: "WG_FINGERPRINT_INVALID",

        SHORT_HASH_MISMATCH: "WG_SHORT_HASH_MISMATCH",
        SHORT_HASH_EXPIRED: "WG_SHORT_HASH_EXPIRED",

        PAIRING_DECLINED: "WG_PAIRING_DECLINED",
        PAIRING_TIMEOUT: "WG_PAIRING_TIMEOUT",
        PAIRING_VERIFY_FAILED: "WG_PAIRING_VERIFY_FAILED",
        PAIRING_ALREADY_PAIRED: "WG_PAIRING_ALREADY_PAIRED",

        PEER_NOT_PAIRED: "WG_PEER_NOT_PAIRED",
        PEER_UNREACHABLE: "WG_PEER_UNREACHABLE",
        PEER_REJECTED: "WG_PEER_REJECTED",
        PEER_IDENTITY_MISMATCH: "WG_PEER_IDENTITY_MISMATCH",
        TIMEOUT: "WG_TIMEOUT",

        WORKSPACE_EXISTS: "WG_WORKSPACE_EXISTS",
        WORKSPACE_NOT_FOUND: "WG_WORKSPACE_NOT_FOUND",
        WORKSPACE_NOT_A_REPOSITORY: "WG_WORKSPACE_NOT_A_REPOSITORY",

        REPO_NOT_HOSTED: "WG_REPO_NOT_HOSTED",
        NO_PEER_HAS_REPO: "WG_NO_PEER_HAS_REPO",
        AMBIGUOUS_PEER: "WG_AMBIGUOUS_PEER",

        CHANNEL_DENIED: "WG_CHANNEL_DENIED",
        CHANNEL_EXPIRED: "WG_CHANNEL_EXPIRED",

        SERVICE_BUSY: "WG_SERVICE_BUSY",
        SERVICE_UNAVAILABLE: "WG_SERVICE_UNAVAILABLE",
        SERVICE_RUNNING: "WG_SERVICE_RUNNING",
        SERVICE_DISABLED: "WG_SERVICE_DISABLED",
        PLATFORM_UNSUPPORTED: "WG_PLATFORM_UNSUPPORTED",

        GIT_FAILED: "WG_GIT_FAILED",
        PROTOCOL_ERROR: "WG_PROTOCOL_ERROR",
        UNSUPPORTED_VERSION: "WG_UNSUPPORTED_VERSION",
        ABORTED: "WG_ABORTED"
    }
);

/**
 * workspaceGuarder 的统一错误类型。
 */
export class WgError extends Error
{
    /**
     * @param {string} code ErrorCode 之一
     * @param {string} message 面向用户的中文说明
     * @param {{ cause?: unknown, extra?: Record<string, unknown> }} [details] 附加信息
     */
    constructor(code, message, details = {})
    {
        super(message, details.cause === undefined ? undefined : { cause: details.cause });
        this.name = "WgError";
        this.code = code;
        /** @type {Record<string, unknown>} */
        this.extra = details.extra ?? {};
    }
}

/**
 * 骨架阶段占位用：表示这个入口存在、但功能尚未实现。
 */
export class NotImplementedError extends WgError
{
    /**
     * @param {string} feature 功能标识，例如 "pairing.begin"
     * @param {{ cause?: unknown, extra?: Record<string, unknown> }} [details] 附加信息
     */
    constructor(feature, details = {})
    {
        super(ErrorCode.NOT_IMPLEMENTED, `功能尚未实现：${feature}`, details);
        this.name = "NotImplementedError";
        /** @type {string} */
        this.feature = feature;
    }
}

/**
 * 判断一个任意值是否为 WgError。
 *
 * @param {unknown} value 待判断的值
 * @returns {value is WgError} 是 WgError 时返回 true
 */
export function isWgError(value)
{
    return value instanceof WgError;
}
