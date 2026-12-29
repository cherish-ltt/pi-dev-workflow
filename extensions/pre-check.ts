/**
 * Pre-Check Extension
 *
 * 提供 `/dev-pre-check` 命令：在真正执行任务前插入一道「意图校验」闸门。
 *
 * 流程：
 *   1. 取用户原始 prompt（命令参数，缺省则弹输入框）
 *   2. 弹出执行模式选择（1. 普通版 / 2. 激励版），支持 Esc 取消
 *   3. 组合提示词 =「用户原始 prompt」+ 每次读取的 prompt-check 与 sol-decision-council
 *      技能指导，无条件强制走太阳议会多轮提案与终版蓝图签署，
 *      并把本轮任务意图改成「只做意图理解，不产生任何实质改动」
 *   4. 使用默认可用的 dev_ask 工具完成多轮提案问答与终版蓝图签署
 *   5. 等待代理给出带签署标记的结果（代理空闲 + 本轮新增的 assistant 文本）
 *   6. 按签署标记与执行模式处理：
 *      - 仅保存方案 / 取消 → 结束，不开启新会话、不执行开工
 *      - 确认开工 + 普通版 → 在当前会话发送带 task-report-generator 的执行提示词
 *      - 确认开工 + 激励版 → 组装带 commander-pua-booster 与 task-report-generator 的激励版
 *        执行提示词，调用 ctx.newSession() 原地开启新会话并在 withSession(newCtx) 内发送
 *      - 未识别标记或未取到结果 → 重试或取消
 *
 * 补全排序：命令名补全的模糊分数在同前缀命令之间相同，同分回落到扩展文件顺序，
 * 所以本扩展在 session_start 时包装一层补全 provider，将优先命令（/dev-pre-check、/perf-deep-optimize）提到最前。
 *
 * confirmIntent() 是上述 2-5 步的通用实现，/dev-feat 等 dev 命令同样复用：
 * 它们把已确认的意图接进自己组装的提示词，而不是另造一套意图识别。
 * /dev-pre-check 走太阳议会模式（confirmCouncilIntent），不使用命令界面确认。
 */

import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { AutocompleteProvider } from "@earendil-works/pi-tui";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { uiInput, uiSelect } from "./ui-helpers";
import { getLastAssistantTextAfter } from "./session-utils";

// ── 提示词组装 ────────────────────────────────────────────────

/** 读取包内技能全文；文件缺失时直接抛错，不静默降级。 */
export function readBundledSkill(name: string): string {
	return readFileSync(join(__dirname, "..", "skills", name, "SKILL.md"), "utf-8");
}

/** 太阳议会复述阶段的签署结果标记：代理停止前单独输出一行，供扩展识别。 */
export const COUNCIL_MARKER_APPROVED = "[SOL-COUNCIL:APPROVED]";
export const COUNCIL_MARKER_SAVED = "[SOL-COUNCIL:SAVED]";
export const COUNCIL_MARKER_CANCELLED = "[SOL-COUNCIL:CANCELLED]";
const COUNCIL_MARKERS = [COUNCIL_MARKER_APPROVED, COUNCIL_MARKER_SAVED, COUNCIL_MARKER_CANCELLED];

/** 组装意图校验提示词：原始 prompt + 技能指导（+ 历史修正说明）。 */
export function buildPreCheckPrompt(originalPrompt: string, corrections: string[]): string {
	const lines: string[] = [
		"[pre-check] 任务意图校验：只复述，不执行",
		"",
		"## 用户原始 prompt（原文）",
		originalPrompt,
		"",
		"## prompt-check 技能指导",
		readBundledSkill("prompt-check"),
		"",
		"本轮只执行技能的确认前只读分析：不修改文件、不执行有副作用的命令，关键问题默认优先使用本项目自带的 dev_ask 工具提问（dev_ask 不可用时允许使用外部 ask 类工具，如有）；技能第 6 步「用户确认」由命令界面负责。报告完成后立即停止，不要自行请求确认或执行任务。",
	];

	if (corrections.length > 0) {
		lines.push(
			"",
			"## 用户对上一次复述的修正（必须吸收）",
			...corrections.map((c, i) => `${i + 1}. ${c}`),
		);
	}

	return lines.join("\n");
}

