/**
 * Perf Deep Optimize Extension
 *
 * 提供 `/perf-deep-optimize` 命令：将 `deep-optimize` 技能包装为与 `/dev-pre-check`
 * 类似的「本地前置问卷 + 只读源码探查与特殊约束确认 → 确认后执行优化」两阶段工作流。
 *
 * 流程：
 *   1. 取命令参数作为优化范围/目标；不带参数时不弹输入框，直接以当前项目整体为目标
 *   2. 本地直接调用 `dev-ask.ts` 的 `runQuestionnaire`（不消耗模型 Token）询问：
 *      - 「优化取向」（性能与内存平衡 / 速度优先 / 内存优先）
 *      - 「改动深度」（仅优化内部实现 / 可改 Public API / 允许彻底重构）
 *      中途按 Esc 取消则直接结束
 *   3. 阶段 1（只读准备，不修改业务代码；提问默认优先使用本项目自带的 `dev_ask`，
 *      不可用时允许降级使用外部 `ask` 类工具）：
 *      a) 接收已确认的「优化取向」与「改动深度」，不再重复询问
 *      b) 通读相关源码，识别与性能算法无关的特殊业务逻辑或硬性约束（如刻意 sleep、
 *         节流、协议/格式固定要求等）
 *      c) 如有发现，调用 `dev_ask` 逐项询问「遵守原逻辑」还是「允许突破限制」
 *         （无此类约束则跳过，即 0-N 题）
 *      d) 汇总优化范围与全部边界，用 `dev_ask` 发起「确认开工 / 调整边界 / 取消优化」确认，
 *         确认后单独输出标记行停止
 *   4. 等待代理给出带标记的结果（复用 pre-check 的 waitForRestatement）
 *   5. 确认开工 → 发送阶段 2 执行提示词（加载 `deep-optimize` + `task-report-generator`，
 *      明确用户已确认的边界优先级高于技能默认红线）
 *      取消 → 结束，不做任何改动
 *
 * 补全排序：由 `pre-check.ts` 的 `PRIORITY_COMMANDS` 统一提权，紧跟在 `/dev-pre-check` 之后。
 */

import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { runQuestionnaire, type DevAskQuestion } from "./dev-ask";
import { readBundledSkill, TODO_DISCIPLINE_LINES, waitForRestatement } from "./pre-check";
import { uiSelect } from "./ui-helpers";

/** 准备阶段确认结果标记：代理停止前单独输出一行，供扩展识别。 */
export const PERF_MARKER_APPROVED = "[PERF-OPT:APPROVED]";
export const PERF_MARKER_CANCELLED = "[PERF-OPT:CANCELLED]";
const PERF_MARKERS = [PERF_MARKER_APPROVED, PERF_MARKER_CANCELLED];

/** 触发命令时本地直接弹出的前置问卷（零模型 Token 消耗）。 */
export const PERF_PRE_QUESTIONS: DevAskQuestion[] = [
	{
		header: "优化取向",
		question: "本次优化在性能与内存之间如何取舍？",
		options: [
			{
				label: "性能与内存平衡（推荐）",
				description: "兼顾速度提升与内存控制，不明显增加内存占用。",
			},
			{
				label: "速度优先（空间换时间）",
				description: "全力压榨性能，允许增加可控内存占用换取更高速度。",
			},
			{
				label: "内存优先（省空间为主）",
				description: "优先大幅降低内存与分配开销，同时保证性能不明显退化。",
			},
		],
	},
	{
		header: "改动深度",
		question: "本次优化允许改到什么程度？",
		options: [
			{
				label: "仅优化内部实现（推荐）",
				description: "严格保持 Public API 与输入/输出数据格式兼容，只优化内部算法与结构。",
			},
			{
				label: "可改 Public API",
				description: "允许修改 Public API 签名，但必须保持输入/输出数据格式兼容。",
			},
			{
				label: "允许彻底重构",
				description: "只要最终功能目标不变，允许大刀阔斧重构架构、模块边界乃至接口。",
			},
		],
	},
];

export interface PerfPreferences {
	strategy: string;
	depth: string;
}

const RECOMMENDED_SUFFIX_RE = /\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/iu;

function normalizeOptionLabel(label: string): string {
	return label.trim().replace(RECOMMENDED_SUFFIX_RE, "");
}

/** 根据选项 label 匹配对应详情说明（兼容宿主剥离「（推荐）」后缀的返回值），拼出「选项 — 说明」；自定义输入原样保留。 */
function formatPreference(question: DevAskQuestion, answer: string): string {
	const normalized = normalizeOptionLabel(answer);
	const matched = question.options.find(
		(opt) => opt.label === answer || normalizeOptionLabel(opt.label) === normalized,
	);
	return matched ? `${matched.label} — ${matched.description}` : answer;
}

