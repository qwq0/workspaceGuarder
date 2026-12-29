// @ts-check
/**
 * `wguard service` —— 注册 / 注销系统后台服务。
 *
 *   Linux   → systemd 用户级服务（~/.config/systemd/user/wguard.service）
 *   macOS   → launchd 用户级 LaunchAgent
 *   Windows → 任务计划程序（schtasks /SC ONLOGON）
 *
 * 注册后 `wguard serve` 会随用户登录自动启动；不需要 root / 管理员权限。
 */

import { parseCommandArgs } from "../args.js";
import { renderFields } from "../format.js";
import { ErrorCode, WgError } from "../../core/errors.js";
import {
    buildSystemServiceRequest,
    detectBackend,
    installSystemService,
    planSystemServiceInstall,
    systemServiceStatus,
    uninstallSystemService
} from "../../system/index.js";

/** 后端的中文名字。 */
const BACKEND_LABEL =
{
    systemd: "systemd 用户服务（Linux）",
    launchd: "launchd LaunchAgent（macOS）",
    winschtasks: "任务计划程序（Windows）",
    unsupported: "不支持"
};

/** @type {import("./index.js").CliCommand} */
export const serviceCommand =
{
    name: "service",
    summary: "注册/注销系统后台服务（登录后自动 wguard serve）",
    usage: "wguard service <install | uninstall | status> [--dry-run]",
    details:
    [
        "install    把 wguard serve 注册成用户级系统服务：",
        "             Linux → ~/.config/systemd/user/wguard.service（systemctl --user enable --now）",
        "             macOS → ~/Library/LaunchAgents/local.workspaceguarder.serve.plist（launchctl）",
        "             Windows → schtasks 计划任务（登录时运行）",
        "uninstall  停止并删除这个服务。",
        "status     看装没装、在不在跑。",
        "",
        "--dry-run  只打印将要写的文件与要执行的命令，什么都不改动。"
    ],
    options:
    [
        { flag: "install", description: "注册并启动系统服务" },
        { flag: "uninstall", description: "停止并注销系统服务" },
        { flag: "status", description: "查看系统服务状态（默认）" },
        { flag: "--dry-run", description: "只打印将要做什么（仅 install）" }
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
        const parsed = parseCommandArgs(args, { flags: ["dry-run"] });
        const subcommand = parsed.positionals[0] ?? "status";

        if (subcommand === "install")
        {
            return await installCommand(context, parsed.flags["dry-run"] === true);
        }
        if (subcommand === "uninstall")
        {
            return await uninstallCommand();
        }
        if (subcommand === "status")
        {
            return await statusCommand();
        }

        throw new WgError(ErrorCode.USAGE, `service 的子命令只有 install / uninstall / status，收到：${subcommand}`);
    }
};

/**
 * `wguard service install [--dry-run]`
 *
 * @param {import("../../types.js").AppContext} context 应用上下文
 * @param {boolean} dryRun 是否只打印计划
 * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
 */
async function installCommand(context, dryRun)
{
    if (context.config.serviceEnabled === false)
    {
        throw new WgError(ErrorCode.SERVICE_DISABLED, "配置里 serviceEnabled=false：注册了也不会运行，先把 config.json 里的 serviceEnabled 改成 true");
    }

    const identity = await context.identity.load();
    if (identity === null)
    {
        throw new WgError(ErrorCode.IDENTITY_MISSING, "还没有本机身份：先运行 wguard init，再注册系统服务");
    }

    const request = buildSystemServiceRequest(context);
    const backendName = detectBackend();

    if (dryRun)
    {
        const plan = planSystemServiceInstall(request);
        /** @type {string[]} */
        const lines =
        [
            `后端：${BACKEND_LABEL[backendName]}`,
            plan.file === null ? "将创建：计划任务（不写文件）" : `将写入：${plan.file}`,
            "",
            "--- 内容 ---",
            plan.content.trimEnd(),
            "",
            "--- 将执行 ---",
            ...plan.commands
        ];
        return { exitCode: 0, lines, data: plan };
    }

    const result = await installSystemService(request);

    /** @type {string[]} */
    const lines =
    [
        `已注册系统服务（${BACKEND_LABEL[backendName]}）`
    ];
    if (typeof result.file === "string" && result.file.length > 0)
    {
        lines.push(`  文件：${result.file}`);
    }
    lines.push("  之后 wguard serve 会随用户登录自动启动");
    lines.push("  看状态：wguard service status　注销：wguard service uninstall");

    return { exitCode: 0, lines, data: result };
}

/**
 * `wguard service uninstall`
 *
 * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
 */
async function uninstallCommand()
{
    const result = await uninstallSystemService();
    const file = typeof result.file === "string" && result.file.length > 0 ? `（${result.file}）` : "";
    const removed = result.removed === true;

    return {
        exitCode: 0,
        lines:
        [
            removed
                ? `已注销系统服务${file}`
                : `没有找到已注册的系统服务${file}，没什么可删的`
        ],
        data: result
    };
}

/**
 * `wguard service status`
 *
 * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
 */
async function statusCommand()
{
    const status = await systemServiceStatus();
    const backendName = detectBackend();

    /** @type {Array<[string, string]>} */
    const fields =
    [
        ["后端", BACKEND_LABEL[backendName]],
        ["文件", status.file.length > 0 ? status.file : "（Windows 计划任务，不写文件）"],
        ["已注册", status.installed ? "是" : "否"],
        ["运行中", status.active ? "是" : "否"],
        ["已启用", status.enabled ? "是" : "否"]
    ];
    if (status.note.length > 0)
    {
        fields.push(["说明", status.note]);
    }

    return {
        exitCode: 0,
        lines: [renderFields(fields)],
        data: status
    };
}
