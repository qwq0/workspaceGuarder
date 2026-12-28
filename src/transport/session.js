// @ts-check
/**
 * 会话：与某个对端设备之间的一条长连接，负责握手与收发消息。
 *
 * 连接建立后第一件事是 HELLO 握手：
 *   1. 双方各发 HELLO（带指纹、协议版本、别名）；
 *   2. 对方必须是自己认识（已配对）或正在配对中的设备，否则直接断开；
 *   3. 双方用对方的公钥校验对方对一段随机挑战值的签名（确持有私钥）；
 *   4. 版本不一致时回 ERROR 并断开。
 *
 * 状态：骨架。
 */

import { NotImplementedError } from "../core/errors.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").DeviceDescriptor} DeviceDescriptor
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 * @typedef {import("../protocol/messages.js").WgMessage} WgMessage
 */

/**
 * 一条已完成握手（或正在握手）的对端会话。
 */
export class Session
{
    /**
     * @param {Object} options 构造参数
     * @param {import("node:net").Socket} options.socket 底层连接
     * @param {AppContext["logger"]} options.logger 日志器
     * @param {Fingerprint | null} [options.remoteFingerprint] 已确认的对端指纹
     */
    constructor(options)
    {
        /** @type {import("node:net").Socket} */
        this.socket = options.socket;
        /** @type {AppContext["logger"]} */
        this.logger = options.logger;
        /** @type {Fingerprint | null} */
        this.remoteFingerprint = options.remoteFingerprint ?? null;
        /** @type {boolean} */
        this.closed = false;
    }

    /**
     * 发送一条消息。
     *
     * @param {string} type 消息类型
     * @param {Record<string, unknown>} [payload] 消息体
     * @returns {Promise<void>} 写入完成
     */
    async send(type, payload = {})
    {
        void type;
        void payload;
        throw new NotImplementedError("transport.session.send");
    }

    /**
     * 发送请求并等待指定类型的应答消息。
     *
     * @param {string} type 请求类型
     * @param {Record<string, unknown>} [payload] 请求体
     * @param {{ expect?: string[], timeoutMs?: number }} [options] 应答类型与超时
     * @returns {Promise<WgMessage>} 应答消息
     */
    async request(type, payload = {}, options = {})
    {
        void type;
        void payload;
        void options;
        throw new NotImplementedError("transport.session.request");
    }

    /**
     * 逐条读取对方发来的消息（配合 `for await` 使用）。
     *
     * @returns {AsyncGenerator<WgMessage, void, void>} 消息迭代器
     */
    messages()
    {
        throw new NotImplementedError("transport.session.messages");
    }

    /**
     * 执行 HELLO 握手，确认对端身份。
     *
     * @param {{ expectedFingerprint?: Fingerprint }} [options] 期望的对端指纹
     * @returns {Promise<DeviceDescriptor>} 通过校验的对端信息
     */
    async handshake(options)
    {
        void options;
        throw new NotImplementedError("transport.session.handshake");
    }

    /**
     * 关闭会话。
     *
     * @returns {Promise<void>} 关闭完成
     */
    async close()
    {
        throw new NotImplementedError("transport.session.close");
    }
}

/**
 * 连接到一台已发现的设备。
 *
 * @param {{ host: string, port: number }} endpoint 地址
 * @param {{ timeoutMs?: number, logger: AppContext["logger"] }} options 连接参数
 * @returns {Promise<Session>} 会话
 */
export async function connectSession(endpoint, options)
{
    void endpoint;
    void options;
    throw new NotImplementedError("transport.connectSession");
}

/**
 * 启动监听，接收其它设备发起的连接。
 *
 * @param {{ port: number, logger: AppContext["logger"], onSession: (session: Session) => void | Promise<void> }} options 监听参数
 * @returns {Promise<{ port: number, close: () => Promise<void> }>} 监听句柄
 */
export async function listenSessions(options)
{
    void options;
    throw new NotImplementedError("transport.listenSessions");
}
