/**
 * dev-todo.ts — 内置待办清单工具（dev_todo）、/dev-todos 命令与实时悬浮面板
 *
 * 特点：
 * - 工具名为 dev_todo、命令为 /dev-todos，避免与第三方 rpiv-todo（todo / /todos）重名冲突。
 * - 状态按会话分支持久化在 session entry（dev-todo-state）与 toolResult.details 中，
 *   支持 /reload、会话压缩与分支切换后自动恢复。
 * - 输入框上方实时展示悬浮面板（支持鼠标点击标题行或快捷键 alt+t 折叠/展开，空列表自动隐藏）。
 * - 针对 AI 在多轮对话中容易遗忘维护 todos 的三大注意力漂移问题：
 *   1) 在 promptGuidelines 中强调每轮持续维护、禁止只维护首个 prompt；
 *   2) 导出 buildTurnReminder / replayDevTodoFromBranch，供独立的 turn-reminders.ts 扩展在每轮
 *      before_agent_start 注入动态状态提醒，强制提醒 AI 在中途转向时重排/清理旧项、开启新任务时先 clear 再建新清单。
 */

import { StringEnum, Type, type Static } from "@earendil-works/pi-ai";
import type { ExtensionAPI, ExtensionContext, ExtensionUIContext, Theme } from "@earendil-works/pi-coding-agent";
import { defineTool } from "@earendil-works/pi-coding-agent";
import type { TUI, TuiMouseEvent, TuiMouseEventResult } from "@earendil-works/pi-tui";
import { Text, truncateToWidth } from "@earendil-works/pi-tui";

export const DEV_TODO_TOOL_NAME = "dev_todo";
export const DEV_TODO_COMMAND_NAME = "dev-todos";
export const DEV_TODO_STATE_ENTRY = "dev-todo-state";
export const DEV_TODO_WIDGET_KEY = "dev-todos-panel";
const MAX_WIDGET_LINES = 10;

export type DevTodoStatus = "pending" | "in_progress" | "completed" | "deleted";
export type DevTodoAction = "create" | "update" | "list" | "get" | "delete" | "clear";

export interface DevTodoTask {
	id: number;
	subject: string;
	description?: string;
	activeForm?: string;
	status: DevTodoStatus;
	blockedBy?: number[];
}

export interface DevTodoState {
	tasks: DevTodoTask[];
	nextId: number;
}

export interface DevTodoDetails {
	action: DevTodoAction;
	tasks: DevTodoTask[];
	nextId: number;
	error?: string;
}

const CreateTaskItemSchema = Type.Object({
	subject: Type.String({ description: "简短祈使句任务标题（如「实现多选交互」）" }),
	description: Type.Optional(Type.String({ description: "可选的详细任务说明" })),
	activeForm: Type.Optional(Type.String({ description: "进行中时的动态提示文案（如「正在实现多选交互」）" })),
	blockedBy: Type.Optional(Type.Array(Type.Number(), { description: "前置依赖的任务 ID 列表" })),
});

const DevTodoParamsSchema = Type.Object({
	action: StringEnum(["create", "update", "list", "get", "delete", "clear"] as const, {
		description: "操作类型：create（单条或 tasks[] 批量创建）、update（更新状态/字段/依赖）、list、get、delete（墓碑删除）、clear（清空重置）",
	}),
	subject: Type.Optional(Type.String({ description: "单条 create 时的任务标题，或 update 时的新标题" })),
	description: Type.Optional(Type.String({ description: "任务详细说明" })),
	activeForm: Type.Optional(Type.String({ description: "in_progress 状态的进行中文案" })),
	status: Type.Optional(
		StringEnum(["pending", "in_progress", "completed", "deleted"] as const, {
			description: "update 时的目标状态（pending → in_progress → completed，或 deleted）",
		}),
	),
	id: Type.Optional(Type.Number({ description: "update / get / delete 时的任务 ID" })),
	blockedBy: Type.Optional(Type.Array(Type.Number(), { description: "create 时的初始依赖 ID 列表" })),
	addBlockedBy: Type.Optional(Type.Array(Type.Number(), { description: "update 时追加的依赖 ID 列表" })),
	removeBlockedBy: Type.Optional(Type.Array(Type.Number(), { description: "update 时移除的依赖 ID 列表" })),
	includeDeleted: Type.Optional(Type.Boolean({ description: "list 时是否包含已删除（deleted）任务，默认 false" })),
	tasks: Type.Optional(
		Type.Array(CreateTaskItemSchema, {
			description: "批量创建多个互不依赖的任务；与 subject 二选一",
		}),
	),
});

