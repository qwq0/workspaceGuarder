// @ts-check
/**
 * 常驻服务：`wguard serve` 的实现主体。
 *
 * 一个进程里同时干四件事：
 *
 *   1. mDNS —— 把自己广播出去（TXT 带指纹），并持续浏览别人；
 *   2. TLS 监听 —— 在 listenPort 上接已配对设备的连接（IPv4 / IPv6 各自可关，
 *      默认只接受局域网来源，见 core/config.js 与 doc/service.md）；
 *   3. 入站会话 —— 处理 repo.query / channel.open / sync.pullRequest 等请求；
 *   4. 本地 IPC —— 接受 CLI 发来的 ServiceRequest，交给 kernel.dispatch() 执行。
 *
 * 串行模型（全部不允许并发）：同一时刻只处理一个请求，无论它来自 IPC 还是对端设备。
 *   - 空闲   → 接单，置为忙，记下正在处理的仓库；
 *   - 忙     → 新到的请求立刻回 WG_SERVICE_BUSY，不排队；
 *   - 完成   → 置为空闲，记下 lastRequest（命令、仓库、时间）。
 * 对一个请求内部的多步动作（例如 pull 逐个设备询问）也按顺序做，不并发。
 *
 * 它退出后，这台设备对别人就是「找不到、连不上」，但本机 CLI 仍然可以自行运行命令。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").ServiceStatus} ServiceStatus
 */

/**
 * 常驻服务。
 */
export class ServiceHost
{
    /**
     * @param {{ context: AppContext }} options 参数
     */
    constructor(options)
    {
        /** @type {AppContext} */
        this.context = options.context;
        /** @type {boolean} */
        this.running = false;
        /** @type {boolean} */
        this.busy = false;
        /** @type {string | null} */
        this.currentRepo = null;
        /** @type {{ command: string, repoName: string | null, at: number } | null} */
        this.lastRequest = null;
        /** @type {import("../discovery/discoveryService.js").DiscoveryService | null} */
        this.discovery = null;
        /** @type {{ close: () => Promise<void> } | null} */
        this.ipcServer = null;
    }

    /**
     * 启动：载入身份/配对/托管 → 签证书 → 起 TLS 监听 → 起 IPC → 注册 mDNS。
     *
     * @returns {Promise<void>} 启动完成
     */
    async start()
    {
        throw new NotImplementedError("service.host.start");
    }

    /**
     * 停止：注销 mDNS → 关 TLS 监听 → 关 IPC → 吊销全部通道。
     *
     * @returns {Promise<void>} 停止完成
     */
    async stop()
    {
        throw new NotImplementedError("service.host.stop");
    }

    /**
     * 当前是否在运行。
     *
     * @returns {boolean} 运行中返回 true
     */
    isRunning()
    {
        return this.running;
    }

    /**
     * 当前状态（只有三样：是否忙、正在请求哪个项目、最近请求）。
     *
     * @returns {ServiceStatus} 状态
     */
    describe()
    {
        return {
            busy: this.busy,
            currentRepo: this.currentRepo,
            lastRequest: this.lastRequest
        };
    }
}
