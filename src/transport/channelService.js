// @ts-check
/**
 * 只读通道服务。
 *
 * 通道是"对某个已配对设备、对某个托管仓库、在有限时间内开放的一次性只读 Git 入口"：
 *
 *   - 本机为对端建通道时，在本机回环地址上开一个只服务该仓库的 Git 智能 HTTP 端点，
 *     只实现 info/refs?service=git-upload-pack 与 git-upload-pack 这两个只读接口；
 *     任何 receive-pack（push）请求一律 403，这是通道安全的底线。
 *   - 令牌（token）一次一发，绑定对端指纹、仓库名与过期时间；过期或对端断开后立即失效。
 *   - 通道只在内存中登记，不落盘，进程退出即全部失效。
 *
 * URL 形如：http://127.0.0.1:<port>/ch/<token>/<repoName>.git
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").ChannelGrant} ChannelGrant
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 */

/**
 * 只读通道服务。
 */
export class ChannelService
{
    /**
     * @param {Pick<AppContext, "config" | "logger" | "identity" | "repos">} deps 依赖
     */
    constructor(deps)
    {
        /** @type {AppContext["config"]} */
        this.config = deps.config;
        /** @type {AppContext["logger"]} */
        this.logger = deps.logger;
        /** @type {AppContext["identity"]} */
        this.identity = deps.identity;
        /** @type {AppContext["repos"]} */
        this.repos = deps.repos;
        /** @type {Map<string, ChannelGrant>} */
        this.grants = new Map();
    }

    /**
     * 为本机托管的一个仓库开启只读通道。
     *
     * @param {{ repoName: string, peerFingerprint: Fingerprint }} request 通道参数
     * @returns {Promise<ChannelGrant>} 通道授权（含令牌与访问 URL）
     * @throws {import("../core/errors.js").WgError} 仓库不存在时抛 WORKSPACE_NOT_FOUND
     */
    async openReadOnlyChannel(request)
    {
        void request;
        throw new NotImplementedError("channels.openReadOnlyChannel");
    }

    /**
     * 立即吊销一条通道（对端断开或同步结束时调用）。
     *
     * @param {string} token 通道令牌
     * @returns {Promise<void>} 吊销完成
     */
    async revoke(token)
    {
        void token;
        throw new NotImplementedError("channels.revoke");
    }

    /**
     * 列出当前仍然有效的通道。
     *
     * @returns {ChannelGrant[]} 通道列表
     */
    listActive()
    {
        throw new NotImplementedError("channels.listActive");
    }

    /**
     * 校验并返回令牌对应的通道授权。
     *
     * @param {string} token 通道令牌
     * @returns {ChannelGrant} 通道授权
     * @throws {import("../core/errors.js").WgError} 无效或过期时抛 CHANNEL_EXPIRED
     */
    requireGrant(token)
    {
        void token;
        throw new NotImplementedError("channels.requireGrant");
    }

    /**
     * 清理已过期的通道。
     *
     * @returns {Promise<void>} 清理完成
     */
    async prune()
    {
        throw new NotImplementedError("channels.prune");
    }

    /**
     * 停止通道服务并关闭监听端口。
     *
     * @returns {Promise<void>} 停止完成
     */
    async stop()
    {
        throw new NotImplementedError("channels.stop");
    }
}