export type DevTodoParams = Static<typeof DevTodoParamsSchema>;

export const DEV_TODO_PROMPT_SNIPPET =
	"管理多步骤任务清单（dev_todo）：跨多轮对话持续拆解、同步转向并重置新任务清单";

export const DEV_TODO_PROMPT_GUIDELINES: string[] = [
	"复杂或 3 步以上的开发/排查/优化任务优先使用 `dev_todo`（若其他 todo 工具同时可用，同一任务内保持只用一套，优先 `dev_todo`）；单步极简操作或纯问答可跳过。",
	"严禁只在首个 prompt 创建或更新 todos：整个会话的多轮对话期间都必须持续同步任务状态；开工前先标 `in_progress`（同时只保持 1 项进行中），完成后立即标 `completed`，测试失败或有阻塞时不得标完成。",
	"中途用户新 prompt 调整任务方向、缩小/扩大范围或更换方案时，必须立即更新 todo 清单：用 `delete` 删除过时旧项、`update` 修正目标，并 `create` 新方向的子任务，严禁继续沿用旧清单走过场。",
	"上一项任务全部完成后，若用户新 prompt 提出新功能、新问题或新工作流，必须先 `clear` 清空旧清单，再为新任务重新 `create` 新的 todos，严禁停留在旧已完成清单上不再建单。",
];

const DEV_TODO_DESCRIPTION = `内置多步骤任务清单工具，用于跨多轮对话规划和追踪执行进度，结果持久化在当前会话分支并在输入框上方实时展示。

操作：
- create：传 subject 创建单条，或传 tasks[] 一次批量创建多条独立任务。
- update：传 id 及变更字段（status / subject / description / activeForm / addBlockedBy / removeBlockedBy）。
- list：查看当前任务（默认隐藏 deleted，可按 status 过滤）。
- get：按 id 查看单条任务详情。
- delete：按 id 标记为 deleted（软删除）。
- clear：清空全部任务并重置编号（开启全新任务前优先使用）。

防遗忘铁律：
1. 不要只在首个 prompt 维护 todos，后续每轮推进都要实时更新状态。
2. 中途 prompt 调整任务方向时，立即同步 delete/update 旧项并 create 新项，绝不沿用过时清单。
3. 首个任务全部完成后，新 prompt 提出新需求时必须先 clear 再 create 新清单。`;

// ── 纯状态机（无副作用，便于单测） ─────────────────────────────

export function emptyState(): DevTodoState {
	return { tasks: [], nextId: 1 };
}

function cloneTasks(tasks: readonly DevTodoTask[]): DevTodoTask[] {
	return tasks.map((t) => ({
		...t,
		...(t.blockedBy ? { blockedBy: [...t.blockedBy] } : {}),
	}));
}

function hasCycle(tasks: readonly DevTodoTask[], targetId: number, candidateDeps: readonly number[]): boolean {
	const adj = new Map<number, number[]>();
	for (const t of tasks) {
		if (t.status === "deleted") continue;
		adj.set(t.id, t.id === targetId ? [...candidateDeps] : [...(t.blockedBy ?? [])]);
	}
	const visited = new Set<number>();
	const stack = [...candidateDeps];
	while (stack.length > 0) {
		const cur = stack.pop()!;
		if (cur === targetId) return true;
		if (visited.has(cur)) continue;
		visited.add(cur);
		for (const next of adj.get(cur) ?? []) stack.push(next);
	}
	return false;
}

function formatTaskLine(task: DevTodoTask): string {
	const icon =
		task.status === "completed" ? "[✓]" :
		task.status === "in_progress" ? "[◐]" :
		task.status === "deleted" ? "[×]" : "[ ]";
	const suffix = task.status === "in_progress" && task.activeForm ? ` (${task.activeForm})` : "";
	const deps = task.blockedBy?.length ? ` [blockedBy: ${task.blockedBy.map((d) => `#${d}`).join(", ")}]` : "";
	return `${icon} #${task.id}: ${task.subject}${suffix}${deps}`;
}

export interface MutationOutcome {
	state: DevTodoState;
	text: string;
	changed: boolean;
	error?: string;
}

