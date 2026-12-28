// @ts-check
/**
 * 握手与同步协议的消息定义。
 *
 * 传输层之上传递的是 JSON 对象（一行一条，见 protocol/framing.js），
 * 所有消息都有统一信封：
 *
 *     {
 *         "type": "channel.open",          // 见 MessageType
 *         "id": "9f0c…",                   // 消息唯一 id（uuid）
 *         "from": "WG-…",                  // 发送方指纹
 *         "to": "WG-…",                    // 接收方指纹（可选）
 *         "payload": { … },                // 消息体
 *         "sentAt": 1720000000000          // 发送时间戳（毫秒）
 *     }
 *
 * 消息类型与流程的对应关系见 doc/protocol.md。
 */

import crypto from "node:crypto";
import { ErrorCode, WgError } from "../core/errors.js";

/**
 * 消息类型常量。
 *
 * @enum {string}
 */
export const MessageType = Object.freeze(
    {
        HELLO: "hello",
        HELLO_ACK: "hello.ack",

        PAIR_BEGIN: "pair.begin",
        PAIR_CHALLENGE: "pair.challenge",
        PAIR_PUBLIC_KEY: "pair.publicKey",
        PAIR_CONFIRM: "pair.confirm",
        PAIR_REJECT: "pair.reject",

        REPO_QUERY: "repo.query",
        REPO_QUERY_RESULT: "repo.queryResult",

        CHANNEL_OPEN: "channel.open",
        CHANNEL_GRANT: "channel.grant",
        CHANNEL_DENY: "channel.deny",
        CHANNEL_CLOSE: "channel.close",

        SYNC_PULL_REQUEST: "sync.pullRequest",
        SYNC_PULL_RESULT: "sync.pullResult",

        ERROR: "error"
    }
);

/**
 * 统一消息信封。
 *
 * @typedef {Object} WgMessage
 * @property {string} type 消息类型，见 MessageType
 * @property {string} id 消息唯一 id
 * @property {string} from 发送方指纹
 * @property {string} [to] 接收方指纹
 * @property {Record<string, unknown>} payload 消息体
 * @property {number} sentAt 发送时间戳（毫秒）
 */

/**
 * 单条消息的大小上限（字节）。超过就断开连接，防止内存被撑爆。
 */
export const MAX_MESSAGE_BYTES = 64 * 1024;

/**
 * 构造一条消息。
 *
 * @param {string} type 消息类型
 * @param {Record<string, unknown>} [payload] 消息体
 * @param {{ id?: string, from?: string, to?: string, sentAt?: number }} [meta] 信封字段
 * @returns {WgMessage} 消息对象
 */
export function createMessage(type, payload = {}, meta = {})
{
    /** @type {WgMessage} */
    const message =
    {
        type,
        id: meta.id ?? crypto.randomUUID(),
        from: meta.from ?? "",
        payload,
        sentAt: meta.sentAt ?? Date.now()
    };

    if (meta.to !== undefined)
    {
        message.to = meta.to;
    }
    return message;
}

/**
 * 校验一个反序列化出来的值是否像一条消息。
 *
 * @param {unknown} value 反序列化结果
 * @returns {WgMessage} 通过校验的消息
 * @throws {WgError} 结构不合法时抛出 PROTOCOL_ERROR
 */
export function assertMessage(value)
{
    if (value === null || typeof value !== "object")
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "消息不是对象");
    }

    const candidate = /** @type {Record<string, unknown>} */ (value);
    const hasValidType = typeof candidate.type === "string" && candidate.type.length > 0;
    const hasValidId = typeof candidate.id === "string" && candidate.id.length > 0;
    const hasValidFrom = typeof candidate.from === "string";
    const hasValidPayload = candidate.payload !== null && typeof candidate.payload === "object";
    const hasValidSentAt = typeof candidate.sentAt === "number";

    if (!hasValidType || !hasValidId || !hasValidFrom || !hasValidPayload || !hasValidSentAt)
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "消息信封字段缺失或类型不对");
    }

    const type = /** @type {string} */ (candidate.type);
    if (!Object.values(MessageType).includes(/** @type {any} */ (type)))
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, `未知的消息类型：${type}`);
    }

    return /** @type {WgMessage} */ (candidate);
}

/**
 * 构造一条错误消息。
 *
 * @param {string} code 错误码
 * @param {string} message 错误说明
 * @param {{ from?: string, to?: string }} [meta] 信封字段
 * @returns {WgMessage} 错误消息
 */
export function createErrorMessage(code, message, meta = {})
{
    return createMessage(MessageType.ERROR, { code, message }, meta);
}
