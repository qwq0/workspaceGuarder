// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { MessageType, assertMessage, createErrorMessage, createMessage } from "../src/protocol/messages.js";
import { decodeMessage, encodeMessage, readMessages } from "../src/protocol/framing.js";

test("消息：encode → decode 往返一致", () =>
{
    const message = createMessage(MessageType.HELLO, { alias: "A", challenge: "00ff" }, { from: "WG-AAAAA-AAAAA-AAAAA-AAAAA", id: "m1", sentAt: 1 });
    const line = encodeMessage(message);

    assert.ok(line.endsWith("\n"));
    assert.deepEqual(decodeMessage(line.trim()), message);
});

test("消息：assertMessage 拒绝非对象 / 缺字段 / 未知 type", () =>
{
    assert.throws(() => assertMessage(null));
    assert.throws(() => assertMessage({ type: MessageType.HELLO }));
    assert.throws(
        () => assertMessage({ type: "no.such.type", id: "x", from: "", payload: {}, sentAt: 1 }),
        (error) => /** @type {any} */ (error).code === "WG_PROTOCOL_ERROR"
    );
});

test("消息：error 消息能被 decode 成结构完整的一条", () =>
{
    const message = createErrorMessage("WG_SERVICE_BUSY", "忙", { from: "WG-AAAAA-AAAAA-AAAAA-AAAAA" });
    const decoded = decodeMessage(encodeMessage(message).trim());

    assert.equal(decoded.type, MessageType.ERROR);
    assert.equal(decoded.payload.code, "WG_SERVICE_BUSY");
});

test("分帧：跨 chunk 的半行会被拼起来，最后一行没有换行也能读出来", async () =>
{
    const first = encodeMessage(createMessage(MessageType.REPO_QUERY, { repoName: "demo" }, { from: "WG-AAAAA-AAAAA-AAAAA-AAAAA", id: "1", sentAt: 1 }));
    const second = encodeMessage(createMessage(MessageType.REPO_QUERY, { repoName: "demo2" }, { from: "WG-AAAAA-AAAAA-AAAAA-AAAAA", id: "2", sentAt: 2 }));
    const text = first + second.trim();

    const stream = Readable.from([text.slice(0, 7), text.slice(7, 40), text.slice(40)]);
    /** @type {string[]} */
    const got = [];
    for await (const message of readMessages(stream))
    {
        got.push(message.id);
    }

    assert.deepEqual(got, ["1", "2"]);
});

test("分帧：非法 JSON 抛 WG_PROTOCOL_ERROR", () =>
{
    assert.throws(() => decodeMessage("{not json"), (error) => /** @type {any} */ (error).code === "WG_PROTOCOL_ERROR");
});
