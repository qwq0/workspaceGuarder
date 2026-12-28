#!/usr/bin/env node
// @ts-check
/**
 * 命令行入口。
 *
 * 只做一件事：把 process.argv 交给 router，并把返回的退出码写回进程。
 * 所有实际的命令实现都在 cli/commands/*.js 里。
 */

import process from "node:process";
import { runCli } from "./router.js";

const exitCode = await runCli(process.argv.slice(2));
process.exitCode = exitCode;
