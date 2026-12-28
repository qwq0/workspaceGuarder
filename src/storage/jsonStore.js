// @ts-check
/**
 * JSON 文件读写。
 *
 * 写文件采用"临时文件 + 原子重命名"，避免进程在写入中途被杀导致配置文件损坏。
 * 所有读写失败都会包装成 WgError(IO_ERROR)，只有"文件不存在"按调用方给定值返回。
 */

import fs from "node:fs/promises";
import path from "node:path";
import { ErrorCode, WgError } from "../core/errors.js";

/**
 * 读取 JSON 文件；文件不存在时返回 fallback。
 *
 * @template T
 * @param {string} filePath 待读取的文件
 * @param {T} fallback 文件不存在时的返回值
 * @returns {Promise<T>} 解析后的内容
 * @throws {WgError} 读取失败或内容不是合法 JSON 时抛出 IO_ERROR
 */
export async function readJson(filePath, fallback)
{
    let text = "";
    try
    {
        text = await fs.readFile(filePath, "utf8");
    }
    catch (error)
    {
        if (isMissingFileError(error))
        {
            return fallback;
        }
        throw new WgError(ErrorCode.IO_ERROR, `无法读取 ${filePath}`, { cause: error });
    }

    try
    {
        return /** @type {T} */ (JSON.parse(text));
    }
    catch (error)
    {
        throw new WgError(ErrorCode.IO_ERROR, `${filePath} 不是合法的 JSON`, { cause: error });
    }
}

/**
 * 原子地写入 JSON 文件，自动创建父目录。
 *
 * @param {string} filePath 目标文件
 * @param {unknown} value 可被 JSON.stringify 序列化的值
 * @param {number} [indent] 缩进空格数，默认 4（与代码缩进一致）
 * @returns {Promise<void>} 写入完成
 * @throws {WgError} 写入失败时抛出 IO_ERROR
 */
export async function writeJson(filePath, value, indent = 4)
{
    const directory = path.dirname(filePath);
    const temporary = `${filePath}.${process.pid}.tmp`;

    try
    {
        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(temporary, `${JSON.stringify(value, null, indent)}\n`, "utf8");
        await fs.rename(temporary, filePath);
    }
    catch (error)
    {
        throw new WgError(ErrorCode.IO_ERROR, `无法写入 ${filePath}`, { cause: error });
    }
}

/**
 * 判断错误是否是"文件不存在"。
 *
 * @param {unknown} error 捕获到的错误
 * @returns {boolean} 是 ENOENT 时返回 true
 */
function isMissingFileError(error)
{
    return Boolean(error) && typeof error === "object" && /** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT";
}
