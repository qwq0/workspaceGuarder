// @ts-check
/**
 * `wguard discover` —— 浏览局域网内的其它设备。
 */

import { parseCommandArgs } from "../args.js";
import { renderTable } from "../format.js";
import { ErrorCode, WgError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const discoverCommand =
{
    name: "discover",
    summary: "浏览局域网中的 workspaceGuarder 设备",
    usage: "wguard discover [--timeout <秒>]",
    details:
    [
        "通过 mDNS 浏览 _wsguarder._tcp 服务，列出看到的设备指纹、别名与地址。",
        "列表里会标出哪些设备已经配对（paired）、哪些还没配对（new）。"
    ],
    options:
    [
        { flag: "--timeout <秒>", description: "浏览时长，默认 5 秒" }
    ],
    /**
     * @param {import("../../types.js").AppContext} context 应用上下文
     * @param {string[]} args 命令参数
     * @param {import("../router.js").GlobalOptions} global 全局参数
     * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
     */
    async run(context, args, global)
    {
        void global;
        const parsed = parseCommandArgs(args, { values: ["timeout"] });

        const rawTimeout = Number.parseInt(parsed.values.timeout ?? "5", 10);
        const timeoutSeconds = Number.isFinite(rawTimeout) ? Math.min(Math.max(rawTimeout, 1), 120) : 5;

        await context.registry.load();
        const started = await context.discovery.start();

        try
        {
            await sleep(timeoutSeconds * 1000);
            const devices = await context.discovery.listDevices();

            if (devices.length === 0)
            {
                return {
                    exitCode: 0,
                    lines: [`${timeoutSeconds} 秒内没有发现设备`],
                    data: []
                };
            }

            const rows = devices.map((device) =>
            {
                return [
                    device.alias,
                    device.fingerprint,
                    `${device.host}:${device.port}`,
                    device.paired ? "paired" : "new"
                ];
            });

            return {
                exitCode: 0,
                lines: [renderTable(["别名", "指纹", "地址", "状态"], rows)],
                data: devices
            };
        }
        catch (error)
        {
            if (error instanceof WgError)
            {
                throw error;
            }
            throw new WgError(ErrorCode.IO_ERROR, "浏览设备失败", { cause: error });
        }
        finally
        {
            if (started)
            {
                await context.discovery.stop();
            }
        }
    }
};

/**
 * @param {number} ms 毫秒数
 * @returns {Promise<void>} 等待完成
 */
function sleep(ms)
{
    return new Promise((resolve) => setTimeout(resolve, ms));
}
