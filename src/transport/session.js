// @ts-check
/**
 * 会话：与某个对端设备之间的一条 TLS 连接，负责握手与收发消息。
 *
 * 连接建立后第一件事是 HELLO 握手（两侧对称）：
 *   1. 双方各发 hello：指纹、别名、协议版本、deviceId、一段随机 challenge；
 *   2. 校验：对方报的指纹必须等于 TLS 证书里的指纹；协议版本必须一致；
 *   3. 双方各自用私钥对"对方的 challenge"签名，用 hello.ack 发回：
 *        签名原文 = `wg-hello:<challenge>:<发起挑战方指纹>:<回应方指纹>`
 *   4. 验签通过 → 会话可用（对方确实持有私钥）。
 *
 * 注意：本项目**全局不允许并发**，所以会话里没有请求-id 配对表 ——
 * 发完一条请求就读下一条消息，串行进行。
 */

import crypto from "node:crypto";
import tls from "node:tls";
import { ErrorCode, WgError } from "../core/errors.js";
import { MessageType, createMessage } from "../protocol/messages.js";
import { encodeMessage, readMessages } from "../protocol/framing.js";
import { signMessage, verifyMessage } from "../identity/keys.js";
import { createClientTlsOptions, createServerTlsOptions, readPeerCertificate } from "./tls.js";
import { isAllowedSource } from "./access.js";

/**
 * @typedef {import("../types.js").AppContext} AppContext
 * @typedef {import("../types.js").Fingerprint} Fingerprint
 * @typedef {import("../protocol/messages.js").WgMessage} WgMessage
 * @typedef {import("./tls.js").DeviceCertificate} DeviceCertificate
 * @typedef {import("../core/logger.js").Logger} Logger
 */

/**
 * 本机在传输层需要的身份材料。
 *
 * @typedef {Object} SelfMaterial
 * @property {Fingerprint} fingerprint 本机指纹
 * @property {string} publicKeyPem 本机公钥 PEM
 * @property {string} privateKeyPem 本机私钥 PEM
 * @property {string} deviceId 设备 id
 * @property {string} alias 设备别名
 * @property {string} protocolVersion 协议版本
 */

/**
 * 握手完成后拿到的对端信息。
 *
 * @typedef {Object} PeerInfo
 * @property {Fingerprint} fingerprint 对端指纹
 * @property {string} alias 对端别名
 * @property {string} deviceId 对端 deviceId
 * @property {string} protocolVersion 对端协议版本
 */

/**
 * 一条已完成（或正在进行）握手的对端会话。
 */
export class Session
{
    /**
     * @param {Object} options 构造参数
     * @param {import("node:tls").TLSSocket} options.socket 底层 TLS 连接
     * @param {Logger} options.logger 日志器
     * @param {SelfMaterial} options.self 本机身份材料
     * @param {Fingerprint} options.peerFingerprint 对端证书里的指纹
     * @param {string} options.peerPublicKeyPem 对端证书里的公钥
     * @param {boolean} [options.paired] 对端是否已配对
     */
    constructor(options)
    {
        /** @type {import("node:tls").TLSSocket} */
        this.socket = options.socket;
        /** @type {Logger} */
        this.logger = options.logger;
        /** @type {SelfMaterial} */
        this.self = options.self;
        /** @type {Fingerprint} */
        this.peerFingerprint = options.peerFingerprint;
        /** @type {string} */
        this.peerPublicKeyPem = options.peerPublicKeyPem;
        /** @type {boolean} */
        this.paired = options.paired ?? false;
        /** @type {boolean} */
        this.closed = false;

        /** @type {WgMessage[]} */
        this.queue = [];
        /** @type {{ resolve: (message: WgMessage) => void, reject: (error: unknown) => void, timer: NodeJS.Timeout | null }[]} */
        this.waiters = [];
        /** @type {WgError | null} */
        this.readerError = null;
        /** @type {PeerInfo | null} */
        this.peerInfo = null;

        this.socket.on("error", (error) =>
        {
            this.logger.debug("会话 socket 错误：%s", error instanceof Error ? error.message : String(error));
        });
        this.socket.on("close", () =>
        {
            this.closed = true;
            this.rejectWaiters(new WgError(ErrorCode.PEER_UNREACHABLE, "连接已关闭"));
        });

        this.startReader();
    }

