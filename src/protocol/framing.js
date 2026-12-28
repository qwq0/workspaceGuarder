// @ts-check
/**
 * 消息分帧：JSON Lines（一行一个 JSON 对象，UTF-8）。
 *
 * 约定：
 *   - 每条消息以 `\n` 结尾；
 *   - 单条消息不超过 MAX_MESSAGE_BYTES；
 *   - 读到非法 JSON 或非法消息结构立即抛 PROTOCOL_ERROR，调用方应断开连接。
 */

import { ErrorCode, WgError } from "../core/errors.js";
import { MAX_MESSAGE_BYTES, assertMessage } from "./messages.js";

/**
 * @typedef {import("./messages.js").WgMessage} WgMessage
 */

/**
 * 把一条消息编码成可写入的字符串。
 *
 * @param {WgMessage} message 消息
 * @returns {string} 以换行结尾的 JSON 文本
 * @throws {WgError} 编码后超长时抛出 PROTOCOL_ERROR
 */
export function encodeMessage(message)
{
    const text = `${JSON.stringify(message)}\n`;
    if (Buffer.byteLength(text, "utf8") > MAX_MESSAGE_BYTES)
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "消息超出大小上限");
    }
    return text;
}

/**
 * 把一行文本解码成消息。
 *
 * @param {string} line 不含换行的一行文本
 * @returns {WgMessage} 消息
 * @throws {WgError} 不是合法 JSON 或结构不对时抛出 PROTOCOL_ERROR
 */
export function decodeMessage(line)
{
    let parsed;
    try
    {
        parsed = JSON.parse(line);
    }
    catch (error)
    {
        throw new WgError(ErrorCode.PROTOCOL_ERROR, "消息不是合法 JSON", { cause: error });
    }
    return assertMessage(parsed);
}

/**
 * 从可读流中逐条读出消息。
 *
 * 用法：
 *
 *     for await (const message of readMessages(socket))
 *     {
 *         …
 *     }
 *
 * @param {AsyncIterable<Buffer | string>} readable 可读流（如 net.Socket、tls.TLSSocket）
 * @returns {AsyncGenerator<WgMessage, void, void>} 消息异步迭代器
 */
export async function* readMessages(readable)
{
    let buffer = "";

    for await (const chunk of readable)
    {
        buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");

        if (Buffer.byteLength(buffer, "utf8") > MAX_MESSAGE_BYTES)
        {
            throw new WgError(ErrorCode.PROTOCOL_ERROR, "接收缓冲区超出上限，消息可能未按行分帧");
        }

        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex >= 0)
        {
            const line = buffer.slice(0, newlineIndex).trim();
            buffer = buffer.slice(newlineIndex + 1);

            if (line.length > 0)
            {
                yield decodeMessage(line);
            }
            newlineIndex = buffer.indexOf("\n");
        }
    }

    const tail = buffer.trim();
    if (tail.length > 0)
    {
        yield decodeMessage(tail);
    }
}
