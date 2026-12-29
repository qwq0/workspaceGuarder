// @ts-check
/**
 * `wguard status` —— 一屏看全本机状态。
 */

import { parseCommandArgs } from "../args.js";
import { renderFields } from "../format.js";

/** @type {import("./index.js").CliCommand} */
export const statusCommand =
{
    name: "status",
    summary: "显示本机身份、配对与托管概况",
    usage: "wguard status",
    details:
    [
        "输出内容：数据目录、本机指纹、别名、已配对设备数、托管仓库数、",
        "以及常驻服务的状态（是否忙、正在请求哪个项目、最近一次请求）。"
    ],
    options: [],
    /**
     * @param {import("../../types.js").AppContext} context 应用上下文
     * @param {string[]} args 命令参数
     * @param {import("../router.js").GlobalOptions} global 全局参数
     * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
     */
    async run(context, args, global)
    {
        void global;
        parseCommandArgs(args);

        const identity = await context.identity.load();
        await context.registry.load();
        await context.repos.load();

        const paired = await context.registry.listPaired();
        const workspaces = await context.repos.list();
        const service = context.service ?? null;

        /** @type {Array<[string, string]>} */
        const fields =
        [
            ["数据目录", context.paths.home],
            ["指纹", identity === null ? "（尚未初始化，运行 wguard init）" : identity.fingerprint],
            ["别名", context.config.deviceAlias],
            ["已配对", `${paired.length} 台`],
            ["托管仓库", `${workspaces.length} 个`],
            ["常驻服务", describeService(context, service)]
        ];

        if (service !== null)
        {
            const status = service.describe("status");
            fields.push(["最近请求", describeLastRequest(status.lastRequest)]);
        }

        const data =
        {
            home: context.paths.home,
            fingerprint: identity === null ? null : identity.fingerprint,
            alias: context.config.deviceAlias,
            pairedCount: paired.length,
            workspaceCount: workspaces.length,
            service: service === null ? null : service.describe("status")
        };

        return {
            exitCode: 0,
            lines: [renderFields(fields)],
            data
        };
    }
};

/**
 * 描述常驻服务的一句话状态。
 *
 * @param {import("../../types.js").AppContext} context 应用上下文（要看 serviceEnabled 配置）
 * @param {import("../../types.js").AppContext["service"]} service 常驻服务（可能为 null）
 * @returns {string} 状态文本
 */
function describeService(context, service)
{
    if (service === null || service === undefined)
    {
        if (context.config.serviceEnabled === false)
        {
            return "已禁用（serviceEnabled=false）";
        }
        return "未运行（CLI 会自行处理每条命令）";
    }
    const status = service.describe("status");
    if (status.busy)
    {
        return `忙（正在请求 ${status.currentRepo ?? "…"}）`;
    }
    return "运行中（空闲）";
}

/**
 * 描述最近一次请求。
 *
 * @param {{ command: string, repoName: string | null, at: number } | null} lastRequest 最近请求
 * @returns {string} 文本
 */
function describeLastRequest(lastRequest)
{
    if (lastRequest === null)
    {
        return "（还没有）";
    }
    const time = new Date(lastRequest.at).toLocaleTimeString("zh-CN", { hour12: false });
    const repo = lastRequest.repoName === null ? "" : ` ${lastRequest.repoName}`;
    return `${lastRequest.command}${repo} · ${time}`;
}
