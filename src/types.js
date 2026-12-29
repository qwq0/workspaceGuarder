// @ts-check
/**
 * workspaceGuarder 的集中类型定义。
 *
 * 本文件不包含运行时代码，只存放 JSDoc 的 typedef 声明，供其它模块用
 * `import("./types.js").DeviceIdentity` 这样的方式引用。
 *
 * 约定：所有跨模块共享的数据结构都定义在这里，模块内部私有的结构定义在各自文件里。
 * 注意：本文件里不要在注释中写带 @ 标签的示例，否则类型检查会把示例也当成真实声明。
 */

/**
 * 设备指纹，格式化后的字符串，形如 `WG-7K2M4-QXA9R-3TFVE-8NZBD`。
 * 指纹由设备公钥派生，不可更改，用于识别设备。
 *
 * @typedef {string} Fingerprint
 */

/**
 * 本机身份。生成一次后写入 identity.json 与 private.key.pem。
 *
 * @typedef {Object} DeviceIdentity
 * @property {Fingerprint} fingerprint 由公钥派生的指纹
 * @property {string} publicKey 公钥，PEM 编码（SPKI）
 * @property {string} deviceId mDNS 实例名中使用的短标识（随机 8 位十六进制）
 * @property {string} createdAt 生成时间，ISO 8601
 */

/**
 * 已配对的设备。写入 peers.json。
 *
 * @typedef {Object} PairedDevice
 * @property {Fingerprint} fingerprint 对端指纹
 * @property {string} publicKey 对端公钥，PEM 编码（SPKI）
 * @property {string} alias 用户给对端起的名字，默认为对端上报的别名
 * @property {string} pairedAt 配对完成时间，ISO 8601
 * @property {string} [lastSeenAt] 最后一次发现（mDNS 或握手）的时间，ISO 8601
 * @property {string} [lastHost] 最后一次看到的主机名或地址
 * @property {number} [lastPort] 最后一次看到的服务端口
 */

/**
 * 本机托管的一个 Git 仓库工作区。
 * 项目只代它执行 git 命令，不会直接读写工作区内的文件。
 *
 * @typedef {Object} HostedWorkspace
 * @property {string} repoName 仓库的对外名称，pull/push 请求按它匹配
 * @property {string} path 仓库工作区的绝对路径
 * @property {string} addedAt 加入托管列表的时间，ISO 8601
 * @property {string} [description] 用户填写的备注
 * @property {string} [remoteUrl] 仓库 origin 的地址（仅用于展示，可为空）
 */

/**
 * 通过 mDNS 发现到的一台设备。
 *
 * @typedef {Object} DeviceDescriptor
 * @property {Fingerprint} fingerprint 设备指纹（由 mDNS TXT 记录携带）
 * @property {string} instanceName mDNS 服务实例名
 * @property {string} alias 设备自报的别名
 * @property {string} host 主机名或地址
 * @property {number} port 服务端口
 * @property {string} protocolVersion 对端协议版本
 * @property {number} seenAt 最后一次发现的时间戳（毫秒）
 * @property {boolean} paired 是否已经和本机配对
 */

/**
 * 只读通道授权记录。通道只允许 upload-pack（git fetch/pull 一侧），
 * 不允许 receive-pack，也就是说拿到通道的一方无法写入。
 *
 * @typedef {Object} ChannelGrant
 * @property {string} token 一次性访问令牌
 * @property {string} repoName 被开放的仓库名
 * @property {"read-only"} mode 通道模式，当前只有只读
 * @property {Fingerprint} peerFingerprint 通道面向的对端指纹
 * @property {string} url 本机回环上的 Git 访问地址，如 http://127.0.0.1:47811/ch/<token>
 * @property {number} issuedAt 签发时间戳（毫秒）
 * @property {number} expiresAt 过期时间戳（毫秒）
 */

/**
 * pull / push 时的一个候选对端。
 *
 * @typedef {Object} SyncCandidate
 * @property {Fingerprint} fingerprint 候选设备指纹
 * @property {string} alias 候选设备别名
 * @property {string} repoName 对端声明托管的仓库名
 * @property {string} host 候选设备地址
 * @property {number} port 候选设备端口
 */

/**
 * 候选筛选结果：0 个报错，1 个自动选中，多个要求用户选择。
 *
 * @typedef {Object} CandidateResolution
 * @property {"none" | "single" | "ambiguous"} status none 表示没有候选，ambiguous 表示需要用户选择
 * @property {SyncCandidate[]} candidates 全部候选
 * @property {SyncCandidate | null} selected 已确定的对端（仅 single 时非空）
 */

