# 代码规范

这些约定是硬性的：改代码时要遵守，评审时也按这个看。

## 格式

| 规则 | 说明 |
| --- | --- |
| 缩进 | 4 个空格，不用 Tab |
| 左大括号 | 独占一行（Allman）：`function foo()` 换行后写 `{` |
| 例外 | **对象字面量**保持 `const x = {` 写在同一行（见下） |
| 字符串 | 一律双引号，不使用单引号；模板字符串用反引号 |
| 分号 | 语句结尾写分号 |
| 换行 | LF，文件末尾一个空行 |
| 行宽 | 尽量不超过 120 字符 |

对象字面量例外说明：

```js
// 代码块：左大括号独占一行
export function example()
{
    if (condition)
    {
        return 1;
    }
    return 0;
}

// 对象字面量：左大括号跟在赋值后（Allman 只约束代码块）
const defaults =
{
    port: 47811,
    enabled: true
};
```

> 说明：`const defaults =` 之后换行再写 `{`，这样既满足「左大括号独占一行」，
> 也不会让对象字面量和代码块混淆。数组元素多时同样换行书写。

## 模块

- 全部 ES 模块（`package.json` 里 `"type": "module"`）；
- 相对导入必须写**完整扩展名**：`import x from "./foo.js"`，不省略 `.js`；
- 不写 CommonJS，不用 `require`、`__dirname`、`module.exports`；
- 每个文件顶部写 `// @ts-check`，让编辑器与 `tsc` 一起检查；
- 一个文件一个主要职责，文件名用小驼峰（`workspaceRegistry.js`）。

> 包名说明：`package.json` 的 `name` 按项目要求写作 `workspaceGuarder`（含大写字母）。
> npm 对公开发布的新包不允许含大写，但本项目 `private: true`、不发布，本地使用不受影响；
> 目录名、文档里的项目名统一都用 `workspaceGuarder`。

## 类型与 JSDoc

- 类型用 JSDoc 写在 `.js` 里，不引入 TypeScript 源码、不写 `.d.ts`；
- 跨模块共享的类型集中写在 `src/types.js`（`@typedef`），模块内部私有类型写在各自文件；
- 引用别的文件的类型用 `import("./types.js").DeviceIdentity` 这种写法；
- 每个导出函数都要有：用途说明（中文）、`@param`、`@returns`、需要时的 `@throws`；
- 复杂对象用 `@typedef {Object}` 定义，不要用 `@type {any}` 逃避（确实需要时写注释说明原因）；
- 不要在注释里写带 `@` 的示例代码（会被类型检查当成真实声明——`src/types.js` 里踩过）。

## 命名

| 对象 | 风格 | 示例 |
| --- | --- | --- |
| 文件 | 小驼峰 | `channelService.js` |
| 类 | 大驼峰 | `ChannelService` |
| 函数/变量 | 小驼峰 | `computeFingerprint` |
| 常量 | 全大写蛇形 | `MAX_MESSAGE_BYTES` |
| 类型（typedef） | 大驼峰 | `DeviceDescriptor` |
| 错误码 | `WG_` 前缀 + 全大写蛇形 | `WG_NO_PEER_HAS_REPO` |
| 布尔变量 | `is/has/can` 开头 | `isPaired`、`isServiceRunning` |

## 错误处理

- 预期内的失败一律 `throw new WgError(ErrorCode.X, "中文说明", { cause, extra })`；
- 只 catch 自己知道怎么处理的错误，其余往上抛，不在底层吞掉；
- 错误信息给用户看，写中文；错误码稳定，用来做分支；
- 不要用 `console.log`：日志走 `logger`，结果走 `process.stdout.write`。

## 注释与文档

- 注释解释**为什么**，不复述代码；
- 每个模块顶部写一段模块说明：这个模块负责什么、数据存在哪、当前状态（骨架/已实现）；
- 骨架里的方法写清楚**将来要做什么**（这是后续实现的说明书）；
- 改了行为就改文档：`doc/` 下对应主题的 `.md` 与代码里的 JSDoc 要同步。

## 测试

- 用 Node 自带的 `node:test` + `node:assert/strict`，不引第三方测试框架；
- 用例放 `test/<主题>.test.js`（`npm test` 等价于 `node --test`）；
- 能测纯函数就测纯函数；需要网络的（mDNS）不测，回环（TLS / IPC / ServiceHost）可以测；
- 测试文件也过 `tsc`（`jsconfig.json` 的 include 里有 `test/**/*.js`）。

## 依赖

- 运行时依赖只允许必要的最小集合（当前只有 `bonjour-service`）；
- 开发依赖：`typescript`、`@types/node`（只用于 `npm run typecheck`）；
- **不引入 ESLint / Prettier 等 lint 工具**：格式靠约定与本文件，类型靠 JSDoc + tsc。

## 提交前自检

```bash
npm run typecheck          # 类型检查必须通过
node ./src/cli/main.js --help
```

- [ ] 4 空格、左大括号独占一行、双引号、分号、ES 模块
- [ ] 新增导出有 JSDoc，有 `@param` / `@returns`
- [ ] 新的错误用 `ErrorCode` 里的常量，没有硬编码字符串
- [ ] 新增/修改的行为在 `doc/` 里有对应描述
- [ ] 没有引入新的运行时依赖（除非有充分理由）
