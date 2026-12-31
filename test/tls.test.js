// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { computeFingerprint } from "../src/identity/fingerprint.js";
import { generateKeyPair } from "../src/identity/keys.js";
import { createClientTlsOptions, createDeviceCertificate, createServerTlsOptions, verifyPeerCertificate } from "../src/transport/tls.js";

/**
 * 造一份身份 + 证书。
 *
 * @returns {Promise<{ fingerprint: string, certificate: Awaited<ReturnType<typeof createDeviceCertificate>> }>} 身份与证书
 */
async function build()
{
    const pair = generateKeyPair();
    const fingerprint = computeFingerprint(pair.publicKeyDer);
    const certificate = await createDeviceCertificate(
        { fingerprint, privateKeyPem: pair.privateKeyPem, publicKeyPem: pair.publicKeyPem }
    );
    return { fingerprint, certificate };
}

test("设备证书：自签 Ed25519，证书公钥 = 身份公钥，CN 是指纹", async () =>
{
    const { fingerprint, certificate } = await build();
    const x509 = new crypto.X509Certificate(certificate.certPem);

    const certKey = Buffer.from(x509.publicKey.export({ type: "spki", format: "der" }));
    assert.equal(computeFingerprint(certKey), fingerprint);
    assert.ok(x509.subject.includes(fingerprint));
    // 证书里的公钥与身份公钥是同一把 Ed25519 密钥
    assert.equal(x509.publicKey.asymmetricKeyType, "ed25519");
    // 自签：能用自身公钥验过签名（Ed25519）。
    // 不用 X509Certificate.signatureAlgorithm：它 Node 24 才有，Node 20/22 上是 undefined。
    assert.equal(x509.verify(x509.publicKey), true);
    assert.ok(Date.parse(certificate.notAfter) > Date.now());
});

test("对端证书校验：指纹一致放行，不一致拒绝，垃圾输入返回 false", async () =>
{
    const { fingerprint, certificate } = await build();
    const other = await build();

    assert.equal(verifyPeerCertificate(certificate.certPem, fingerprint), true);
    assert.equal(verifyPeerCertificate(certificate.certPem, other.fingerprint), false);
    assert.equal(verifyPeerCertificate("not a certificate", fingerprint), false);
});

test("TLS 选项：服务端强制 requestCert，两端都只允许 TLS 1.3 及以上", async () =>
{
    const { certificate } = await build();
    const server = createServerTlsOptions({ certificate });
    const client = createClientTlsOptions({ certificate });

    assert.equal(server.requestCert, true);
    assert.equal(server.rejectUnauthorized, false);
    assert.equal(server.minVersion, "TLSv1.3");
    assert.equal(client.minVersion, "TLSv1.3");
    assert.equal(server.key, certificate.privateKeyPem);
    assert.equal(server.cert, certificate.certPem);
});
