// @ts-check
/**
 * 解析 `host:port` 形式的地址（给 `--peer` 用）。
 *
 * 支持：
 *   - IPv4 / 主机名：`192.168.1.5:47811`、`nas.local:47811`
 *   - IPv6 方括号：`[::1]:47811`、`[fd00::5]:47811`
 *   - IPv6 不带括号（按最后一个冒号切）：`::1:47811`
 */

import { ErrorCode, WgError } from "../core/errors.js";

/**
 * @typedef {Object} HostPort
 * @property {string} host 主机名或地址
 * @property {number} port 端口
 */

/**
 * 解析 host:port。
 *
 * @param {string} text 地址文本
 * @returns {HostPort} 解析结果
 * @throws {WgError} 格式不对时抛 WG_USAGE
 */
export function parseHostPort(text)
{
    const trimmed = text.trim();
    /** @type {string} */
    let host = "";
    /** @type {string} */
    let portText = "";

    if (trimmed.startsWith("["))
    {
        const end = trimmed.indexOf("]");
        if (end < 0 || trimmed[end + 1] !== ":")
        {
            throw new WgError(ErrorCode.USAGE, `地址格式不对：${text}（要写成 host:port）`);
        }
        host = trimmed.slice(1, end);
        portText = trimmed.slice(end + 2);
    }
    else
    {
        const index = trimmed.lastIndexOf(":");
        if (index <= 0)
        {
            throw new WgError(ErrorCode.USAGE, `地址格式不对：${text}（要写成 host:port）`);
        }
        host = trimmed.slice(0, index);
        portText = trimmed.slice(index + 1);
    }

    const port = Number.parseInt(portText, 10);
    if (!Number.isInteger(port) || port <= 0 || port > 65535)
    {
        throw new WgError(ErrorCode.USAGE, `端口不合法：${text}`);
    }
    if (host.length === 0)
    {
        throw new WgError(ErrorCode.USAGE, `地址里缺少主机名：${text}`);
    }

    return { host, port };
}