export function applyDevTodoMutation(prev: DevTodoState, params: DevTodoParams): MutationOutcome {
	const tasks = cloneTasks(prev.tasks);
	let nextId = prev.nextId;

	const fail = (message: string): MutationOutcome => ({
		state: prev,
		text: `错误：${message}`,
		changed: false,
		error: message,
	});

	switch (params.action) {
		case "create": {
			const hasBatch = Array.isArray(params.tasks) && params.tasks.length > 0;
			if (hasBatch && params.subject) {
				return fail("create 时不能同时传 subject 和 tasks[]");
			}
			if (!hasBatch && !params.subject?.trim()) {
				return fail("create 需要提供非空 subject 或 tasks[]");
			}

			const specs = hasBatch
				? params.tasks!
				: [{
					subject: params.subject!,
					description: params.description,
					activeForm: params.activeForm,
					blockedBy: params.blockedBy,
				}];

			const created: DevTodoTask[] = [];
			for (const spec of specs) {
				const subject = spec.subject?.trim();
				if (!subject) return fail("任务 subject 不能为空");
				const deps = spec.blockedBy?.length ? [...new Set(spec.blockedBy)] : undefined;
				if (deps) {
					for (const depId of deps) {
						const dep = tasks.find((t) => t.id === depId);
						if (!dep) return fail(`blockedBy 中的 #${depId} 不存在`);
						if (dep.status === "deleted") return fail(`blockedBy 中的 #${depId} 已删除`);
					}
				}
				const item: DevTodoTask = {
					id: nextId++,
					subject,
					status: "pending",
					...(spec.description?.trim() ? { description: spec.description.trim() } : {}),
					...(spec.activeForm?.trim() ? { activeForm: spec.activeForm.trim() } : {}),
					...(deps ? { blockedBy: deps } : {}),
				};
				tasks.push(item);
				created.push(item);
			}

			const summary = created.length === 1
				? `已创建任务 #${created[0]!.id}：${created[0]!.subject}`
				: `已批量创建 ${created.length} 项任务：\n${created.map(formatTaskLine).join("\n")}`;
			return { state: { tasks, nextId }, text: summary, changed: true };
		}

		case "update": {
			if (params.id === undefined) return fail("update 需要提供任务 id");
			const task = tasks.find((t) => t.id === params.id);
			if (!task) return fail(`未找到任务 #${params.id}`);
			if (task.status === "deleted") return fail(`任务 #${params.id} 已删除，无法更新`);

			const hasField =
				params.status !== undefined ||
				params.subject !== undefined ||
				params.description !== undefined ||
				params.activeForm !== undefined ||
				params.addBlockedBy !== undefined ||
				params.removeBlockedBy !== undefined;
			if (!hasField) return fail("update 至少需要提供一个待修改字段（如 status、subject、activeForm 等）");

			let changed = false;
			if (params.subject !== undefined) {
				const next = params.subject.trim();
				if (!next) return fail("subject 不能为空");
				if (next !== task.subject) {
					task.subject = next;
					changed = true;
				}
			}
			if (params.description !== undefined) {
				const next = params.description.trim() || undefined;
				if (next !== task.description) {
					task.description = next;
					changed = true;
				}
			}
			if (params.activeForm !== undefined) {
				const next = params.activeForm.trim() || undefined;
				if (next !== task.activeForm) {
					task.activeForm = next;
					changed = true;
				}
			}
			if (params.addBlockedBy?.length || params.removeBlockedBy?.length) {
				const depSet = new Set(task.blockedBy ?? []);
				for (const depId of params.addBlockedBy ?? []) {
					if (depId === task.id) return fail(`任务 #${task.id} 不能依赖自身`);
					const dep = tasks.find((t) => t.id === depId);
					if (!dep) return fail(`addBlockedBy 中的 #${depId} 不存在`);
					if (dep.status === "deleted") return fail(`addBlockedBy 中的 #${depId} 已删除`);
					depSet.add(depId);
				}
				for (const depId of params.removeBlockedBy ?? []) depSet.delete(depId);
				const nextDeps = [...depSet];
				if (hasCycle(tasks, task.id, nextDeps)) return fail(`依赖关系存在循环（涉及 #${task.id}）`);
				const prevDeps = task.blockedBy ?? [];
				if (nextDeps.length !== prevDeps.length || nextDeps.some((v, idx) => v !== prevDeps[idx])) {
					task.blockedBy = nextDeps.length > 0 ? nextDeps : undefined;
					changed = true;
				}
			}
			if (params.status !== undefined && params.status !== task.status) {
				task.status = params.status;
				changed = true;
			}

			if (!changed) {
				return { state: prev, text: `任务 #${task.id} 无变化：${formatTaskLine(task)}`, changed: false };
			}
			return { state: { tasks, nextId }, text: `已更新任务 #${task.id}：${formatTaskLine(task)}`, changed: true };
		}

		case "delete": {
			if (params.id === undefined) return fail("delete 需要提供任务 id");
			const task = tasks.find((t) => t.id === params.id);
			if (!task) return fail(`未找到任务 #${params.id}`);
			if (task.status === "deleted") {
				return { state: prev, text: `任务 #${task.id} 已经是 deleted 状态`, changed: false };
			}
			task.status = "deleted";
			return { state: { tasks, nextId }, text: `已删除任务 #${task.id}：${task.subject}`, changed: true };
		}

		case "clear": {
			const count = tasks.filter((t) => t.status !== "deleted").length;
			return { state: emptyState(), text: `已清空任务清单（原 ${count} 项）`, changed: true };
		}

		case "get": {
			if (params.id === undefined) return fail("get 需要提供任务 id");
			const task = tasks.find((t) => t.id === params.id);
			if (!task) return fail(`未找到任务 #${params.id}`);
			const lines = [formatTaskLine(task)];
			if (task.description) lines.push(`说明：${task.description}`);
			return { state: prev, text: lines.join("\n"), changed: false };
		}

		case "list": {
			const visible = tasks.filter((t) => {
				if (!params.includeDeleted && t.status === "deleted") return false;
				if (params.status && t.status !== params.status) return false;
				return true;
			});
			if (visible.length === 0) {
				return { state: prev, text: "当前没有待办任务。", changed: false };
			}
			return { state: prev, text: visible.map(formatTaskLine).join("\n"), changed: false };
		}
	}
}

