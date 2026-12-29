// @ts-check
/**
 * `wguard pair` —— 与另一台设备完成配对。
 *
 * 交互用「两阶段」完成：命令返回 needs（要问用户什么），CLI 提问后把答案放进
 * ServiceRequest.answers 再发一次同样的请求 —— 所以命令在常驻服务里也能跑，不碰终端。
 *
 * 两种走法：
 *   - 有别人发来的待确认请求 → 确认 + 输入对方短哈希；
 *   - 否则列出候选设备，选一台发起配对。
 */

import { parseCommandArgs } from "../args.js";
import { parseHostPort } from "../endpoint.js";
import { ErrorCode, WgError } from "../../core/errors.js";

/** @type {import("./index.js").CliCommand} */
export const pairCommand =
{
    name: "pair",
    summary: "与另一台设备配对（双方都要确认）",
    usage: "wguard pair [--device <指纹>] [--hash <短哈希>]",
    details:
    [
        "流程（双方都要执行，详见 doc/pairing.md）：",
        "  1. 本机列出可配对的设备，由你选择对方的指纹；",
        "  2. 本机显示自己的当前短哈希，同时要求你输入对方屏幕上显示的短哈希；",
        "  3. 双方互换公钥并用指纹再核对一次，然后互相签名挑战；",
        "  4. 全部通过后配对信息写入 peers.json。",
        "任何一步不匹配都会中止配对，且不会留下半配对记录。",
        "",
        "如果有人对你发起了配对请求（对方的常驻服务在跑），直接运行 wguard pair 即可看到待确认请求。"
    ],
    options:
    [
        { flag: "--device <指纹>", description: "直接指定对方指纹（跳过选择列表）" },
        { flag: "--hash <短哈希>", description: "直接提供对方的 8 位短哈希（跳过交互输入）" },
        { flag: "--yes", description: "收到配对请求时直接确认（不询问）" },
        { flag: "--peer <host:port>", description: "手动指定对方地址（mDNS 看不到时，要配合 --device）" }
    ],
    /**
     * @param {import("../../types.js").AppContext} context 应用上下文
     * @param {string[]} args 命令参数
     * @param {import("../router.js").GlobalOptions} global 全局参数
     * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
     */
    async run(context, args, global)
    {
        const parsed = parseCommandArgs(args, { flags: ["yes"], values: ["device", "hash", "peer"] });
        const answers = { ...(global.answers ?? {}) };

        if (parsed.values.hash !== undefined)
        {
            answers.peerHash = parsed.values.hash;
        }
        if (parsed.values.device !== undefined)
        {
            answers.target = parsed.values.device;
        }
        if (parsed.flags.yes === true)
        {
            answers.accept = true;
        }

        await context.registry.load();

        const pending = await context.pairing.listPending();
        if (pending.length > 0 && parsed.values.device === undefined)
        {
            return await handleIncoming(context, pending, answers);
        }
        const peerEndpoint = parsed.values.peer === undefined ? undefined : parseHostPort(parsed.values.peer);
        return await beginOutgoing(context, answers, peerEndpoint);
    }
};

/**
 * 处理别人发来的配对请求。
 *
 * @param {import("../../types.js").AppContext} context 应用上下文
 * @param {Array<{ fingerprint: string, alias: string, receivedAt: number }>} pending 待确认列表
 * @param {Record<string, unknown>} answers 已有答案
 * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
 */
async function handleIncoming(context, pending, answers)
{
    let chosen = pending[0];

    if (pending.length > 1)
    {
        if (typeof answers.pendingTarget !== "number")
        {
            return {
                exitCode: 0,
                lines: [],
                needs:
                {
                    id: "pendingTarget",
                    kind: "choose",
                    message: "选择要处理的配对请求：",
                    options: pending.map((item) => `${item.alias}  ${item.fingerprint}`)
                }
            };
        }
        chosen = pending[answers.pendingTarget] ?? pending[0];
    }

    const ownHash = await context.identity.currentShortHash();

    if (typeof answers.accept !== "boolean")
    {
        return {
            exitCode: 0,
            lines:
            [
                `来自 ${chosen.alias}（${chosen.fingerprint}）的配对请求`,
                `你的短哈希（请念给对方）：${ownHash}`
            ],
            needs: { id: "accept", kind: "confirm", message: `确认与 ${chosen.alias} 配对？` }
        };
    }

    if (answers.accept === false)
    {
        await context.pairing.rejectPending(chosen.fingerprint, "declined");
        return { exitCode: 0, lines: ["已拒绝"], data: { accepted: false } };
    }

    if (typeof answers.peerHash !== "string")
    {
        return {
            exitCode: 0,
            lines: [`你的短哈希（请念给对方）：${ownHash}`],
            needs: { id: "peerHash", kind: "text", message: "输入对方屏幕上的 8 位短哈希：" }
        };
    }

    const record = await context.pairing.acceptPending(chosen.fingerprint, answers.peerHash);
    return {
        exitCode: 0,
        lines: [`配对完成：${record.alias}（${record.fingerprint}）`],
        data: record
    };
}

/**
 * 向另一台设备发起配对。
 *
 * @param {import("../../types.js").AppContext} context 应用上下文
 * @param {Record<string, unknown>} answers 已有答案
 * @param {{ host: string, port: number } | undefined} peerEndpoint 手动指定的对端地址
 * @returns {Promise<import("../../types.js").CommandResult>} 命令结果
 */
async function beginOutgoing(context, answers, peerEndpoint)
{
    /** @type {string} */
    let target = typeof answers.target === "string" ? answers.target : "";

    if (target.length === 0)
    {
        const candidates = await context.pairing.listCandidates();
        if (candidates.length === 0)
        {
            return {
                exitCode: 1,
                error:
                {
                    code: ErrorCode.PEER_UNREACHABLE,
                    message: "没有发现可配对的设备（先 wguard discover；对方要开着常驻服务）"
                }
            };
        }
        if (candidates.length === 1)
        {
            target = candidates[0].fingerprint;
        }
        else
        {
            if (typeof answers.target !== "number")
            {
                return {
                    exitCode: 0,
                    lines: [],
                    needs:
                    {
                        id: "target",
                        kind: "choose",
                        message: "选择要配对的设备：",
                        options: candidates.map((item) => `${item.alias}  ${item.fingerprint}  ${item.host}:${item.port}`)
                    }
                };
            }
            target = candidates[answers.target]?.fingerprint ?? "";
            if (target.length === 0)
            {
                throw new WgError(ErrorCode.USAGE, "选择的设备序号不合法");
            }
        }
    }

    if (context.pairing.getState(target) !== "active")
    {
        await context.pairing.begin(target, peerEndpoint);
    }

    if (typeof answers.peerHash !== "string")
    {
        const ownHash = await context.identity.currentShortHash();
        return {
            exitCode: 0,
            lines: [`已向 ${target} 发起配对`, `你的短哈希（请念给对方）：${ownHash}`],
            needs: { id: "peerHash", kind: "text", message: "输入对方屏幕上的 8 位短哈希：" }
        };
    }

    const record = await context.pairing.submitLocalShortHash(target, answers.peerHash);
    return {
        exitCode: 0,
        lines: [`配对完成：${record.alias}（${record.fingerprint}）`],
        data: record
    };
}
