// @ts-check
/**
 * 极简日志器。
 *
 * 日志一律写到 stderr，避免污染命令的标准输出（标准输出留给 --json 之类的数据结果）。
 * 不使用第三方日志库，也不引入 lint/类型检查之外的工具。
 */

import process from "node:process";
import util from "node:util";

/**
 * 日志级别。
 *
 * @typedef {"debug" | "info" | "warn" | "error" | "silent"} LogLevel
 */

/** @type {Record<LogLevel, number>} */
const LEVEL_WEIGHT =
{
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
    silent: 100
};

/**
 * 日志器接口。
 *
 * @typedef {Object} Logger
 * @property {LogLevel} level 当前级别
 * @property {(message: string, ...args: unknown[]) => void} debug 调试日志
 * @property {(message: string, ...args: unknown[]) => void} info 普通信息
 * @property {(message: string, ...args: unknown[]) => void} warn 警告
 * @property {(message: string, ...args: unknown[]) => void} error 错误
 * @property {(name: string) => Logger} child 派生一个带前缀的子日志器
 */

/**
 * 创建日志器。
 *
 * @param {{ level?: LogLevel, prefix?: string, stream?: NodeJS.WritableStream }} [options] 可选配置
 * @returns {Logger} 日志器实例
 */
export function createLogger(options = {})
{
    const level = options.level ?? "info";
    const prefix = options.prefix ?? "";
    const stream = options.stream ?? process.stderr;
    const threshold = LEVEL_WEIGHT[level] ?? LEVEL_WEIGHT.info;

    /**
     * 生成一个写入函数。
     *
     * @param {LogLevel} messageLevel 该函数的级别
     * @returns {(message: string, ...args: unknown[]) => void} 写入函数
     */
    function emitter(messageLevel)
    {
        return (message, ...args) =>
        {
            if (LEVEL_WEIGHT[messageLevel] < threshold)
            {
                return;
            }
            const text = util.format(message, ...args);
            const label = prefix.length > 0 ? `${prefix} ` : "";
            stream.write(`${label}[${messageLevel}] ${text}\n`);
        };
    }

    return {
        level,
        debug: emitter("debug"),
        info: emitter("info"),
        warn: emitter("warn"),
        error: emitter("error"),
        child: (name) => createLogger(
            {
                level,
                prefix: prefix.length > 0 ? `${prefix}:${name}` : name,
                stream
            }
        )
    };
}
