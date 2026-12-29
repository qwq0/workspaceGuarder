// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import {
    exportPublicKeyDer,
    generateKeyPair,
    importPublicKey,
    normalizePublicKeyBytes,
    signMessage,
    verifyMessage
} from "../src/identity/keys.js";

test("Ed25519：签名能验过，篡改消息就验不过", () =>
{
    const pair = generateKeyPair();
    const signature = signMessage(pair.privateKeyPem, "hello");

    assert.equal(signature.length, 64);
    assert.equal(verifyMessage(pair.publicKeyPem, "hello", signature), true);
    assert.equal(verifyMessage(pair.publicKeyPem, "hello!", signature), false);
    assert.equal(verifyMessage(generateKeyPair().publicKeyPem, "hello", signature), false);
    assert.equal(verifyMessage(pair.publicKeyPem, "hello", Buffer.from("nope")), false);
});

test("公钥归一化：PEM 与 DER 得到同一份字节", () =>
{
    const pair = generateKeyPair();
    const fromPem = normalizePublicKeyBytes(pair.publicKeyPem);
    const fromDer = normalizePublicKeyBytes(pair.publicKeyDer);

    assert.deepEqual(fromPem, fromDer);
    assert.deepEqual(exportPublicKeyDer(importPublicKey(pair.publicKeyPem)), pair.publicKeyDer);
});

test("生成的公钥是 SPKI PEM 格式", () =>
{
    const pair = generateKeyPair();

    assert.match(pair.publicKeyPem, /^-----BEGIN PUBLIC KEY-----/);
    assert.match(pair.privateKeyPem, /^-----BEGIN PRIVATE KEY-----/);
});
