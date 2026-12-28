// @ts-check
/**
 * 密钥对生成、导入导出与签名校验。
 *
 * 算法：Ed25519（Node.js 内置 crypto 支持）。
 * 公钥以 SPKI 格式导出为 DER（用于计算指纹）和 PEM（用于交换与存储），
 * 私钥以 PKCS#8 PEM 存储，文件权限 0600。
 */

import crypto from "node:crypto";

/**
 * 新生成的密钥对。
 *
 * @typedef {Object} GeneratedKeyPair
 * @property {Buffer} publicKeyDer 公钥 SPKI DER 字节
 * @property {string} publicKeyPem 公钥 SPKI PEM 文本
 * @property {string} privateKeyPem 私钥 PKCS#8 PEM 文本
 */

/**
 * 生成一对 Ed25519 密钥。
 *
 * @returns {GeneratedKeyPair} 新密钥对
 */
export function generateKeyPair()
{
    const pair = crypto.generateKeyPairSync("ed25519");

    return {
        publicKeyDer: Buffer.from(pair.publicKey.export({ type: "spki", format: "der" })),
        publicKeyPem: Buffer.from(pair.publicKey.export({ type: "spki", format: "pem" })).toString("utf8"),
        privateKeyPem: Buffer.from(pair.privateKey.export({ type: "pkcs8", format: "pem" })).toString("utf8")
    };
}

/**
 * 把 PEM 公钥解析为 KeyObject。
 *
 * @param {string} publicKeyPem PEM 文本
 * @returns {crypto.KeyObject} 公钥对象
 */
export function importPublicKey(publicKeyPem)
{
    return crypto.createPublicKey(publicKeyPem);
}

/**
 * 把 PEM 私钥解析为 KeyObject。
 *
 * @param {string} privateKeyPem PEM 文本
 * @returns {crypto.KeyObject} 私钥对象
 */
export function importPrivateKey(privateKeyPem)
{
    return crypto.createPrivateKey(privateKeyPem);
}

/**
 * 导出公钥的 SPKI DER 字节。
 *
 * @param {crypto.KeyObject} key 公钥对象
 * @returns {Buffer} DER 字节
 */
export function exportPublicKeyDer(key)
{
    return Buffer.from(key.export({ type: "spki", format: "der" }));
}

/**
 * 把各种形式的公钥统一成规范字节（SPKI DER）。
 *
 * 指纹与短哈希都必须对**同一份规范字节**计算，否则同一把公钥用 PEM 传入和用 DER 传入
 * 会得到不同的值。本函数负责抹平这种差异：
 *
 *   - Buffer / Uint8Array：视为已经是 DER 字节，原样返回；
 *   - 字符串：如果像 PEM（含 `BEGIN PUBLIC KEY`），先解析成公钥再导出 DER；
 *     否则按 UTF-8 字节处理（测试或自定义编码时用）。
 *
 * @param {Buffer | Uint8Array | string} publicKey 公钥的任意形式
 * @returns {Buffer} 规范的 SPKI DER 字节
 */
export function normalizePublicKeyBytes(publicKey)
{
    if (typeof publicKey !== "string")
    {
        return Buffer.from(publicKey);
    }
    if (publicKey.includes("BEGIN PUBLIC KEY"))
    {
        return exportPublicKeyDer(importPublicKey(publicKey));
    }
    return Buffer.from(publicKey, "utf8");
}

/**
 * 用私钥对一段字节签名。
 *
 * @param {string} privateKeyPem 私钥 PEM
 * @param {Buffer | string} message 待签名字节或字符串（按 UTF-8 处理）
 * @returns {Buffer} 64 字节签名
 */
export function signMessage(privateKeyPem, message)
{
    const data = typeof message === "string" ? Buffer.from(message, "utf8") : message;
    return crypto.sign(null, data, importPrivateKey(privateKeyPem));
}

/**
 * 用公钥校验签名。
 *
 * @param {string} publicKeyPem 公钥 PEM
 * @param {Buffer | string} message 被签名的数据
 * @param {Buffer} signature 签名
 * @returns {boolean} 签名有效时返回 true
 */
export function verifyMessage(publicKeyPem, message, signature)
{
    const data = typeof message === "string" ? Buffer.from(message, "utf8") : message;
    try
    {
        return crypto.verify(null, data, importPublicKey(publicKeyPem), signature);
    }
    catch
    {
        return false;
    }
}
