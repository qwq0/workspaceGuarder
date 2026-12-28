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
 *   - 有效期：365 天，按需重新签发（证书只在本机使用，不落盘也无所谓，落盘到 run/ 方便排查）；
 *   - 校验：不看 CA、不用系统信任库。把对端证书的公钥导出成 DER 算指纹，
 *           与 peers.json 里该设备的指纹比对（verifyPeerCertificate）。
 *
 * 双向认证（mTLS）是强制的：服务端 requestCert: true + rejectUnauthorized: false，
 * 然后自己用 verifyPeerCertificate 判定（自签证书天然过不了 OpenSSL 的链校验）；
 * 客户端同样校验服务端证书。两边都不通过就断开。
 *
 * 实现说明：selfsigned 5.x 只支持 RSA / EC 密钥，没法用 Ed25519 签证书（会报
 * "Invalid key type"），所以改用它的底层库 @peculiar/x509 来签。
 * 已实测：Ed25519 自签证书 + TLS 1.3 双向握手可以正常完成，证书公钥与身份公钥一致。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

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
    void options;
    throw new NotImplementedError("tls.createDeviceCertificate");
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
    void peerCertificateDer;
    void expectedFingerprint;
    throw new NotImplementedError("tls.verifyPeerCertificate");
}

/**
 * 服务端 TLS 选项：强制要求客户端证书，但链校验交给 verifyPeerCertificate。
 *
 * @param {{ certificate: DeviceCertificate }} options 参数
 * @returns {import("node:tls").TlsOptions} 可直接传给 tls.createServer 的选项
 */
export function createServerTlsOptions(options)
{
    void options;
    throw new NotImplementedError("tls.createServerTlsOptions");
}

/**
 * 客户端 TLS 选项：出示自己的证书，服务端证书同样由调用方用 verifyPeerCertificate 校验。
 *
 * @param {{ certificate: DeviceCertificate }} options 参数
 * @returns {import("node:tls").ConnectionOptions} 可直接传给 tls.connect 的选项
 */
export function createClientTlsOptions(options)
{
    void options;
    throw new NotImplementedError("tls.createClientTlsOptions");
}