/**
 * 设备级配置，写入 config.json。缺省值见 core/config.js 的 DEFAULT_CONFIG。
 *
 * @typedef {Object} AppConfig
 * @property {string} deviceAlias 设备别名，默认取主机名
 * @property {number} listenPort 本机监听端口（mDNS 上报的端口）
 * @property {boolean} serviceEnabled 常驻服务开关（false 时不启动也不自动拉起）
 * @property {boolean} listenIpv4 是否监听 IPv4（默认 true）
 * @property {boolean} listenIpv6 是否监听 IPv6（默认 true）
 * @property {boolean} allowExternal 是否接受局域网之外的连接（默认 false，只收局域网）
 * @property {boolean} mdnsEnabled 是否启用 mDNS 广播与浏览
 * @property {string} mdnsServiceType mDNS 服务类型
 * @property {string} protocolVersion 协议版本号
 * @property {number} channelTtlSeconds 只读通道的存活秒数
 * @property {import("./core/logger.js").LogLevel} logLevel 日志级别
 */

/**
 * 数据目录里各文件的绝对路径。
 *
 * @typedef {Object} AppPaths
 * @property {string} home 数据目录根，默认 ~/.workspaceguarder
 * @property {string} configFile 配置：<home>/config.json
 * @property {string} identityFile 身份：<home>/identity.json
 * @property {string} privateKeyFile 私钥：<home>/private.key.pem
 * @property {string} peersFile 已配对设备：<home>/peers.json
 * @property {string} workspacesFile 托管列表：<home>/workspaces.json
 * @property {string} runtimeDir 运行期临时文件目录：<home>/run
 */

/**
 * 需要用户在终端补充的信息（两阶段交互）。
 * 命令返回它 → CLI 提问 → 把答案放进 ServiceRequest.answers 再发一次同样的请求。
 *
 * @typedef {Object} CommandNeeds
 * @property {string} id 答案的键名（命令自己定义，例如 "target" / "peerHash" / "accept"）
 * @property {"text" | "confirm" | "choose"} kind 提问类型
 * @property {string} message 问题文本
 * @property {string[]} [options] kind 为 choose 时的选项文本（答案是选中的下标）
 */

/**
 * 一条命令请求。CLI 把 argv 解析成这个结构；IPC 就是把同样的结构序列化后发给常驻服务。
 *
 * @typedef {Object} ServiceRequest
 * @property {string} command 命令名（与 cli/commands 里的 name 一致）
 * @property {string[]} args 位置参数
 * @property {Record<string, unknown>} [options] 选项（--json、--branch、--home 等）
 * @property {Record<string, unknown>} [answers] 两阶段交互里用户已经给出的答案
 */

/**
 * 一次命令执行的结果。
 *
 * 同一个结构在三种地方流转：command.run() 的返回值、dispatch() 的返回值、
 * 常驻服务通过 IPC 发回的响应。CLI 负责渲染：lines 打到 stdout，data 在 --json 时输出，
 * error 打到 stderr。
 *
 * @typedef {Object} CommandResult
 * @property {number} exitCode 退出码（0 成功；1 业务失败；2 用法错误；3 未实现）
 * @property {string[]} [lines] 要打印到 stdout 的文本行
 * @property {unknown} [data] 结构化结果（--json 时输出）
 * @property {{ code: string, message: string, extra?: Record<string, unknown> }} [error] 失败详情
 * @property {CommandNeeds} [needs] 还需要用户回答一个问题（CLI 提问后带答案重发）
 */

/**
 * 注册系统后台服务时需要的路径信息（写进 systemd unit / launchd plist / 计划任务）。
 *
 * @typedef {Object} SystemServiceRequest
 * @property {string} nodePath node 可执行文件的绝对路径
 * @property {string} entryPath wguard 入口脚本的绝对路径（src/cli/main.js）
 * @property {string} home 数据目录的绝对路径（作为 --home 传给 serve）
 */

/**
 * 常驻服务的实时状态（`wguard status` 展示用）。
 * 只有三样：忙不忙、正在请求哪个项目、最近一次请求。
 *
 * @typedef {Object} ServiceStatus
 * @property {boolean} busy 是否有请求正在处理（同一时刻只允许一个）
 * @property {string | null} currentRepo 正在处理的仓库名；空闲时为 null
 * @property {{ command: string, repoName: string | null, at: number } | null} lastRequest 最近一次完成的请求
 */

/**
 * 装配好的应用上下文：配置、路径、日志以及所有服务实例。
 * 由 core/context.js 的 createAppContext() 构造。
 *
 * @typedef {Object} AppContext
 * @property {AppConfig} config 配置
 * @property {AppPaths} paths 数据目录路径
 * @property {import("./core/logger.js").Logger} logger 日志器
 * @property {import("./identity/identityService.js").IdentityService} identity 身份服务
 * @property {import("./discovery/peerRegistry.js").PeerRegistry} registry 已知设备注册表
 * @property {import("./discovery/discoveryService.js").DiscoveryService} discovery 发现服务
 * @property {import("./pairing/pairingService.js").PairingService} pairing 配对服务
 * @property {import("./repos/workspaceRegistry.js").WorkspaceRegistry} repos 托管仓库注册表
 * @property {import("./transport/channelService.js").ChannelService} channels 只读通道服务
 * @property {import("./sync/pullService.js").PullService} pull pull 服务
 * @property {import("./sync/pushService.js").PushService} push push 服务
 * @property {import("./service/serviceHost.js").ServiceHost | null} service 常驻服务（只在常驻进程里有值）
 */
