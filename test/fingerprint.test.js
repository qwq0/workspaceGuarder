// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import {
    computeFingerprint,
    formatFingerprint,
    isCanonicalFingerprint,
    isValidFingerprint,
    normalizeFingerprint
} from "../src/identity/fingerprint.js";
import { generateKeyPair } from "../src/identity/keys.js";

test("指纹：PEM 与 DER 得到同一个值，格式为 WG-XXXXX-XXXXX-XXXXX-XXXXX", () =>
{
    const pair = generateKeyPair();
    const fromDer = computeFingerprint(pair.publicKeyDer);
    const fromPem = computeFingerprint(pair.publicKeyPem);

    assert.equal(fromDer, fromPem);
    assert.match(fromDer, /^WG(?:-[0-9A-F]{5}){4}$/);
    assert.equal(isCanonicalFingerprint(fromDer), true);
});

test("指纹：不同的密钥得到不同的指纹", () =>
{
    const first = computeFingerprint(generateKeyPair().publicKeyDer);
    const second = computeFingerprint(generateKeyPair().publicKeyDer);

    assert.notEqual(first, second);
});

test("指纹：归一化接受大小写、空格、缺前缀的输入", () =>
{
    const expected = "WG-7A2B4-C9D1E-3F5A6-B8C0D";

    assert.equal(normalizeFingerprint("7a2b4 c9d1e 3f5a6 b8c0d"), expected);
    assert.equal(normalizeFingerprint("wg-7A2B4-C9D1E-3F5A6-B8C0D"), expected);
    assert.equal(normalizeFingerprint("  WG-7A2B4-C9D1E-3F5A6-B8C0D  "), expected);
    assert.equal(isValidFingerprint(expected), true);
    assert.equal(isValidFingerprint("WG-123"), false);
    assert.throws(() => normalizeFingerprint("not-a-fingerprint"));
});

test("指纹：formatFingerprint 拒绝过短的输入", () =>
{
    assert.throws(() => formatFingerprint("ABCD"), /指纹长度不足/);
});