// ── 动态防遗忘提醒生成 ────────────────────────────────────────

export function buildTurnReminder(state: DevTodoState): string {
	const visible = state.tasks.filter((t) => t.status !== "deleted");
	if (visible.length === 0) {
		return [
			"## 本轮 Todo 状态提醒（dev_todo）",
			"- 当前待办清单为空。若本轮是 3 步以上的开发、排查、重构、测试或优化任务，请先调用 `dev_todo` 创建任务清单并按进度持续更新；单步极简改动或纯问答可跳过。",
		].join("\n");
	}

	const completed = visible.filter((t) => t.status === "completed");
	const active = visible.filter((t) => t.status !== "completed");

	if (active.length === 0) {
		return [
			"## 本轮 Todo 状态提醒（dev_todo）",
			`- 当前清单中的 ${completed.length} 项任务已全部完成。`,
			"- **重要**：若本轮用户 prompt 要求开发新功能、修复新问题或启动新任务，请务必先调用 `dev_todo` 执行 `clear` 清空旧清单，再为新任务 `create` 新的 todos；不要停留在旧已完成清单上不再建单。",
		].join("\n");
	}

	const preview = active.slice(0, 6).map(formatTaskLine).join("\n");
	const more = active.length > 6 ? `\n... 另有 ${active.length - 6} 项未完成` : "";
	return [
		"## 本轮 Todo 状态提醒（dev_todo）",
		`- 当前仍有 ${active.length} 项未完成（已完成 ${completed.length}/${visible.length}）：`,
		preview + more,
		"- **继续原任务**：按进度实时 `update` 状态（开工前标 `in_progress`，完成后立即标 `completed`），不要只在首个 prompt 更新。",
		"- **中途改向/改需求**：若本轮用户 prompt 调整了任务方向、范围或方案，必须立即用 `delete`/`update`/`create` 同步改写清单，严禁继续沿用过时旧项走过场。",
		"- **开启全新任务**：若本轮切换为完全独立的新需求，请先 `clear` 再为新任务 `create` 新清单。",
	].join("\n");
}

// ── 会话回放 ──────────────────────────────────────────────────

export function replayDevTodoFromBranch(ctx: ExtensionContext): DevTodoState {
	let state = emptyState();
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type === "custom" && entry.customType === DEV_TODO_STATE_ENTRY) {
			const data = entry.data as DevTodoDetails | undefined;
			if (data && Array.isArray(data.tasks) && typeof data.nextId === "number") {
				state = { tasks: cloneTasks(data.tasks), nextId: data.nextId };
			}
			continue;
		}
		if (entry.type === "message") {
			const msg = entry.message;
			if (msg.role === "toolResult" && msg.toolName === DEV_TODO_TOOL_NAME) {
				const details = msg.details as DevTodoDetails | undefined;
				if (details && Array.isArray(details.tasks) && typeof details.nextId === "number" && !details.error) {
					state = { tasks: cloneTasks(details.tasks), nextId: details.nextId };
				}
			}
		}
	}
	return state;
}

