// @ts-check
/**
 * 来源地址过滤：默认只接受局域网来源的连接。
 *
 * `allowExternal: false`（默认）时允许的来源：
 *   IPv4：127.0.0.0/8（回环）、10.0.0.0/8、172.16.0.0/12、192.168.0.0/16、169.254.0.0/16（link-local）
 *   IPv6：::1（回环）、fc00::/7（ULA）、fe80::/10（link-local）
 *
 * 名单外的地址在 TLS 握手之前就断开（见 doc/service.md）。
 */

import net from "node:net";

/**
 * 判断来源地址是否允许连接。
 *
 * @param {string | undefined} address 对端地址（socket.remoteAddress）
 * @param {boolean} [allowExternal] 是否放开到所有地址，默认 false
 * @returns {boolean} 允许时返回 true
 */
export function isAllowedSource(address, allowExternal = false)
{
    if (allowExternal)
    {
        return true;
    }
    if (typeof address !== "string" || address.length === 0)
    {
        return false;
    }

    const mapped = address.startsWith("::ffff:") ? address.slice("::ffff:".length) : address;

    if (net.isIPv4(mapped))
    {
        return isLanIPv4(mapped);
    }
    if (net.isIPv6(address))
    {
        return isLanIPv6(address);
    }
    return false;
}

/**
 * @param {string} address IPv4 地址
 * @returns {boolean} 是局域网（含回环）时返回 true
 */
function isLanIPv4(address)
{
    const parts = address.split(".").map((part) => Number.parseInt(part, 10));
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
    {
        return false;
    }

    const [first, second] = parts;
    return first === 127
        || first === 10
        || (first === 172 && second >= 16 && second <= 31)
        || (first === 192 && second === 168)
        || (first === 169 && second === 254);
}

/**
 * @param {string} address IPv6 地址
 * @returns {boolean} 是局域网（含回环）时返回 true
 */
function isLanIPv6(address)
{
    const lower = address.toLowerCase();
    if (lower === "::1")
    {
        return true;
    }

    const firstHextet = Number.parseInt(lower.split(":")[0] ?? "0", 16);
    if (!Number.isFinite(firstHextet))
    {
        return false;
    }
    return (firstHextet & 0xfe00) === 0xfc00 || (firstHextet & 0xffc0) === 0xfe80;
}
