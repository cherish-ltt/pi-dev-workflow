/**
 * turn-reminders.ts — 每轮动态上下文提醒扩展（before_agent_start）
 *
 * 独立管理每次用户发送新 prompt 前通过隐藏消息（display: false）注入的动态提醒项：
 * - 不修改第 0 条 system prompt，保留完整的 Prompt Cache 前缀命中；
 * - 紧贴本轮用户 prompt 末尾，避免模型在多轮对话中出现注意力漂移。
 *
 * 当前内置两项提醒：
 *   1. Todo 清单维护提醒：实时读取当前会话分支的 dev_todo 状态（空 / 未完成 / 全部完成），
 *      防止 AI 只在首轮维护、转向不改旧单或新任务不清空重建。
 *   2. 模糊内容澄清提醒：遇到任意模糊、不明确或存在多种合理解读的需求/决策时，
 *      优先使用 dev_ask 向用户确认（不可用时降级到其他 ask 类工具或纯文本提问），不要臆测。
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { buildTurnReminder as buildTodoTurnReminder, replayDevTodoFromBranch } from "./dev-todo";

export const TURN_REMINDERS_MESSAGE_TYPE = "turn-reminders";

export interface TurnReminderItem {
	id: string;
	build: (ctx: ExtensionContext) => string | undefined;
}

export function buildAskClarificationReminder(): string {
	return [
		"## 本轮澄清确认提醒（dev_ask）",
		"- 遇到任意模糊、不明确、缺少关键约束或存在多种合理实现路径的内容时，**禁止自行猜测或拍板**，先向用户确认后再动手。",
		"- 提问优先级：优先调用 `dev_ask` 结构化提问（支持单选、`multiSelect: true` 多选与预览）；若 `dev_ask` 不可用，则使用其他可用的 ask 类工具；无交互界面或均不可用时，改用简洁清晰的纯文本提问并等待回复。",
		"- 能自己查清的先自己查清，但前提仅限于摸清代码与运行现状，**不能让既有代码现状直接左右新任务的决策，尤其不能用旧文档直接约束或替新 prompt 拍板**；只要涉及需求取舍或拿捏不准的地方，必须直接向用户提问确认。",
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
	pi.on("before_agent_start", async (_event, ctx) => {
		const section = buildTurnRemindersSection(ctx);
		if (!section) return;
		return {
			message: {
				customType: TURN_REMINDERS_MESSAGE_TYPE,
				content: section,
				display: false,
			},
		};
	});
}