    /**
     * 后台读循环：把收到的消息放进队列，或者交给正在等的 waiter。
     *
     * @returns {void}
     */
    startReader()
    {
        void (async () =>
        {
            try
            {
                for await (const message of readMessages(this.socket))
                {
                    this.deliver(message);
                }
                this.readerError = new WgError(ErrorCode.PEER_UNREACHABLE, "连接已结束");
            }
            catch (error)
            {
                this.readerError = error instanceof WgError
                    ? error
                    : new WgError(ErrorCode.PROTOCOL_ERROR, "读取对方消息失败", { cause: error });
            }

            this.closed = true;
            this.rejectWaiters(this.readerError ?? new WgError(ErrorCode.PEER_UNREACHABLE, "连接已关闭"));
        })();
    }

    /**
     * @param {WgMessage} message 收到的消息
     * @returns {void}
     */
    deliver(message)
    {
        const waiter = this.waiters.shift();
        if (waiter !== undefined)
        {
            if (waiter.timer !== null)
            {
                clearTimeout(waiter.timer);
            }
            waiter.resolve(message);
            return;
        }
        this.queue.push(message);
    }

    /**
     * 让所有等待者失败（连接断开时）。
     *
     * @param {Error} error 失败原因
     * @returns {void}
     */
    rejectWaiters(error)
    {
        const waiters = this.waiters;
        this.waiters = [];
        for (const waiter of waiters)
        {
            if (waiter.timer !== null)
            {
                clearTimeout(waiter.timer);
            }
            waiter.reject(error);
        }
    }

    /**
     * 取下一条消息（没有就等）。
     *
     * @param {number} [timeoutMs] 超时毫秒数；不传则一直等
     * @returns {Promise<WgMessage>} 消息
     * @throws {WgError} 超时抛 WG_TIMEOUT；连接关闭抛 WG_PEER_UNREACHABLE / WG_PROTOCOL_ERROR
     */
    async next(timeoutMs)
    {
        const queued = this.queue.shift();
        if (queued !== undefined)
        {
            return queued;
        }
        if (this.closed)
        {
            throw this.readerError ?? new WgError(ErrorCode.PEER_UNREACHABLE, "连接已关闭");
        }

        return await new Promise((resolve, reject) =>
        {
            /** @type {{ resolve: (message: WgMessage) => void, reject: (error: unknown) => void, timer: NodeJS.Timeout | null }} */
            const waiter = { resolve, reject, timer: null };

            if (timeoutMs !== undefined)
            {
                waiter.timer = setTimeout(() =>
                {
                    const index = this.waiters.indexOf(waiter);
                    if (index >= 0)
                    {
                        this.waiters.splice(index, 1);
                    }
                    reject(new WgError(ErrorCode.TIMEOUT, "等待对方消息超时"));
                }, timeoutMs);
            }

            this.waiters.push(waiter);
        });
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
        if (this.closed)
        {
            throw new WgError(ErrorCode.PEER_UNREACHABLE, "连接已关闭");
        }
        const message = createMessage(type, payload, { from: this.self.fingerprint });
        this.socket.write(encodeMessage(message));
    }