/** 组装太阳议会模式的意图校验提示词：原始 prompt + prompt-check + sol-decision-council。 */
export function buildCouncilPreCheckPrompt(originalPrompt: string): string {
	return [
		"[pre-check] 任务意图校验（太阳议会）：先提案签署，不执行",
		"",
		"## 用户原始 prompt（原文）",
		originalPrompt,
		"",
		"## prompt-check 技能指导",
		readBundledSkill("prompt-check"),
		"",
		"## sol-decision-council 技能指导（太阳议会，无条件强制执行）",
		readBundledSkill("sol-decision-council"),
		"",
		"## 本轮执行约束（与上述技能冲突时以本节为准）",
		"- 本工作流无条件启用太阳议会：不论用户原始 prompt 是否包含触发词，都必须完成只读探索、多轮提案问答与终版蓝图签署。",
		"- 先按 prompt-check 输出固定格式的复述（已核实的现状、重新复述用户 prompt、目标与验收、不确定之处、一句话概括），再按 sol-decision-council 发起多轮提案问答。",
		"- 「只分析不执行」在本工作流中指：签署确认前禁止修改/创建/删除文件，禁止运行有副作用的命令，禁止输出代码或补丁；但允许输出太阳议会要求的提案、选项与终版蓝图。",
		"- 所有向用户提问与终版蓝图签署默认优先使用本项目自带的 dev_ask 工具（仅当 dev_ask 不可用时允许使用外部 ask 类工具，如有）；终版蓝图签署固定提供「确认开工」「微调决策」「仅保存方案」三个选项（自由输入使用工具原生入口）。",
		`- 用户选择「确认开工」后，不要执行任务，只在最后单独输出一行 ${COUNCIL_MARKER_APPROVED} 并立即停止。`,
		`- 用户选择「仅保存方案」并按技能询问、保存路径完成后，只在最后单独输出一行 ${COUNCIL_MARKER_SAVED} 并立即停止。`,
		`- 用户取消或选择结束任务时，只在最后单独输出一行 ${COUNCIL_MARKER_CANCELLED} 并立即停止。`,
		"- 技能第 6 步「用户确认」由终版蓝图签署代替，命令界面不再另行确认。",
	].join("\n");
}

/** 跨工作流复用的 todo 工具提醒段，避免 AI 多轮遗忘更新、转向不改单或新任务不建单。 */
export const TODO_DISCIPLINE_LINES = [
	"- 若当前会话有可用的 todo 工具（优先 `dev_todo`，其次其他可用 `todo` 工具，同一任务只用一套），立即按本任务拆解并维护待办清单：",
	"  1. 多轮对话期间持续更新状态（开工前标 `in_progress`，完成后立即标 `completed`），不要只在首个 prompt 维护；",
	"  2. 若中途用户通过新 prompt 调整任务方向、范围或方案，必须立即 `delete`/`update` 过时旧项并 `create` 新方向任务，严禁继续沿用旧清单；",
	"  3. 若上一任务已全部完成且本轮是新功能/新目标，必须先 `clear` 清空旧清单，再为当前任务重新 `create` 新清单。",
];

/** 组装确认后的执行提示词：原始 prompt + 已确认的意图复述 + 交付报告技能。 */
export function buildExecutionPrompt(originalPrompt: string, intent: string): string {
	return [
		"[execute] 意图已确认，开始执行",
		"",
		"## 用户原始 prompt（原文，权威需求）",
		originalPrompt,
		"",
		"## 已由用户确认的任务意图",
		intent,
		"",
		"## task-report-generator 技能指导（最终交付报告格式）",
		readBundledSkill("task-report-generator"),
		"",
		"## 要求",
		"- 现在开始执行用户原始 prompt 描述的工作。",
		"- 以上已确认意图是本任务的权威前提；与你的理解冲突时，以该意图为准。",
		...TODO_DISCIPLINE_LINES,
		"- 执行前若仍需澄清，先向我提问，不要臆测。",
		"- 完成并验证后，严格按上面的 task-report-generator 技能输出最终报告。",
	].join("\n");
}