/** 组装阶段 1（只读源码探查 + 特殊约束问答 + 开工确认）提示词。 */
export function buildPerfPrepPrompt(target: string, prefs: PerfPreferences): string {
	const scope = target.trim() || "当前项目整体（未指定具体模块，请先浏览项目结构确定核心范围）";
	return [
		"[perf-deep-optimize] 深度性能优化准备：只读探查源码并确认特殊约束，不修改代码",
		"",
		"## 优化范围 / 目标",
		scope,
		"",
		"## 用户已确认的前置决策（直接采纳，不要重复提问）",
		`- **优化取向**：${prefs.strategy}`,
		`- **改动深度**：${prefs.depth}`,
		"",
		"## 准备阶段严格流程（按顺序执行，严禁跳过或直接改代码）",
		"",
		"### 第 1 步：只读通读源码并识别特殊业务约束",
		"使用 read / grep / glob 等只读工具通读目标范围内的源码，重点排查**非性能算法类**的特殊业务逻辑或看似低效但可能有业务意图的硬性约束，包括但不限于：",
		"- 刻意的延迟/等待（例如明确写着 `sleep(3)`、退避重试间隔、防抖/节流窗口）",
		"- 顺序、确定性或兼容性硬约束（例如固定排序规则、固定字段顺序、幂等/审计/防重放步骤、刻意单线程串行）",
		"- 安全、合规或可靠性护栏（例如校验和、签名验证、fsync、限流阈值、兜底降级逻辑）",
		"- 其他看似“拖慢性能或显得冗余”，但可能承载特定业务含义的特殊代码位置",
		"",
		"### 第 2 步：按需确认特殊约束边界（0 ~ N 题）",
		"- **若未发现此类特殊业务约束（0 题）**：跳过提问，直接进入第 3 步，并在汇总中写明「未发现需额外确认的特殊业务约束」。",
		"- **若发现了 1 ~ N 处特殊业务约束**：将所有待确认点整理为 `dev_ask` 提问（不可用时允许降级使用外部 `ask` 类工具，如有）；每题必须点明**具体文件路径、位置与当前行为**，并提供清晰互斥选项：",
		"  - **遵守原逻辑（推荐）**：保留该处原有行为与约束，优化方案绕开或在其前提下进行。",
		"  - **允许突破限制**：允许在保证核心业务目标的前提下修改、缩短或移除该限制。",
		"",
		"### 第 3 步：汇总已确认边界并发起开工确认",
		"简要列出：已核实的目标范围与核心文件、已确认的「优化取向」与「改动深度」、第 2 步逐项确认的「特殊约束处理策略」（哪些遵守原逻辑、哪些允许突破）。",
		"然后调用 `dev_ask`（不可用时用外部 `ask` 工具）发起最终确认（header：`确认开工`），固定提供以下三个选项：",
		"- **确认开工（推荐）**：按以上边界进入深度性能优化与代码精简。",
		"- **调整边界**：修改上述任一优化取向、改动深度或特殊约束策略后重新确认。",
		"- **取消优化**：暂不修改代码，结束本次流程。",
		"若用户选择「调整边界」，根据用户反馈更新边界并再次发起「确认开工」确认。",
		"",
		"## 本轮硬性约束",
		"- 「优化取向」与「改动深度」已由用户在命令阶段确认，除非用户选择「调整边界」，否则不要重复提问。",
		"- 本轮所有向用户提问默认优先调用本项目自带的 `dev_ask` 工具；仅当 `dev_ask` 不可用时，允许降级使用外部 `ask` 类工具（如有）。",
		"- 本轮严格只读：禁止修改/创建/删除任何文件，禁止运行有副作用的命令，禁止输出重构代码或补丁。",
		`- 用户选择「确认开工」后，不要立即动手改代码，只在回复最后单独输出一行 ${PERF_MARKER_APPROVED} 并立即停止。`,
		`- 用户选择「取消优化」或中途按 Esc 取消时，只在回复最后单独输出一行 ${PERF_MARKER_CANCELLED} 并立即停止。`,
	].join("\n");
}

