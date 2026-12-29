// @ts-check
/**
 * 交互开关：标记当前进程是否允许向终端提问。
 *
 * 规则：**常驻服务进程不读任何用户输入**。
 * 所有需要用户回答的问题都由 CLI 进程负责（两阶段：命令返回 needs → CLI 提问 →
 * 答案放在 ServiceRequest.answers 里重发）。
 *
 * ServiceHost.start() 会调用 forbidInteractive()，所以万一将来有代码在服务进程里
 * 试图提问，会立刻抛错（而不是悄悄卡在读 stdin 上）。
 */

import { ErrorCode, WgError } from "./errors.js";

/** 默认允许交互（CLI 进程）。 */
let interactiveAllowed = true;

/**
 * 允许交互（CLI 进程默认值）。
 *
 * @returns {void}
 */
export function allowInteractive()
{
    interactiveAllowed = true;
}

/**
 * 禁止交互（常驻服务进程启动时调用）。
 *
 * @returns {void}
 */
export function forbidInteractive()
{
    interactiveAllowed = false;
}

/**
 * 当前进程是否允许交互。
 *
 * @returns {boolean} 允许时返回 true
 */
export function isInteractiveAllowed()
{
    return interactiveAllowed;
}

/**
 * 断言当前进程允许交互，不允许就抛错。
 *
 * @returns {void}
 * @throws {WgError} 不允许交互时抛 WG_USAGE
 */
export function assertInteractive()
{
    if (!interactiveAllowed)
    {
        throw new WgError(ErrorCode.USAGE, "常驻服务进程不读终端输入（交互只能在 CLI 进程里做）");
    }
}