    /**
     * 发一条请求并读取下一条消息（串行，没有请求 id 配对表）。
     *
     * @param {string} type 请求类型
     * @param {Record<string, unknown>} [payload] 请求体
     * @param {{ expect?: string[], timeoutMs?: number }} [options] 期望的应答类型与超时
     * @returns {Promise<WgMessage>} 应答消息
     * @throws {WgError} 对方回 error、超时、或类型不符
     */
    async request(type, payload = {}, options = {})
    {
        await this.send(type, payload);

        const message = await this.next(options.timeoutMs ?? 30_000);
        if (message.type === MessageType.ERROR)
        {
            throw errorFromMessage(message);
        }
        if (options.expect !== undefined && !options.expect.includes(message.type))
        {
            throw new WgError(ErrorCode.PROTOCOL_ERROR, `期望 ${options.expect.join(" / ")}，收到 ${message.type}`);
        }
        return message;
    }

    /**
     * 逐条读取对方发来的消息（配合 `for await` 使用）。
     *
     * @returns {AsyncGenerator<WgMessage, void, void>} 消息迭代器
     */
    async* messages()
    {
        for (;;)
        {
            if (this.closed)
            {
                return;
            }
            try
            {
                yield await this.next();
            }
            catch
            {
                return;
            }
        }
    }

    /**
     * 执行 HELLO 握手，确认对端身份与持有私钥。
     *
     * @param {{ timeoutMs?: number }} [options] 选项
     * @returns {Promise<PeerInfo>} 通过校验的对端信息
     */
    async handshake(options = {})
    {
        const timeoutMs = options.timeoutMs ?? 30_000;
        const challenge = crypto.randomBytes(16).toString("hex");

        await this.send(
            MessageType.HELLO,
            {
                fingerprint: this.self.fingerprint,
                alias: this.self.alias,
                deviceId: this.self.deviceId,
                protocolVersion: this.self.protocolVersion,
                challenge
            }
        );

        const hello = await this.next(timeoutMs);
        if (hello.type !== MessageType.HELLO)
        {
            throw new WgError(ErrorCode.PROTOCOL_ERROR, `握手期望 hello，收到 ${hello.type}`);
        }

        const helloPayload = /** @type {Record<string, unknown>} */ (hello.payload);
        if (helloPayload.fingerprint !== this.peerFingerprint)
        {
            throw new WgError(ErrorCode.PEER_IDENTITY_MISMATCH, "对方报的指纹与证书里的不一致");
        }
        if (helloPayload.protocolVersion !== this.self.protocolVersion)
        {
            throw new WgError(
                ErrorCode.UNSUPPORTED_VERSION,
                `协议版本不一致：对方 ${String(helloPayload.protocolVersion)}，本机 ${this.self.protocolVersion}`
            );
        }
        if (typeof helloPayload.challenge !== "string")
        {
            throw new WgError(ErrorCode.PROTOCOL_ERROR, "hello 缺少 challenge");
        }

        const peerChallenge = helloPayload.challenge;
        const signature = signMessage(
            this.self.privateKeyPem,
            handshakePayload(peerChallenge, this.peerFingerprint, this.self.fingerprint)
        );

        await this.send(MessageType.HELLO_ACK, { fingerprint: this.self.fingerprint, signature: signature.toString("base64") });

        const ack = await this.next(timeoutMs);
        if (ack.type === MessageType.ERROR)
        {
            throw errorFromMessage(ack);
        }
        if (ack.type !== MessageType.HELLO_ACK)
        {
            throw new WgError(ErrorCode.PROTOCOL_ERROR, `握手期望 hello.ack，收到 ${ack.type}`);
        }

        const ackPayload = /** @type {Record<string, unknown>} */ (ack.payload);
        const signatureText = typeof ackPayload.signature === "string" ? ackPayload.signature : "";
        const verified = verifyMessage(
            this.peerPublicKeyPem,
            handshakePayload(challenge, this.self.fingerprint, this.peerFingerprint),
            Buffer.from(signatureText, "base64")
        );
        if (!verified)
        {
            throw new WgError(ErrorCode.PAIRING_VERIFY_FAILED, "对方的握手签名校验失败");
        }

        /** @type {PeerInfo} */
        const peerInfo =
        {
            fingerprint: this.peerFingerprint,
            alias: typeof helloPayload.alias === "string" ? helloPayload.alias : "",
            deviceId: typeof helloPayload.deviceId === "string" ? helloPayload.deviceId : "",
            protocolVersion: typeof helloPayload.protocolVersion === "string" ? helloPayload.protocolVersion : ""
        };
        this.peerInfo = peerInfo;
        return peerInfo;
    }

