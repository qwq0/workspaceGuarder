// @ts-check
/**
 * TLS：设备证书与 TLS 上下文。
 *
 * 原则：**证书就是身份**。不另生成第二套密钥 ——
 * 证书的公钥、签发用的私钥，都直接使用设备身份的那一对 Ed25519 密钥。
 *
 *   - 证书：自签 X.509，签名算法 Ed25519；
 *   - 主体：CN = 设备指纹（WG-XXXXX-XXXXX-XXXXX-XXXXX）；
 *   - 扩展：basicConstraints(cA=false, critical) / keyUsage(digitalSignature, critical) /
 *           extKeyUsage(serverAuth, clientAuth)；
 *   - 有效期：365 天，按需重新签发（不落盘）；
 *   - 校验：不看 CA、不用系统信任库。把对端证书的公钥导出成 DER 算指纹，
 *           与 peers.json 里该设备的指纹比对（verifyPeerCertificate）。
 *
 * 双向认证（mTLS）是强制的：服务端 requestCert: true + rejectUnauthorized: false，
 * 然后自己用 verifyPeerCertificate 判定（自签证书天然过不了 OpenSSL 的链校验）；
 * 客户端同样校验服务端证书。两边都不通过就断开。
 *
 * 实现说明：selfsigned 5.x 只支持 RSA / EC 密钥，没法用 Ed25519 签证书，所以用它的
 * 底层库 @peculiar/x509 来签。
 */

import crypto from "node:crypto";
import * as x509 from "@peculiar/x509";
import { ErrorCode, WgError } from "../core/errors.js";
import { computeFingerprint } from "../identity/fingerprint.js";

/**
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/**
 * 一张设备证书。
 *
 * @typedef {Object} DeviceCertificate
 * @property {string} certPem 证书 PEM
 * @property {string} privateKeyPem TLS 私钥 PEM（= 设备身份私钥，原样复用）
 * @property {string} publicKeyPem 证书公钥 PEM（= 设备身份公钥）
 * @property {Fingerprint} fingerprint 证书公钥算出来的设备指纹
 * @property {string} notBefore 生效时间，ISO 8601
 * @property {string} notAfter 失效时间，ISO 8601
 */

/**
 * 从 TLS socket 上读到的对端证书信息。
 *
 * @typedef {Object} PeerCertificateInfo
 * @property {Fingerprint} fingerprint 证书公钥派生的设备指纹
 * @property {string} publicKeyPem 证书公钥（SPKI PEM）
 */

/**
 * 用设备身份密钥签一张自签证书。
 *
 * @param {Object} options 参数
 * @param {Fingerprint} options.fingerprint 设备指纹（写进 CN）
 * @param {string} options.privateKeyPem 设备身份私钥（PKCS#8 PEM）
 * @param {string} options.publicKeyPem 设备身份公钥（SPKI PEM）
 * @param {number} [options.validDays] 有效期天数，默认 365
 * @returns {Promise<DeviceCertificate>} 证书
 */
export async function createDeviceCertificate(options)
{
    const validDays = options.validDays ?? 365;
    const subtle = crypto.webcrypto.subtle;

    const privateKey = await subtle.importKey(
        "pkcs8",
        pemToDer(options.privateKeyPem),
        { name: "Ed25519" },
        false,
        ["sign"]
    );
    const publicKey = await subtle.importKey(
        "spki",
        pemToDer(options.publicKeyPem),
        { name: "Ed25519" },
        true,
        ["verify"]
    );

    const notBefore = new Date(Date.now() - 60 * 1000);
    const notAfter = new Date(notBefore.getTime() + validDays * 24 * 3600 * 1000);

    const certificate = await x509.X509CertificateGenerator.createSelfSigned(
        {
            serialNumber: crypto.randomBytes(8).toString("hex"),
            name: `CN=${options.fingerprint}`,
            notBefore,
            notAfter,
            signingAlgorithm: { name: "Ed25519" },
            keys: { privateKey, publicKey },
            extensions:
            [
                new x509.BasicConstraintsExtension(false, undefined, true),
                new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
                new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth, x509.ExtendedKeyUsage.clientAuth])
            ]
        }
    );

    return {
        certPem: x509.PemConverter.encode(certificate.rawData, "CERTIFICATE"),
        privateKeyPem: options.privateKeyPem,
        publicKeyPem: options.publicKeyPem,
        fingerprint: options.fingerprint,
        notBefore: notBefore.toISOString(),
        notAfter: notAfter.toISOString()
    };
}

/**
 * 校验对端证书：把证书公钥导成 DER 算指纹，与期望的指纹比对。
 *
 * @param {Buffer | string} peerCertificateDer 对端证书（DER 字节或 PEM）
 * @param {Fingerprint} expectedFingerprint 期望的设备指纹
 * @returns {boolean} 一致时返回 true
 */
export function verifyPeerCertificate(peerCertificateDer, expectedFingerprint)
{
    try
    {
        const certificate = new crypto.X509Certificate(peerCertificateDer);
        const publicKeyDer = Buffer.from(certificate.publicKey.export({ type: "spki", format: "der" }));
        return computeFingerprint(publicKeyDer) === expectedFingerprint;
    }
    catch
    {
        return false;
    }
}

/**
 * 从 TLS socket 上读取对端证书里的信息。
 *
 * @param {import("node:tls").TLSSocket} socket TLS 连接
 * @returns {PeerCertificateInfo | null} 对端证书信息；没有证书或解析失败返回 null
 */
export function readPeerCertificate(socket)
{
    try
    {
        const peer = socket.getPeerCertificate();
        if (peer === null || peer === undefined || peer.raw === undefined || peer.raw.length === 0)
        {
            return null;
        }

        const certificate = new crypto.X509Certificate(Buffer.from(peer.raw));
        const publicKeyDer = Buffer.from(certificate.publicKey.export({ type: "spki", format: "der" }));
        const publicKeyPem = Buffer.from(certificate.publicKey.export({ type: "spki", format: "pem" })).toString("utf8");

        return {
            fingerprint: computeFingerprint(publicKeyDer),
            publicKeyPem
        };
    }
    catch
    {
        return null;
    }
}

/**
 * 服务端 TLS 选项：强制要求客户端证书，链校验交给 verifyPeerCertificate。
 *
 * @param {{ certificate: DeviceCertificate }} options 参数
 * @returns {import("node:tls").TlsOptions} 可直接传给 tls.createServer 的选项
 */
export function createServerTlsOptions(options)
{
    return {
        key: options.certificate.privateKeyPem,
        cert: options.certificate.certPem,
        requestCert: true,
        rejectUnauthorized: false,
        minVersion: "TLSv1.3"
    };
}

/**
 * 客户端 TLS 选项：出示自己的证书，服务端证书由调用方用 verifyPeerCertificate 校验。
 *
 * @param {{ certificate: DeviceCertificate }} options 参数
 * @returns {import("node:tls").ConnectionOptions} 可直接传给 tls.connect 的选项
 */
export function createClientTlsOptions(options)
{
    return {
        key: options.certificate.privateKeyPem,
        cert: options.certificate.certPem,
        rejectUnauthorized: false,
        minVersion: "TLSv1.3"
    };
}

/**
 * 把 PEM 里的 base64 主体解成 DER。
 *
 * @param {string} pem PEM 文本
 * @returns {Buffer} DER 字节
 */
function pemToDer(pem)
{
    const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    const der = Buffer.from(body, "base64");
    if (der.length === 0)
    {
        throw new WgError(ErrorCode.CONFIG_INVALID, "PEM 内容为空，无法生成证书");
    }
    return der;
}