/** 组装激励版执行提示词：原始 prompt + 已确认意图 + commander-pua-booster 技能 + 交付报告技能。 */
export function buildBoosterExecutionPrompt(originalPrompt: string, intent: string): string {
	return [
		"[execute:booster] 意图已确认，新会话激励版开工",
		"",
		"## commander-pua-booster 技能指导（开工前自我激励与高标准执行约束）",
		readBundledSkill("commander-pua-booster"),
		"",
		"## 用户原始 prompt（原文，权威需求）",
		originalPrompt,
		"",
		"## 已由用户确认的任务意图",
		intent,
		"",
		"## task-report-generator 技能指导（最终交付报告格式）",
		readBundledSkill("task-report-generator"),
		"",
		"## 要求",
		"- 你现在处于全新空会话中，请直接依据上述用户原始 prompt 与已确认任务意图立即开始执行。",
		"- 开工前先按上面的 commander-pua-booster 技能规范进行内部自我激励与质量标尺对齐，拉满执行严谨度与边界验证标准，同时严格遵守防造假底线与事实零污染红线（严禁将激励/舞台话术写入代码注释、README、Commit 或面向用户的最终交付报告）。",
		"- 以上已确认意图是本任务的权威前提；与你的理解冲突时，以该意图为准。",
		...TODO_DISCIPLINE_LINES,
		"- 执行前若仍需澄清，先向我提问，不要臆测。",
		"- 完成并验证后，恢复客观冷静的工程师口吻，严格按上面的 task-report-generator 技能输出最终报告。",
	].join("\n");
}

// ── 意图确认循环 ─────────────────────────────────────────────

const PRE_CHECK_TIMEOUT_MS = 20 * 60_000;

/** 整个复述环节的绝对上限：dev_ask 等交互期间不计时，但不能无限等下去。 */
const PRE_CHECK_MAX_WAIT_MS = 30 * 60_000;

const OPT_ACCEPT = "是 — 意图正确，开始执行";
const OPT_ACCEPT_WITH_NOTE = "是 + 补充 — 补充说明后直接开工（不重新复述）";
const OPT_REDO = "否 — 意图不正确，我要补充说明后重新分析";
const OPT_CANCEL = "取消";

/** 确认结果：已确认的意图，或需要重新复述的修正说明。 */
type Decision = { intent: string } | { correction: string };

function withSupplement(intent: string, supplement: string): string {
	return [intent, "", "### 用户补充（已确认，直接采纳，不需重新复述）", supplement].join("\n");
}

/** 复述后的确认环节：接受、补充后直接开工、或补充后重新复述。 */
async function resolveDecision(ctx: ExtensionCommandContext, intent: string): Promise<Decision | undefined> {
	for (;;) {
		const decision = await uiSelect(ctx, "意图确认：以上复述是否准确反映你的目标？", [
			OPT_ACCEPT,
			OPT_ACCEPT_WITH_NOTE,
			OPT_REDO,
			OPT_CANCEL,
		]);

		if (!decision || decision === OPT_CANCEL) return undefined;
		if (decision === OPT_ACCEPT) return { intent };

		const supplement = decision === OPT_ACCEPT_WITH_NOTE;
		const note = await uiInput(
			ctx,
			supplement ? "补充说明（并入意图，不重新复述）" : "补充/修正说明",
			supplement ? "如 只改后端，别动前端" : "说明哪里理解错了、遗漏了什么",
			supplement,
		);
		if (note === undefined) continue; // Esc → 退回确认选项

		const text = note.trim();
		if (supplement) return { intent: withSupplement(intent, text) };
		return { correction: text || "（用户未提供具体说明，请重新检查复述）" };
	}
}

/**
 * 等待本轮复述产物：代理忙碌（正在执行工具、或在 dev_ask 上等用户作答）期间不计超时。
 * 用 pollFor 的绝对超时会把「模型正在提问」误判成「未获取到复述」。
 * 同时保留一个绝对上限，避免代理一直不空闲时无限等待。
 */
