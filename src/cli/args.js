// @ts-check
/**
 * 命令行参数小工具。
 *
 * 只处理两种形式：
 *   - 布尔开关：`--verbose`，以及 `--no-xxx`（等于把对应开关置 false）
 *   - 取值参数：`--name value` 或 `--name=value`
 * 其余一律当位置参数。
 */

import { ErrorCode, WgError } from "../core/errors.js";

/**
 * 解析后的命令参数。
 *
 * @typedef {Object} ParsedArgs
 * @property {string[]} positionals 位置参数
 * @property {Record<string, boolean>} flags 布尔开关
 * @property {Record<string, string>} values 取值参数
 */

/**
 * 解析一条命令的参数。
 *
 * @param {string[]} argv 命令参数（不含命令名）
 * @param {{ flags?: string[], values?: string[] }} [spec] 可选：声明布尔参数与取值参数
 * @returns {ParsedArgs} 解析结果
 * @throws {WgError} 取值参数缺少取值时抛 WG_USAGE
 */
export function parseCommandArgs(argv, spec = {})
{
    const flagNames = new Set(spec.flags ?? []);
    void spec.values;

    /** @type {string[]} */
    const positionals = [];
    /** @type {Record<string, boolean>} */
    const flags = {};
    /** @type {Record<string, string>} */
    const values = {};

    for (let index = 0; index < argv.length; index += 1)
    {
        const token = argv[index];

        if (!token.startsWith("--"))
        {
            positionals.push(token);
            continue;
        }

        const body = token.slice(2);
        const equalsIndex = body.indexOf("=");
        const name = equalsIndex >= 0 ? body.slice(0, equalsIndex) : body;

        if (flagNames.has(name))
        {
            flags[name] = true;
            continue;
        }
        if (name.startsWith("no-") && flagNames.has(name.slice(3)))
        {
            flags[name.slice(3)] = false;
            continue;
        }

        /** @type {string | undefined} */
        let value;
        if (equalsIndex >= 0)
        {
            value = body.slice(equalsIndex + 1);
        }
        else if (index + 1 < argv.length && !argv[index + 1].startsWith("--"))
        {
            value = argv[index + 1];
            index += 1;
        }

        if (value === undefined)
        {
            throw new WgError(ErrorCode.USAGE, `参数 --${name} 缺少取值`);
        }
        values[name] = value;
    }

    return { positionals, flags, values };
}
