/**
 * test-no-subagents.mjs — 结构性回归断言
 *
 * Run: node tests/test-no-subagents.mjs
 *
 * 覆盖：
 *   1. 子代理基础设施已删除
 *   2. dev 命令：4 个命令、参数即任务、意图识别复用 pre-check、读取 prompt-check 技能、不再绑定 Grill/PRD
 *   3. 自动审查拦截扩展 review-detect.ts 已彻底移除
 *   4. git 命令直接执行，不再委派给子代理
 *   5. /grill 与 /prd 是独立命令
 *   6. UI 组件与输出目录约定
 *   7. /dev-pre-check 意图校验（confirmIntent、读取技能指导）
 *   8. notify 调用使用合法类型（info / warning / error）
 *   9. 当前版本的 RELEASE 说明覆盖该版本区间内的全部 commit
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ── Helpers ──────────────────────────────────────────────────

let pass = 0;
let fail = 0;

function assert(condition, msg) {
	if (condition) {
		pass++;
		console.log(`  ✅ ${msg}`);
	} else {
		fail++;
		console.error(`  ❌ ${msg}`);
	}
}

function assertNotExists(rel, msg) {
	assert(!fs.existsSync(path.resolve(ROOT, rel)), msg);
}

function assertExists(rel, msg) {
	assert(fs.existsSync(path.resolve(ROOT, rel)), msg);
}

function assertIncludes(rel, substr, msg) {
	const src = fs.readFileSync(path.resolve(ROOT, rel), "utf-8");
	assert(src.includes(substr), msg);
}

function assertNotIncludes(rel, substr, msg) {
	const src = fs.readFileSync(path.resolve(ROOT, rel), "utf-8");
	assert(!src.includes(substr), msg);
}

// ═══════════════════════════════════════════════════════════════
//  1. 子代理基础设施已删除
// ═══════════════════════════════════════════════════════════════

console.log("📋 子代理基础设施\n");

assertNotExists("extensions/sub-agents.ts", "extensions/sub-agents.ts 已删除");
assertNotExists("extensions/workflow-engine.ts", "extensions/workflow-engine.ts 已删除");
assertExists("extensions/session-utils.ts", "extensions/session-utils.ts 提供共享的等待/会话工具");
assertNotExists("agents/", "agents/ 目录已删除");
assertNotExists(".doc/AGENT-FRONTMATTER-REFERENCE.md", "AGENT-FRONTMATTER-REFERENCE.md 已删除");

// ═══════════════════════════════════════════════════════════════
//  2. dev 命令：4 个命令，参数即任务，意图识别复用 pre-check
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 dev-prompts.ts\n");

assertNotIncludes("extensions/dev-prompts.ts", "./sub-agents", "不再引入 sub-agents");
assertNotIncludes("extensions/dev-prompts.ts", "./workflow-engine", "不再引入 workflow-engine");
assertNotIncludes("extensions/dev-prompts.ts", "./grill-me-agent", "不再绑定 Grill/PRD 运行时");
assertNotIncludes("extensions/dev-prompts.ts", "runGrillPhase", "不再触发 Grill 追问");
assertNotIncludes("extensions/dev-prompts.ts", "runPRDPhase", "不再触发 PRD 生成");
assertNotIncludes("extensions/dev-prompts.ts", "WizardQuestion", "向导式提问已移除");
assertIncludes("extensions/dev-prompts.ts", 'from "./pre-check"', "意图识别复用 pre-check");
assertIncludes("extensions/dev-prompts.ts", "confirmIntent(", "调用 pre-check 导出的共享意图确认循环");
assertIncludes("extensions/dev-prompts.ts", "uiTaskArg(ctx, args", "任务原文来自命令参数，缺省才弹输入框");
assertIncludes("extensions/dev-prompts.ts", "detectProjectDefaults", "默认验收标准来自项目探测");
assertIncludes("extensions/dev-prompts.ts", "defaultAcceptanceItems", "默认验收标准按条目生成");
assertIncludes("extensions/dev-prompts.ts", "## 身份与职责", "提示词包含身份与职责段");
assertIncludes("extensions/dev-prompts.ts", "## 已确认的任务意图", "提示词携带已确认的意图");
assertIncludes("extensions/dev-prompts.ts", "## 验收标准", "提示词包含默认验收标准段");
assertIncludes("extensions/dev-prompts.ts", "readBundledSkill(\"task-report-generator\")", "执行提示词读取交付报告技能");
assertIncludes("extensions/dev-prompts.ts", "pi.sendUserMessage(prompt", "组装后的提示词直接发送给当前代理");

for (const cmd of ["dev-feat", "dev-fix", "dev-refactor", "dev-test"]) {
	assertIncludes("extensions/dev-prompts.ts", `registerDev(pi, "${cmd}"`, `注册 /${cmd}`);
}

for (const cmd of ["dev-doc", "dev-perf", "dev-style", "dev-security", "dev-chore", "dev-explain", "dev-compare"]) {
	assertNotIncludes("extensions/dev-prompts.ts", `"${cmd}"`, `/${cmd} 已移除`);
}

// ═══════════════════════════════════════════════════════════════
//  3. 自动审查拦截扩展 review-detect.ts 已移除
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 review-detect.ts\n");

assertNotExists("extensions/review-detect.ts", "已移除自动审查意图拦截扩展 review-detect.ts");

// ═══════════════════════════════════════════════════════════════
//  4. Git 命令直接执行，不再委派给子代理
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 git-commands.ts\n");

assertNotIncludes("extensions/git-commands.ts", "./sub-agents", "不再引入 sub-agents");
assertNotIncludes("extensions/git-commands.ts", "spawnSubagent", "不再 spawn 子进程");
assertIncludes("extensions/git-commands.ts", "分批提交", "空消息时交由主代理分批提交");
assertIncludes("extensions/git-commands.ts", "pi.exec(\"git\"", "通过 pi.exec 直接执行 git");
assertIncludes("extensions/git-commands.ts", "git-commit", "保留 /git-commit 命令");
assertIncludes("extensions/git-commands.ts", "git-push", "保留 /git-push 命令");
assertIncludes("extensions/git-commands.ts", "git-commit-push", "保留 /git-commit-push 命令");

// ═══════════════════════════════════════════════════════════════
//  5. Grill / PRD 是独立命令，运行在当前代理中
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 grill-me-agent.ts\n");

assertNotIncludes("extensions/grill-me-agent.ts", "./sub-agents", "不再引入 sub-agents");
assertNotIncludes("extensions/grill-me-agent.ts", "spawnSubagent", "不再 spawn 子进程");
assertNotIncludes("extensions/grill-me-agent.ts", "recoverFromBackup", "断点恢复随向导一并移除");
assertIncludes("extensions/grill-me-agent.ts", 'registerCommand("grill"', "注册独立 /grill 命令");
assertIncludes("extensions/grill-me-agent.ts", 'registerCommand("prd"', "注册独立 /prd 命令");
assertIncludes("extensions/grill-me-agent.ts", "pollFor", "轮询等待当前代理产物后读取结果");
assertIncludes("extensions/grill-me-agent.ts", "GRILL_ANSWERS_DIRNAME = \"answers\"", "保留 answers 子目录");
assertIncludes("extensions/grill-me-agent.ts", "GRILL_QUESTIONS_DIRNAME = \"questions\"", "保留 questions 子目录");

// ═══════════════════════════════════════════════════════════════
//  6. UI 组件与输出目录约定
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 输出目录与 UI 组件\n");

const reviewSkill = fs.readFileSync(path.resolve(ROOT, "skills/review-html/SKILL.md"), "utf-8");
assert(reviewSkill.includes(".pi-dev-output/pi-review/html/"), "review-html 仍写入 pi-review/html/");

assertIncludes("extensions/session-utils.ts", "detectProjectDefaults", "项目探测（语言/测试/lint/pre-commit/CI）");
assertIncludes("extensions/session-utils.ts", "defaultAcceptanceItems", "生成默认验收标准条目");
assertIncludes("extensions/ui-helpers.ts", "export function uiSelect", "保留 uiSelect");
assertIncludes("extensions/ui-helpers.ts", "export function uiConfirm", "保留 uiConfirm");
assertIncludes("extensions/ui-helpers.ts", "export function uiInput", "保留 uiInput");
assertIncludes("extensions/ui-helpers.ts", "export async function uiTaskArg", "命令参数与输入框二选一取任务文本");
assertIncludes("extensions/ui-helpers.ts", "export type SelectChoice", "uiSelect 支持带说明的选项");
assertNotIncludes("extensions/ui-helpers.ts", "updateWorkflowWidget", "移除工作流 widget");
assertNotIncludes("extensions/ui-helpers.ts", "sendWorkflowResult", "移除工作流结果消息");
assertNotIncludes("extensions/ui-helpers.ts", "WorkflowStepWidgetState", "移除工作流状态类型");

// ═══════════════════════════════════════════════════════════════
//  7. /dev-pre-check 独立意图校验扩展
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 pre-check.ts\n");

assertExists("extensions/pre-check.ts", "提供独立的 pre-check 扩展");
assertIncludes("extensions/pre-check.ts", 'registerCommand("dev-pre-check"', "注册 /dev-pre-check 命令");
assertIncludes("extensions/pre-check.ts", "export async function confirmIntent", "导出共享的意图确认循环");
assertIncludes("extensions/pre-check.ts", "export function readBundledSkill", "提供共享的技能读取入口");
assertIncludes("extensions/pre-check.ts", "readBundledSkill(\"prompt-check\")", "复述提示词读取 prompt-check 技能");
assertIncludes("extensions/pre-check.ts", "readBundledSkill(\"sol-decision-council\")", "太阳议会阶段读取 sol-decision-council 技能");
assertIncludes("extensions/pre-check.ts", "readBundledSkill(\"commander-pua-booster\")", "激励版包装阶段读取 commander-pua-booster 技能");
assertIncludes("extensions/pre-check.ts", "readBundledSkill(\"task-report-generator\")", "执行阶段读取交付报告技能");
assertIncludes("extensions/pre-check.ts", "display: false", "技能全文通过隐藏消息（display: false）送达模型");
assertIncludes("extensions/pre-check.ts", "buildHiddenSkillGuard", "隐藏式技能提示词附加主题相关性与防篡改自检声明");
assertIncludes("extensions/pre-check.ts", "ctx.newSession(", "激励版支持原地开启新会话");
assertIncludes("extensions/pre-check.ts", "OPT_COUNCIL_YES", "支持可选举行太阳议会");
assertIncludes("extensions/pre-check.ts", "OPT_MODE_BOOSTED", "支持普通版与激励版执行模式选择");
assertIncludes("extensions/pre-check.ts", "[SOL-COUNCIL:APPROVED]", "太阳议会模式识别确认开工标记");
assertIncludes("extensions/pre-check.ts", "[SOL-COUNCIL:SAVED]", "太阳议会模式识别仅保存方案标记");
assertIncludes("extensions/pre-check.ts", "[SOL-COUNCIL:CANCELLED]", "太阳议会模式识别取消标记");
assertIncludes("extensions/pre-check.ts", "由命令界面负责", "技能第 6 步的确认由命令界面代管");
assertIncludes("extensions/pre-check.ts", "[pre-check] 任务意图校验：只复述，不执行", "意图校验提示词声明只复述不执行");
assertIncludes("extensions/pre-check.ts", "pi.sendUserMessage(buildExecutionPrompt", "确认通过后才发送执行提示词");
assertIncludes("extensions/pre-check.ts", "buildExecutionPrompt(originalPrompt: string, intent: string)", "执行提示词携带已确认的意图复述");
assertIncludes("extensions/pre-check.ts", "ctx.isIdle()", "以代理空闲作为复述完成信号之一");
assertIncludes("extensions/pre-check.ts", "是 + 补充 — 补充说明后直接开工（不重新复述）", "确认环节提供「补充后直接开工」选项");
assertIncludes("extensions/pre-check.ts", "否 — 意图不正确，我要补充说明后重新分析", "保留「补充后重新复述」选项");
assertIncludes("extensions/pre-check.ts", "### 用户补充（已确认，直接采纳，不需重新复述）", "补充内容并入已确认意图");
assertNotIncludes("extensions/pre-check.ts", "activateDevAsk", "意图校验不再临时激活 dev_ask");
assertNotIncludes("extensions/pre-check.ts", "setActiveTools", "意图校验不修改默认工具列表");
assertIncludes("extensions/pre-check.ts", "addAutocompleteProvider", "包一层补全 provider 做命令提权");
assertIncludes(
	"extensions/pre-check.ts",
	'PRIORITY_COMMANDS = ["dev-pre-check", "perf-deep-optimize"]',
	"优先命令按 /dev-pre-check → /perf-deep-optimize 排序",
);
assertIncludes("extensions/pre-check.ts", "PRE_CHECK_MAX_WAIT_MS", "忙碌期间延长等待但有绝对上限");
assertIncludes("extensions/pre-check.ts", "const PRE_CHECK_MAX_WAIT_MS = 30 * 60_000", "复述环节绝对上限为 30 分钟");
assertIncludes("extensions/pre-check.ts", "const PRE_CHECK_TIMEOUT_MS = 20 * 60_000", "空闲阶段等待上限为 20 分钟");
assertIncludes("extensions/pre-check.ts", "setTimeout(resolve, 500)", "意图识别轮询间隔为 500ms");
assertIncludes("extensions/session-utils.ts", "intervalMs = 500", "pollFor 默认轮询间隔为 500ms");
assertIncludes("extensions/pre-check.ts", "export async function waitForRestatement", "改用可感知忙碌状态的等待循环并导出供复用");
assertNotIncludes("extensions/pre-check.ts", "import { pollFor", "不再用 pollFor 的绝对超时等复述");
assertNotIncludes("extensions/pre-check.ts", "./dev-prompts", "不依赖 /dev-* 命令实现");
assertNotIncludes("extensions/pre-check.ts", "./grill-me-agent", "不依赖 Grill/PRD 运行时");
assertNotIncludes("extensions/dev-prompts.ts", "dev-pre-check", "dev-prompts 不注册覆盖 pre-check 的命令");

// ═══════════════════════════════════════════════════════════════
//  7.2 /perf-deep-optimize 深度性能优化命令扩展
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 perf-deep-optimize.ts\n");

assertExists("extensions/perf-deep-optimize.ts", "提供独立的 perf-deep-optimize 扩展");
assertIncludes("extensions/perf-deep-optimize.ts", 'registerCommand("perf-deep-optimize"', "注册 /perf-deep-optimize 命令");
assertIncludes("extensions/perf-deep-optimize.ts", 'from "./dev-ask"', "本地直接复用 dev-ask 问卷引擎询问前置 2 题");
assertIncludes("extensions/perf-deep-optimize.ts", "runQuestionnaire(ctx, PERF_PRE_QUESTIONS)", "触发命令时先本地弹窗收集优化取向与改动深度");
assertIncludes("extensions/perf-deep-optimize.ts", 'from "./pre-check"', "复用 pre-check 的技能读取与等待循环");
assertIncludes("extensions/perf-deep-optimize.ts", 'readBundledSkill("deep-optimize")', "执行阶段读取 deep-optimize 技能");
assertIncludes("extensions/perf-deep-optimize.ts", 'readBundledSkill("task-report-generator")', "执行阶段读取 task-report-generator 技能");
assertIncludes("extensions/perf-deep-optimize.ts", "[PERF-OPT:APPROVED]", "准备阶段识别确认开工标记");
assertIncludes("extensions/perf-deep-optimize.ts", "[PERF-OPT:CANCELLED]", "准备阶段识别取消标记");
assertIncludes("extensions/perf-deep-optimize.ts", "优化取向", "第 1 步询问优化取向");
assertIncludes("extensions/perf-deep-optimize.ts", "改动深度", "第 1 步询问改动深度");
assertIncludes("extensions/perf-deep-optimize.ts", "遵守原逻辑", "第 3 步按源码发现询问特殊业务约束");
assertIncludes("extensions/perf-deep-optimize.ts", "允许突破限制", "第 3 步支持选择允许突破限制");
assertIncludes("README.md", "## 深度性能优化（/perf-deep-optimize）", "README 介绍 /perf-deep-optimize 命令");

// ═══════════════════════════════════════════════════════════════
//  7.5 dev_ask 默认可用的提问工具
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 dev-ask.ts\n");

assertExists("extensions/dev-ask.ts", "提供默认可用的 dev_ask 提问工具");
assertIncludes("extensions/dev-ask.ts", 'export const DEV_ASK_TOOL_NAME = "dev_ask"', "工具名为 dev_ask");
assertNotIncludes("extensions/dev-ask.ts", "activateDevAsk", "移除临时激活/还原工具列表的入口");
assertIncludes("extensions/dev-ask.ts", 'exposure: "model-only"', "dev_ask 只对模型声明、不被其他工具调用");
assertIncludes("extensions/dev-ask.ts", "defaultActive: true", "dev_ask 默认激活");
assertIncludes("extensions/dev-ask.ts", "maxItems: MAX_OPTIONS", "限制每题选项数量");
assertIncludes("extensions/dev-ask.ts", "minItems: MIN_OPTIONS", "每题最少选项数");
assertIncludes("extensions/dev-ask.ts", "CUSTOM_CHOICE", "每题附自定义输入入口");
assertIncludes("extensions/dev-ask.ts", "BACK_OPTION_TEXT", "复用 ui-helpers 的「返回上一步」");
assertNotIncludes("extensions/dev-ask.ts", "ask_user_question", "不依赖第三方 ask_user_question 插件");
assertNotIncludes("extensions/dev-ask.ts", "typebox", "用 pi-ai 重导出的 Type，不直接依赖 typebox");

console.log("\n📋 技能与使用文档\n");

assertNotExists("skills/grill-with-docs/", "移除旧文档同步技能");
assertExists("skills/prompt-check/SKILL.md", "提供 prompt-check 技能");
assertIncludes("skills/prompt-check/SKILL.md", "## 流程", "prompt-check 包含 7 步流程");
assertIncludes("skills/prompt-check/SKILL.md", "只分析不执行", "prompt-check 明确只分析不执行");
assertIncludes("skills/prompt-check/SKILL.md", "## 已核实的现状(相关文件)", "prompt-check 使用固定复述格式");
assertIncludes("skills/prompt-check/SKILL.md", "ask", "prompt-check 说明使用提问工具");
assertExists("skills/task-report-generator/SKILL.md", "提供 task-report-generator 技能");
assertIncludes("skills/task-report-generator/SKILL.md", "## 最终报告", "task-report-generator 提供最终报告模板");
assertIncludes("skills/task-report-generator/SKILL.md", "✅ **已完成且已验证**", "报告区分已验证与未验证项");
assertIncludes("skills/task-report-generator/SKILL.md", "重述与预测", "报告包含重述与预测部分");
assertExists("skills/sol-decision-council/SKILL.md", "提供 sol-decision-council 技能");
assertIncludes("skills/sol-decision-council/SKILL.md", "太阳议会", "sol-decision-council 定义太阳议会流程");
assertIncludes("skills/sol-decision-council/SKILL.md", "终版执行蓝图", "sol-decision-council 要求终版蓝图签署");
assertExists("skills/project-audit-review/SKILL.md", "提供 project-audit-review 技能");
assertNotExists("skills/grilling/", "移除 grilling 技能");
assertNotExists("skills/karpathy-guidelines/", "移除 karpathy-guidelines 技能");
assertNotExists("skills/to-prd/", "移除 to-prd 技能");
assertExists("skills/blackbox-test/SKILL.md", "提供 blackbox-test 技能");
assertExists("skills/commander-pua-booster/SKILL.md", "提供 commander-pua-booster 技能");
assertExists("skills/deep-optimize/SKILL.md", "提供 deep-optimize 技能");
assertExists("skills/issue-to-pr/SKILL.md", "提供 issue-to-pr 技能");
assertExists("skills/pr-review-merge/SKILL.md", "提供 pr-review-merge 技能");
assertExists("skills/project-feature-discovery/SKILL.md", "提供 project-feature-discovery 技能");

const skillDirs = fs
	.readdirSync(path.resolve(ROOT, "skills"), { withFileTypes: true })
	.filter((entry) => entry.isDirectory());
for (const dir of skillDirs) {
	const skillFile = path.join("skills", dir.name, "SKILL.md");
	assertExists(skillFile, `${dir.name} 包含 SKILL.md`);
	const source = fs.readFileSync(path.resolve(ROOT, skillFile), "utf-8");
	const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	assert(Boolean(frontmatter), `${dir.name} frontmatter 可解析`);
	const name = frontmatter?.[1].match(/^name:\s*(.+)$/m)?.[1]?.trim();
	const description = frontmatter?.[1].match(/^description:\s*(.+)$/m)?.[1]?.trim();
	assert(name === dir.name, `${dir.name} 的 name 与目录名一致`);
	assert(
		Boolean(name) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) && name.length <= 64,
		`${dir.name} 的 name 符合 Agent Skills 规范`,
	);
	assert(Boolean(description) && description.length <= 1024, `${dir.name} 的 description 非空且不超过 1024 字符`);
}

assertNotIncludes("README.md", "grill-with-docs", "README 不再介绍已删除技能");
assertNotIncludes("README.md", "to-prd", "README 不再介绍 to-prd");
assertNotIncludes("README.md", "karpathy-guidelines", "README 不再介绍 karpathy-guidelines");
assertIncludes("README.md", "**blackbox-test**", "README 收录 blackbox-test");
assertIncludes("README.md", "**commander-pua-booster**", "README 收录 commander-pua-booster");
assertIncludes("README.md", "**deep-optimize**", "README 收录 deep-optimize");
assertIncludes("README.md", "**issue-to-pr**", "README 收录 issue-to-pr");
assertIncludes("README.md", "**pr-review-merge**", "README 收录 pr-review-merge");
assertIncludes("README.md", "**project-feature-discovery**", "README 收录 project-feature-discovery");
assertIncludes("README.md", "**sol-decision-council**", "README 收录 sol-decision-council");
assertIncludes("README.md", "[rpiv-ask-user-question](https://github.com/juicesharp/rpiv-ask-user-question)", "README 链接问卷设计参考来源");
assertNotIncludes("README.md", "pi install npm:@juicesharp/rpiv-ask-user-question", "README 不再推荐额外安装问卷插件");
assertIncludes("README.md", "### 致谢", "README 包含来源致谢");

console.log("\n📋 全局规则\n");

assertIncludes("prompts/APPEND_SYSTEM.md", "## 3. 执行流程", "全局规则包含执行流程");
assertIncludes("prompts/APPEND_SYSTEM.md", "阅读 → 编写 → 审查 → 自审 → 检验 → 验证 → 最终", "工作过程给出完整步骤顺序");
assertIncludes("prompts/APPEND_SYSTEM.md", "优先用简表说明同一操作或输入在修改前后的可观察差异", "最终总结推荐用表格对比前后表现");
assertIncludes("prompts/APPEND_SYSTEM.md", "**自我 Review**：一句话说明是否符合需求及遗留风险", "最终总结要求先给自我 review 结论");

// ═══════════════════════════════════════════════════════════════
//  8. notify 调用使用合法类型
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 notify 类型\n");

const NOTIFY_TYPES = ["info", "warning", "error"];
const badNotify = [];
for (const file of fs.readdirSync(path.resolve(ROOT, "extensions"))) {
	if (!file.endsWith(".ts")) continue;
	const lines = fs.readFileSync(path.resolve(ROOT, "extensions", file), "utf-8").split("\n");
	for (const line of lines) {
		const matched = line.match(/\.notify\(.*,\s*"([^"]+)"\s*\)/);
		if (matched && !NOTIFY_TYPES.includes(matched[1])) badNotify.push(`${file} → ${matched[1]}`);
	}
}
assert(
	badNotify.length === 0,
	badNotify.length === 0 ? "所有 notify 调用使用合法类型（info / warning / error）" : `非法 notify 类型: ${badNotify.join(", ")}`,
);

// ═══════════════════════════════════════════════════════════════
//  9. 版本说明覆盖该版本全部 commit
// ═══════════════════════════════════════════════════════════════

console.log("\n📋 版本说明\n");

function git(args) {
	return execFileSync("git", args, { cwd: ROOT, encoding: "utf-8" }).trim();
}

const version = JSON.parse(fs.readFileSync(path.resolve(ROOT, "package.json"), "utf-8")).version;
const releaseDoc = `.version/RELEASE-v${version}.md`;
assertExists(releaseDoc, `存在 ${releaseDoc}`);

const docText = fs.readFileSync(path.resolve(ROOT, releaseDoc), "utf-8");
const listed = docText
	.split("\n")
	.map((line) => line.match(/^[0-9a-f]{7,40}\b/)?.[0])
	.filter(Boolean);
assert(listed.length > 0, "Commit History 至少列出一条 commit");

const unknown = listed.filter((h) => {
	try {
		git(["rev-parse", "--verify", "--quiet", `${h}^{commit}`]);
		return false;
	} catch {
		return true;
	}
});
assert(unknown.length === 0, `列出的 commit 都真实存在（${unknown.join(", ") || "无缺失"}）`);

// 以文档中最新的一条 commit 作为覆盖终点，避免把后续版本的提交算进本版本
const tip = listed.reduce((a, b) =>
	Number(git(["rev-list", "--count", a])) >= Number(git(["rev-list", "--count", b])) ? a : b,
);
const prevTag = git(["tag", "--merged", tip, "--sort=-v:refname"])
	.split("\n")
	.find((tag) => tag && tag !== `v${version}`);
assert(Boolean(prevTag), `找到上一版本 tag（${prevTag}）`);

const range = git(["log", "--format=%h", `${prevTag}..${tip}`]).split("\n").filter(Boolean);
const missing = range.filter((h) => !listed.some((l) => h.startsWith(l) || l.startsWith(h)));
assert(
	missing.length === 0,
	missing.length === 0
		? `${releaseDoc} 覆盖 ${prevTag}..${tip} 全部 ${range.length} 个 commit`
		: `${releaseDoc} 缺少 ${missing.length} 个 commit: ${missing.join(", ")}`,
);

// ═══════════════════════════════════════════════════════════════
//  Summary
// ═══════════════════════════════════════════════════════════════

console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
console.log(`结果: ${pass} 通过, ${fail} 失败, 共 ${pass + fail} 个测试`);
console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

if (fail > 0) {
	console.error("\n⚠️  部分测试未通过");
	process.exit(1);
} else {
	console.log("\n✅ 所有测试通过");
}