// ── 输入框上方实时悬浮面板 ────────────────────────────────────

class DevTodoOverlay {
	private uiCtx: ExtensionUIContext | undefined;
	private tui: TUI | undefined;
	private registered = false;
	private collapsed = false;
	private getState: () => DevTodoState;

	constructor(getState: () => DevTodoState) {
		this.getState = getState;
	}

	setUICtx(ctx: ExtensionUIContext | undefined): void {
		if (ctx !== this.uiCtx) {
			this.uiCtx = ctx;
			this.registered = false;
			this.tui = undefined;
		}
	}

	isRegistered(): boolean {
		return this.registered;
	}

	toggleCollapse(): void {
		this.collapsed = !this.collapsed;
		this.tui?.requestRender(true);
	}

	dispose(): void {
		if (this.uiCtx && this.registered) {
			try {
				this.uiCtx.setWidget(DEV_TODO_WIDGET_KEY, undefined);
			} catch {
				// 忽略已失效的 uiCtx
			}
		}
		this.registered = false;
		this.tui = undefined;
	}

	update(): void {
		if (!this.uiCtx) return;
		const visible = this.getState().tasks.filter((t) => t.status !== "deleted");
		if (visible.length === 0) {
			this.dispose();
			return;
		}

		if (!this.registered) {
			this.uiCtx.setWidget(
				DEV_TODO_WIDGET_KEY,
				(tui, factoryTheme) => {
					this.tui = tui;
					return {
						render: (width: number) => this.render(this.uiCtx?.theme ?? factoryTheme, width),
						invalidate: () => {},
						handleMouse: (event: TuiMouseEvent): TuiMouseEventResult | undefined => {
							if (event.type === "click" && event.button === "left" && !event.ctrl && !event.alt && !event.shift && event.y === 0) {
								this.toggleCollapse();
								return { handled: true };
							}
							return undefined;
						},
					};
				},
				{ placement: "aboveEditor" },
			);
			this.registered = true;
		} else {
			this.tui?.requestRender();
		}
	}

	private render(theme: Theme, width: number): string[] {
		const visible = this.getState().tasks.filter((t) => t.status !== "deleted");
		if (visible.length === 0) return [];

		const completed = visible.filter((t) => t.status === "completed");
		const inProgress = visible.filter((t) => t.status === "in_progress");
		const pending = visible.filter((t) => t.status === "pending");
		const hasActive = inProgress.length > 0 || pending.length > 0;

		const headColor = hasActive ? "accent" : "dim";
		const headIcon = hasActive ? "●" : "✓";
		const heading = truncateToWidth(
			`${theme.fg(headColor, headIcon)} ${theme.fg(headColor, `Dev Todos (${completed.length}/${visible.length})`)}`,
			width,
			"…",
		);

		if (this.collapsed) {
			return [
				heading,
				truncateToWidth(`${theme.fg("dim", "└─")} ${theme.fg("dim", "按 Alt+T 或点击标题展开")}`, width, "…"),
				"",
			];
		}

		const ordered = [...inProgress, ...pending, ...completed];
		const budget = Math.max(1, MAX_WIDGET_LINES - 1);
		const shown = ordered.slice(0, budget);
		const hidden = ordered.length - shown.length;

		const lines = [heading];
		for (const task of shown) {
			let line: string;
			if (task.status === "in_progress") {
				const label = task.activeForm ? `${task.subject} — ${task.activeForm}` : task.subject;
				line = `  ${theme.fg("accent", "◐")} ${theme.fg("accent", `#${task.id}`)} ${theme.fg("text", label)}`;
			} else if (task.status === "completed") {
				line = `  ${theme.fg("success", "✓")} ${theme.fg("dim", `#${task.id}`)} ${theme.strikethrough(theme.fg("dim", task.subject))}`;
			} else {
				line = `  ${theme.fg("dim", "○")} ${theme.fg("muted", `#${task.id}`)} ${theme.fg("text", task.subject)}`;
			}
			lines.push(truncateToWidth(line, width, "…"));
		}

		if (hidden > 0) {
			lines.push(truncateToWidth(`  ${theme.fg("dim", `+${hidden} 项未展开（运行 /${DEV_TODO_COMMAND_NAME} 查看全部）`)}`, width, "…"));
		}
		lines.push("");
		return lines;
	}
}