    /**
     * 关闭会话。
     *
     * @returns {Promise<void>} 关闭完成
     */
    async close()
    {
        this.closed = true;
        this.rejectWaiters(new WgError(ErrorCode.PEER_UNREACHABLE, "会话已关闭"));
        try
        {
            this.socket.end();
        }
        catch (error)
        {
            this.logger.debug("关闭会话时出错：%s", error instanceof Error ? error.message : String(error));
        }
    }
}

/**
 * 握手签名的原文。
 *
 * @param {string} challenge 发起挑战方的随机数
 * @param {Fingerprint} challenger 发起挑战方指纹
 * @param {Fingerprint} responder 回应方指纹
 * @returns {string} 待签名文本
 */
export function handshakePayload(challenge, challenger, responder)
{
    return `wg-hello:${challenge}:${challenger}:${responder}`;
}

/**
 * 把 error 消息变成 WgError。
 *
 * @param {WgMessage} message error 消息
 * @returns {WgError} 对应的错误
 */
export function errorFromMessage(message)
{
    const payload = /** @type {Record<string, unknown>} */ (message.payload);
    const code = typeof payload.code === "string" ? payload.code : ErrorCode.PROTOCOL_ERROR;
    const text = typeof payload.message === "string" ? payload.message : "对端返回了错误";
    return new WgError(code, text);
}

/**
 * 连接到一台设备并完成握手。
 *
 * @param {{ host: string, port: number }} endpoint 地址
 * @param {Object} options 选项
 * @param {SelfMaterial} options.self 本机身份材料
 * @param {DeviceCertificate} options.certificate 本机设备证书
 * @param {Fingerprint} [options.expectedFingerprint] 期望的对端指纹（已配对设备必填）
 * @param {Logger} options.logger 日志器
 * @param {number} [options.timeoutMs] 超时，默认 8 秒
 * @returns {Promise<Session>} 已完成握手的会话
 */
export async function connectSession(endpoint, options)
{
    const timeoutMs = options.timeoutMs ?? 8000;

    const socket = tls.connect(
        {
            host: endpoint.host,
            port: endpoint.port,
            ...createClientTlsOptions({ certificate: options.certificate })
        }
    );

    await waitForSecureConnect(socket, timeoutMs);

    const peer = readPeerCertificate(socket);
    if (peer === null)
    {
        socket.destroy();
        throw new WgError(ErrorCode.PAIRING_VERIFY_FAILED, "对端没有提供证书");
    }
    if (options.expectedFingerprint !== undefined && peer.fingerprint !== options.expectedFingerprint)
    {
        socket.destroy();
        throw new WgError(ErrorCode.PEER_IDENTITY_MISMATCH, `对端证书指纹 ${peer.fingerprint} 与期望不符`);
    }

    const session = new Session(
        {
            socket,
            logger: options.logger,
            self: options.self,
            peerFingerprint: peer.fingerprint,
            peerPublicKeyPem: peer.publicKeyPem
        }
    );

    try
    {
        await session.handshake({ timeoutMs });
    }
    catch (error)
    {
        await session.close();
        throw error;
    }

    return session;
}

/**
 * 启动 TLS 监听，接收其它设备发起的连接。
 *
 * @param {Object} options 监听参数
 * @param {number} options.port 端口
 * @param {string} options.host 监听地址（"0.0.0.0" 或 "::"）
 * @param {boolean} [options.ipv6Only] IPv6 监听时是否只接受 IPv6
 * @param {boolean} [options.allowExternal] 是否接受局域网之外的来源
 * @param {SelfMaterial} options.self 本机身份材料
 * @param {DeviceCertificate} options.certificate 本机设备证书
 * @param {Logger} options.logger 日志器
 * @param {(session: Session) => void | Promise<void>} options.onSession 完成握手的会话回调
 * @returns {Promise<{ port: number, host: string, close: () => Promise<void> }>} 监听句柄
 */
