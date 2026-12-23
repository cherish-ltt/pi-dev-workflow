/**
 * turn-reminders.ts — 每轮动态上下文提醒扩展（before_agent_start）
 *
 * 独立管理每次用户发送新 prompt 前注入到 systemPrompt 的动态提醒项，
 * 避免模型在多轮对话中出现注意力漂移。
 *
 * 当前内置两项提醒：
 *   1. Todo 清单维护提醒：实时读取当前会话分支的 dev_todo 状态（空 / 未完成 / 全部完成），
 *      防止 AI 只在首轮维护、转向不改旧单或新任务不清空重建。
 *   2. 模糊内容澄清提醒：遇到任意模糊、不明确或存在多种合理解读的需求/决策时，
 *      优先使用 dev_ask 向用户确认（不可用时降级到其他 ask 类工具或纯文本提问），不要臆测。
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { buildTurnReminder as buildTodoTurnReminder, replayDevTodoFromBranch } from "./dev-todo";

export interface TurnReminderItem {
	id: string;
	build: (ctx: ExtensionContext) => string | undefined;
}

export function buildAskClarificationReminder(): string {
	return [
		"## 本轮澄清确认提醒（dev_ask）",
		"- 遇到任意模糊、不明确、缺少关键约束或存在多种合理实现路径的内容时，**禁止自行猜测或拍板**，先向用户确认后再动手。",
		"- 提问优先级：优先调用 `dev_ask` 结构化提问（支持单选、`multiSelect: true` 多选与预览）；若 `dev_ask` 不可用，则使用其他可用的 ask 类工具；无交互界面或均不可用时，改用简洁清晰的纯文本提问并等待回复。",
		"- 能从代码、文档或运行环境自行核实的事实先自己查，只把真正需要用户决策或澄清的问题交给用户。",
	].join("\n");
}

export const TURN_REMINDERS: readonly TurnReminderItem[] = [
	{
		id: "todo",
		build: (ctx) => buildTodoTurnReminder(replayDevTodoFromBranch(ctx)),
	},
	{
		id: "ask-clarification",
		build: () => buildAskClarificationReminder(),
	},
];

export function buildTurnRemindersSection(ctx: ExtensionContext): string {
	return TURN_REMINDERS
		.map((item) => item.build(ctx)?.trim())
		.filter((part): part is string => Boolean(part))
		.join("\n\n");
}

export default function (pi: ExtensionAPI) {
	pi.on("before_agent_start", async (event, ctx) => {
		const section = buildTurnRemindersSection(ctx);
		if (!section) return;
		return {
			systemPrompt: `${event.systemPrompt || ""}\n\n${section}`,
		};
	});
}