// ── 扩展入口 ──────────────────────────────────────────────────

export default function (pi: ExtensionAPI) {
	let state: DevTodoState = emptyState();
	const overlay = new DevTodoOverlay(() => state);

	const syncFromBranch = (ctx: ExtensionContext) => {
		state = replayDevTodoFromBranch(ctx);
		if (ctx.hasUI) {
			overlay.setUICtx(ctx.ui);
			overlay.update();
		}
	};

	pi.on("session_start", async (_event, ctx) => syncFromBranch(ctx));
	pi.on("session_compact", async (_event, ctx) => syncFromBranch(ctx));
	pi.on("session_tree", async (_event, ctx) => syncFromBranch(ctx));
	pi.on("session_shutdown", async () => {
		overlay.dispose();
		overlay.setUICtx(undefined);
	});

	pi.registerTool(
		defineTool({
			name: DEV_TODO_TOOL_NAME,
			label: "Dev Todo",
			description: DEV_TODO_DESCRIPTION,
			promptSnippet: DEV_TODO_PROMPT_SNIPPET,
			promptGuidelines: DEV_TODO_PROMPT_GUIDELINES,
			defaultActive: true,
			parameters: DevTodoParamsSchema,

			async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
				const outcome = applyDevTodoMutation(state, params);
				state = outcome.state;
				const details: DevTodoDetails = {
					action: params.action,
					tasks: cloneTasks(state.tasks),
					nextId: state.nextId,
					...(outcome.error ? { error: outcome.error } : {}),
				};
				if (outcome.changed) {
					pi.appendEntry(DEV_TODO_STATE_ENTRY, details);
					if (ctx.hasUI) {
						overlay.setUICtx(ctx.ui);
						overlay.update();
					}
				}
				return {
					content: [{ type: "text", text: outcome.text }],
					details,
				};
			},

			renderCall(args, theme) {
				const action = args.action ?? "list";
				const detail =
					action === "create"
						? (args.tasks?.length ? `${args.tasks.length} 项任务` : args.subject ?? "")
						: args.id !== undefined
							? `#${args.id}${args.status ? ` → ${args.status}` : ""}`
							: "";
				return new Text(
					`${theme.fg("toolTitle", "dev_todo")} ${theme.fg("accent", action)}${detail ? ` ${theme.fg("dim", detail)}` : ""}`,
					0,
					0,
				);
			},

			renderResult(result, _opts, theme) {
				const text = result.content.find((c) => c.type === "text")?.text ?? "";
				const firstLine = text.split("\n")[0] ?? "";
				const details = result.details as DevTodoDetails | undefined;
				const color = details?.error ? "error" : "muted";
				return new Text(theme.fg(color, firstLine), 0, 0);
			},
		}),
	);

	pi.registerShortcut("alt+t", {
		description: "折叠或展开 Dev Todos 面板",
		handler: (ctx) => {
			if (!ctx.hasUI || !overlay.isRegistered()) return;
			overlay.toggleCollapse();
		},
	});

	pi.registerCommand(DEV_TODO_COMMAND_NAME, {
		description: "查看当前会话分支的全部 dev_todo 任务清单",
		handler: async (_args, ctx) => {
			if (!ctx.hasUI) {
				ctx.ui.notify(`/${DEV_TODO_COMMAND_NAME} 需要交互式界面`, "error");
				return;
			}
			const visible = state.tasks.filter((t) => t.status !== "deleted");
			if (visible.length === 0) {
				ctx.ui.notify("当前没有待办任务。", "info");
				return;
			}
			const inProgress = visible.filter((t) => t.status === "in_progress");
			const pending = visible.filter((t) => t.status === "pending");
			const completed = visible.filter((t) => t.status === "completed");

			const lines: string[] = [
				`Dev Todos：已完成 ${completed.length}/${visible.length} · 进行中 ${inProgress.length} · 待办 ${pending.length}`,
			];
			if (inProgress.length > 0) {
				lines.push("── 进行中 ──", ...inProgress.map(formatTaskLine));
			}
			if (pending.length > 0) {
				lines.push("── 待办 ──", ...pending.map(formatTaskLine));
			}
			if (completed.length > 0) {
				lines.push("── 已完成 ──", ...completed.map(formatTaskLine));
			}
			ctx.ui.notify(lines.join("\n"), "info");
		},
	});
}
