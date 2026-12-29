// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import {
    SHORT_HASH_TIME_STEP_SECONDS,
    computeShortHash,
    currentShortHash,
    isShortHashShaped,
    stepStartMs,
    timeStepAt,
    verifyShortHash
} from "../src/identity/shortHash.js";
import { generateKeyPair } from "../src/identity/keys.js";

const pair = generateKeyPair();

test("短哈希：同一时间片内确定，且是 8 位十六进制", () =>
{
    const now = 1_700_000_000_000;
    const step = timeStepAt(now);

    assert.match(computeShortHash(pair.publicKeyDer, step), /^[0-9A-F]{8}$/);
    assert.equal(computeShortHash(pair.publicKeyDer, step), computeShortHash(pair.publicKeyPem, step));
    assert.equal(computeShortHash(pair.publicKeyDer, step), computeShortHash(pair.publicKeyDer, step));
    assert.notEqual(computeShortHash(pair.publicKeyDer, step), computeShortHash(pair.publicKeyDer, step + 1));
    assert.equal(isShortHashShaped("a1b2c3d4"), true);
    assert.equal(isShortHashShaped("xyz"), false);
});

test("时间片：60 秒一格，stepStartMs 对得上", () =>
{
    const step = timeStepAt(1_700_000_000_000);

    assert.equal(SHORT_HASH_TIME_STEP_SECONDS, 60);
    assert.equal(stepStartMs(step) % 60_000, 0);
    assert.equal(timeStepAt(stepStartMs(step)), step);
});

test("校验：当前片命中；上一片在 105 秒窗口内有效，超窗后过期", () =>
{
    // 1_700_000_000_000 落在步内的第 20 秒
    const now = 1_700_000_000_000;
    const hash = currentShortHash(pair.publicKeyDer, now);

    const match = verifyShortHash(pair.publicKeyDer, hash, now);
    assert.equal(match.ok, true);
    assert.equal(match.kind, "match");

    // 步内 45 秒处（当前片）
    assert.equal(verifyShortHash(pair.publicKeyDer, hash, now + 25_000).kind, "match");
    // 跨到下一片第 0 秒 → 上一片开始时间距今 60 秒 ≤ 105 → lookback
    assert.equal(verifyShortHash(pair.publicKeyDer, hash, now + 40_000).kind, "lookback");
    // 下一片第 50 秒 → 距今 110 秒 > 105 → expired
    assert.equal(verifyShortHash(pair.publicKeyDer, hash, now + 90_000).kind, "expired");
    // 数值不对 → mismatch
    assert.equal(verifyShortHash(pair.publicKeyDer, "FFFFFFFF", now).kind, "mismatch");
    // 大小写不敏感
    assert.equal(verifyShortHash(pair.publicKeyDer, hash.toLowerCase(), now).ok, true);
});

test("校验：别人的公钥算不出这个短哈希", () =>
{
    const now = 1_700_000_000_000;
    const other = generateKeyPair();

    const hash = currentShortHash(pair.publicKeyDer, now);
    assert.equal(verifyShortHash(other.publicKeyDer, hash, now).ok, false);
});