export async function waitForRestatement(ctx: ExtensionCommandContext, sentAt: number): Promise<string | undefined> {
	const startedAt = Date.now();
	let deadline = startedAt + PRE_CHECK_TIMEOUT_MS;

	for (;;) {
		if (Date.now() - startedAt > PRE_CHECK_MAX_WAIT_MS) return undefined;

		if (ctx.isIdle()) {
			const text = getLastAssistantTextAfter(ctx, sentAt);
			if (text) return text;
			if (Date.now() > deadline) return undefined;
		} else {
			deadline = Date.now() + PRE_CHECK_TIMEOUT_MS;
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

/**
 * 复述 → 确认 →（必要时）修正 的意图确认循环。
 * 返回已确认的意图复述（可能含用户补充）；用户取消或始终未取到复述时返回 undefined。
 */
export async function confirmIntent(
	task: string,
	ctx: ExtensionCommandContext,
	pi: ExtensionAPI,
): Promise<string | undefined> {
	const corrections: string[] = [];

	for (;;) {
		ctx.ui.notify("正在让代理复述任务意图（只分析，不执行）...", "info");
		const sentAt = Date.now();
		pi.sendUserMessage(buildPreCheckPrompt(task, corrections), { deliverAs: "followUp" });

		// 完成标志：代理空闲且本轮产生了新的 assistant 文本。
		// 不依赖 waitForIdle —— 它可能在 followUp 触发的新 turn 开始前就返回。
		const intent = await waitForRestatement(ctx, sentAt);

		if (!intent) {
			const retry = await uiSelect(ctx, "未获取到代理的意图复述", ["重试", "取消"]);
			if (retry === "重试") continue;
			return undefined;
		}

		const decision = await resolveDecision(ctx, intent);
		if (!decision) return undefined;
		if ("intent" in decision) return decision.intent;
		corrections.push(decision.correction);
	}
}

/** 太阳议会模式的签署结果。 */
export type CouncilOutcome =
	| { status: "approved"; intent: string }
	| { status: "saved" }
	| { status: "cancelled" };

function stripCouncilMarkers(text: string): string {
	return text
		.split("\n")
		.filter((line) => !COUNCIL_MARKERS.includes(line.trim()))
		.join("\n")
		.trim();
}

/**
 * 太阳议会模式：等待代理完成多轮提案与终版蓝图签署，按签署标记返回结果。
 * 代理在 dev_ask 上等待用户作答期间保持忙碌，不触发空闲超时。
 */
async function confirmCouncilIntent(
	task: string,
	ctx: ExtensionCommandContext,
	pi: ExtensionAPI,
): Promise<CouncilOutcome | undefined> {
	for (;;) {
		ctx.ui.notify("正在让代理按太阳议会流程探索并提案（只分析，不执行）...", "info");
		const sentAt = Date.now();
		pi.sendUserMessage(buildCouncilPreCheckPrompt(task), { deliverAs: "followUp" });

		const text = await waitForRestatement(ctx, sentAt);
		if (!text) {
			const retry = await uiSelect(ctx, "未获取到太阳议会的提案结果", ["重试", "取消"]);
			if (retry === "重试") continue;
			return undefined;
		}

		if (text.includes(COUNCIL_MARKER_APPROVED)) {
			return { status: "approved", intent: stripCouncilMarkers(text) };
		}
		if (text.includes(COUNCIL_MARKER_SAVED)) return { status: "saved" };
		if (text.includes(COUNCIL_MARKER_CANCELLED)) return { status: "cancelled" };

		const retry = await uiSelect(ctx, "未识别到太阳议会终版蓝图签署结果", ["重试", "取消"]);
		if (retry === "重试") continue;
		return undefined;
	}
}

// ── 流程 ─────────────────────────────────────────────────────

export type PreCheckExecutionMode = "standard" | "booster";

export const OPT_MODE_STANDARD = "1. 普通版";
export const OPT_MODE_BOOSTER = "2. 激励版";

async function selectExecutionMode(ctx: ExtensionCommandContext): Promise<PreCheckExecutionMode | undefined> {
	const choice = await uiSelect(ctx, "选择 /dev-pre-check 确认开工后的执行模式", [
		{
			label: OPT_MODE_STANDARD,
			description: "确认后在当前会话直接发送组装后的执行提示词",
		},
		{
			label: OPT_MODE_BOOSTER,
			description: "确认后结合 commander-pua-booster 技能，原地开启新会话立即开工",
		},
	]);

	if (choice === OPT_MODE_STANDARD) return "standard";
	if (choice === OPT_MODE_BOOSTER) return "booster";
	return undefined;
}

async function runPreCheck(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	args: string,
): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify("/dev-pre-check 需要交互式界面才能确认意图", "error");
		return;
	}

	let originalPrompt = args.trim();
	if (!originalPrompt) {
		const input = await uiInput(
			ctx,
			"待校验的需求（原始 prompt）",
			"输入你希望 AI 先复述确认的需求原文",
			true,
		);
		if (input === undefined) return;
		originalPrompt = input.trim();
		if (!originalPrompt) return;
	}

	const mode = await selectExecutionMode(ctx);
	if (!mode) {
		ctx.ui.notify("已取消，未执行任何改动", "info");
		return;
	}

	const outcome = await confirmCouncilIntent(originalPrompt, ctx, pi);
	if (!outcome || outcome.status === "cancelled") {
		ctx.ui.notify("已取消，未执行任何改动", "info");
		return;
	}
	if (outcome.status === "saved") {
		ctx.ui.notify("方案已保存，未执行任何改动", "info");
		return;
	}

	if (mode === "standard") {
		pi.sendUserMessage(buildExecutionPrompt(originalPrompt, outcome.intent), { deliverAs: "followUp" });
		ctx.ui.notify("终版蓝图已确认，开始执行", "info");
		return;
	}

	// 激励版先组装提示词（确保内置技能文件存在），再原地切换全新会话
	const boosterPrompt = buildBoosterExecutionPrompt(originalPrompt, outcome.intent);
	if (typeof ctx.newSession !== "function") {
		ctx.ui.notify("当前运行时不支持原地开启新会话（缺少 ctx.newSession），已停止执行", "error");
		return;
	}

	const parentSession = ctx.sessionManager.getSessionFile?.();
	// ctx.newSession() 会 teardownCurrent 并使旧 ExtensionRuntime 失效；
	// 必须在 withSession(newCtx) 内通过新会话上下文发送消息，严禁再调用旧 pi.sendUserMessage。
	const result = await ctx.newSession({
		parentSession,
		withSession: async (newCtx) => {
			await newCtx.sendUserMessage(boosterPrompt);
			newCtx.ui.notify("终版蓝图已确认，已开启激励版新会话并开始执行", "info");
		},
	});

	if (result.cancelled) {
		ctx.ui.notify("新会话创建被取消，未发送激励版执行提示词", "warning");
	}
}

// ── 补全优先排序 ─────────────────────────────────────────────

/**
 * 补全列表里优先排到最前的命令（按数组顺序排列）。
 * 值是命令名（不带前导斜杠），与补全项 value 的形态一致。
 */
const PRIORITY_COMMANDS = ["dev-pre-check", "perf-deep-optimize"];

/**
 * 包一层补全 provider：命令名补全时把 PRIORITY_COMMANDS 提到最前。
 * 命令名的模糊匹配分数对所有 /dev* 命令相同，排序此时回落到注册顺序（= 扩展文件名顺序），
 * 所以只能在这里显式提权。
 */
function withPriorityCommands(current: AutocompleteProvider): AutocompleteProvider {
	const priorityOf = (value: string): number => {
		const index = PRIORITY_COMMANDS.indexOf(value);
		return index === -1 ? PRIORITY_COMMANDS.length : index;
	};

	const wrapped: AutocompleteProvider = {
		async getSuggestions(lines, cursorLine, cursorCol, options) {
			const suggestions = await current.getSuggestions(lines, cursorLine, cursorCol, options);
			// 只处理命令名补全（prefix 形如 "/dev"）；参数与路径补全保持原序。
			if (!suggestions || !suggestions.prefix.startsWith("/") || suggestions.prefix.includes(" ")) {
				return suggestions;
			}
			if (!suggestions.items.some((item) => PRIORITY_COMMANDS.includes(item.value))) return suggestions;
			return {
				...suggestions,
				items: [...suggestions.items].sort((a, b) => priorityOf(a.value) - priorityOf(b.value)),
			};
		},
		applyCompletion: (lines, cursorLine, cursorCol, item, prefix) =>
			current.applyCompletion(lines, cursorLine, cursorCol, item, prefix),
	};

	if (current.triggerCharacters) wrapped.triggerCharacters = current.triggerCharacters;
	if (current.shouldTriggerFileCompletion) {
		wrapped.shouldTriggerFileCompletion = (lines, cursorLine, cursorCol) =>
			current.shouldTriggerFileCompletion!(lines, cursorLine, cursorCol);
	}

	return wrapped;
}

// ── Extension ────────────────────────────────────────────────

export default function (pi: ExtensionAPI) {
	pi.registerCommand("dev-pre-check", {
		description: "(pre-check) 先让 AI 复述任务意图并确认，确认正确后再开始真正的工作",
		handler: async (args, ctx) => {
			await runPreCheck(pi, ctx, args);
		},
	});

	pi.on("session_start", (_event, ctx) => {
		ctx.ui.addAutocompleteProvider(withPriorityCommands);
	});
}