/** 组装阶段 2（正式执行 deep-optimize）提示词。 */
export function buildPerfExecutionPrompt(
	target: string,
	prefs: PerfPreferences,
	confirmedContext: string,
): string {
	const scope = target.trim() || "当前项目整体";
	return [
		"[perf-deep-optimize] 边界已确认，开始执行深度性能优化",
		"",
		"## 优化范围 / 目标",
		scope,
		"",
		"## 前置决策（权威前提）",
		`- **优化取向**：${prefs.strategy}`,
		`- **改动深度**：${prefs.depth}`,
		"",
		"## 已由用户确认的优化边界（权威前提，优先级高于技能默认红线）",
		confirmedContext,
		"",
		"## deep-optimize 技能指导",
		readBundledSkill("deep-optimize"),
		"",
		"## task-report-generator 技能指导（最终交付报告格式）",
		readBundledSkill("task-report-generator"),
		"",
		"## 执行与覆盖规则",
		"- 用户已确认的优化边界具有最高优先级，与 `deep-optimize` 技能默认红线冲突时，一律以用户确认的边界为准（若用户在「调整边界」中修改了前置决策，以最终确认汇总为准）。",
		"- 当用户选择「速度优先（空间换时间）」时，放宽技能中关于内存增长的默认限制，但仍须在报告中量化披露内存变化、避免无意义浪费或 OOM 风险。",
		"- 当用户选择「内存优先（省空间为主）」时，将峰值内存、常驻占用与分配次数作为首要优化指标，同时确保耗时/吞吐不出现严重退化。",
		"- 当用户选择「可改 Public API」或「允许彻底重构」时，允许在已授权的深度内调整接口或重构架构，但必须同步更新内部调用方与测试，确保核心功能目标不变。",
		"- 对用户明确要求「遵守原逻辑」的特殊业务代码严禁触碰；仅可对明确授权「允许突破限制」的位置进行优化。",
		"- 执行阶段若需向用户补充提问，同样默认优先使用本项目自带的 `dev_ask` 工具（不可用时允许使用外部 `ask` 类工具，如有）。",
		"- 完整遵循 `deep-optimize` 的六阶段工作流（独立分支隔离、测试与基线锁定、轻量探针实测、最多 1~5 个方向、每方向最多 3 轮迭代、失败回退并清理分支）。",
		...TODO_DISCIPLINE_LINES,
		"- 完成并验证后，严格按上面的 `task-report-generator` 技能指导输出最终交付报告，并将 `deep-optimize` 阶段 6 要求的基线量化对比表、各方向探针与轮次结论、保留改动拆解及内存/配置合规说明完整纳入报告。",
	].join("\n");
}

function stripPerfMarkers(text: string): string {
	return text
		.split("\n")
		.filter((line) => !PERF_MARKERS.includes(line.trim()))
		.join("\n")
		.trim();
}

export type PerfPrepOutcome =
	| { status: "approved"; context: string }
	| { status: "cancelled" };

async function runPerfPrepPhase(
	target: string,
	prefs: PerfPreferences,
	ctx: ExtensionCommandContext,
	pi: ExtensionAPI,
): Promise<PerfPrepOutcome | undefined> {
	for (;;) {
		ctx.ui.notify("正在启动深度优化准备（只读源码探查 + 特殊约束确认）...", "info");
		const sentAt = Date.now();
		pi.sendUserMessage(buildPerfPrepPrompt(target, prefs), { deliverAs: "followUp" });

		const text = await waitForRestatement(ctx, sentAt);
		if (!text) {
			const retry = await uiSelect(ctx, "未获取到深度优化的准备确认结果", ["重试", "取消"]);
			if (retry === "重试") continue;
			return undefined;
		}

		if (text.includes(PERF_MARKER_APPROVED)) {
			return { status: "approved", context: stripPerfMarkers(text) };
		}
		if (text.includes(PERF_MARKER_CANCELLED)) {
			return { status: "cancelled" };
		}

		const retry = await uiSelect(ctx, "未识别到深度优化的开工确认结果", ["重试", "取消"]);
		if (retry === "重试") continue;
		return undefined;
	}
}

async function runPerfDeepOptimize(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	args: string,
): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify("/perf-deep-optimize 需要交互式界面才能完成边界确认", "error");
		return;
	}

	const preOutcome = await runQuestionnaire(ctx, PERF_PRE_QUESTIONS);
	const strategy = preOutcome.answers[0]?.answer;
	const depth = preOutcome.answers[1]?.answer;
	if (preOutcome.cancelled || !strategy || !depth) {
		ctx.ui.notify("已取消深度优化，未执行任何改动", "info");
		return;
	}

	const target = args.trim();
	const prefs: PerfPreferences = {
		strategy: formatPreference(PERF_PRE_QUESTIONS[0]!, strategy),
		depth: formatPreference(PERF_PRE_QUESTIONS[1]!, depth),
	};
	const outcome = await runPerfPrepPhase(target, prefs, ctx, pi);
	if (!outcome || outcome.status === "cancelled") {
		ctx.ui.notify("已取消深度优化，未执行任何改动", "info");
		return;
	}

	pi.sendUserMessage(buildPerfExecutionPrompt(target, prefs, outcome.context), { deliverAs: "followUp" });
	ctx.ui.notify("优化边界已确认，开始执行深度性能优化", "info");
}

export default function (pi: ExtensionAPI) {
	pi.registerCommand("perf-deep-optimize", {
		description: "(perf) 深度性能优化与代码精简 — 先本地通过 dev_ask 确认优化取向与改动深度，再只读探查特殊业务约束并按实测基线执行",
		handler: async (args, ctx) => {
			await runPerfDeepOptimize(pi, ctx, args);
		},
	});
}