export async function listenSessions(options)
{
    const server = tls.createServer(createServerTlsOptions({ certificate: options.certificate }));

    server.on("connection", (rawSocket) =>
    {
        const remoteAddress = rawSocket.remoteAddress ?? "";
        if (!isAllowedSource(remoteAddress, options.allowExternal ?? false))
        {
            options.logger.warn("拒绝来自 %s 的连接（不在允许的局域网来源里）", remoteAddress);
            rawSocket.destroy();
        }
    });

    server.on("tlsClientError", (error) =>
    {
        options.logger.debug("TLS 握手失败：%s", error instanceof Error ? error.message : String(error));
    });

    server.on("secureConnection", (tlsSocket) =>
    {
        void (async () =>
        {
            const peer = readPeerCertificate(tlsSocket);
            if (peer === null)
            {
                tlsSocket.destroy();
                return;
            }

            const session = new Session(
                {
                    socket: tlsSocket,
                    logger: options.logger,
                    self: options.self,
                    peerFingerprint: peer.fingerprint,
                    peerPublicKeyPem: peer.publicKeyPem
                }
            );

            try
            {
                await session.handshake();
            }
            catch (error)
            {
                options.logger.warn("与 %s 的握手失败：%s", peer.fingerprint, error instanceof Error ? error.message : String(error));
                await session.close();
                return;
            }

            try
            {
                await options.onSession(session);
            }
            catch (error)
            {
                options.logger.warn("处理 %s 的请求时出错：%s", peer.fingerprint, error instanceof Error ? error.message : String(error));
                await session.close();
            }
        })();
    });

    await new Promise((resolve, reject) =>
    {
        server.once("error", reject);
        server.listen(
            {
                port: options.port,
                host: options.host,
                ipv6Only: options.ipv6Only === true
            },
            () =>
            {
                server.off("error", reject);
                resolve(undefined);
            }
        );
    });

    const address = server.address();
    const actualPort = typeof address === "object" && address !== null ? address.port : options.port;

    return {
        port: actualPort,
        host: options.host,
        close: () => new Promise((resolve) => server.close(() => resolve()))
    };
}

/**
 * 等 TLS 握手完成。
 *
 * @param {import("node:tls").TLSSocket} socket TLS 连接
 * @param {number} timeoutMs 超时毫秒
 * @returns {Promise<void>} 连接安全时 resolve
 */
function waitForSecureConnect(socket, timeoutMs)
{
    return new Promise((resolve, reject) =>
    {
        const timer = setTimeout(() =>
        {
            cleanup();
            socket.destroy();
            reject(new WgError(ErrorCode.PEER_UNREACHABLE, "连接超时"));
        }, timeoutMs);

        /** @returns {void} */
        const onSecure = () =>
        {
            cleanup();
            resolve();
        };
        /** @param {Error} error 错误 */
        const onError = (error) =>
        {
            cleanup();
            socket.destroy();
            reject(new WgError(ErrorCode.PEER_UNREACHABLE, `连接失败：${error.message}`, { cause: error }));
        };
        /** @returns {void} */
        const onClose = () =>
        {
            cleanup();
            reject(new WgError(ErrorCode.PEER_UNREACHABLE, "连接在握手前被关闭"));
        };
        /** @returns {void} */
        const cleanup = () =>
        {
            clearTimeout(timer);
            socket.off("secureConnect", onSecure);
            socket.off("error", onError);
            socket.off("close", onClose);
        };

        socket.on("secureConnect", onSecure);
        socket.on("error", onError);
        socket.on("close", onClose);
    });
}
