import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
let entry;
try {
	entry = import.meta.resolve("@earendil-works/pi-coding-agent");
} catch (error) {
	if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
	const globalModules = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
	entry = pathToFileURL(path.join(globalModules, "@earendil-works/pi-coding-agent/dist/index.js")).href;
}

const { loadExtensions } = await import(new URL("./core/extensions/loader.js", entry));
const { initTheme, theme } = await import(new URL("./modes/interactive/theme/theme.js", entry));
initTheme("dark", false);

async function loadDevTodo() {
	const loaded = await loadExtensions([path.join(root, "extensions/dev-todo.ts")], root);
	assert.deepEqual(loaded.errors, [], "dev-todo.ts must load cleanly");
	return loaded;
}

function makeMockCtx(branchEntries = []) {
	const widgets = new Map();
	const notifications = [];
	const renders = { count: 0, forced: 0 };
	const tui = {
		requestRender(force = false) {
			renders.count++;
			if (force) renders.forced++;
		},
	};
	const ctx = {
		hasUI: true,
		sessionManager: {
			getBranch: () => branchEntries,
		},
		ui: {
			theme,
			notify(message, level) {
				notifications.push({ message, level });
			},
			setWidget(key, factory) {
				if (!factory) {
					widgets.delete(key);
					return;
				}
				widgets.set(key, factory(tui, theme));
			},
		},
	};
	return { ctx, widgets, notifications, renders };
}

test("dev_todo loads with non-conflicting name, /dev-todos command, alt+t shortcut, and anti-drift guidelines", async () => {
	const loaded = await loadDevTodo();
	const ext = loaded.extensions[0];
	const tool = ext.tools.get("dev_todo")?.definition;
	assert.ok(tool, "registers dev_todo tool");
	assert.equal(ext.tools.has("todo"), false, "must not collide with third-party todo tool");
	assert.ok(ext.commands.has("dev-todos"), "registers /dev-todos command");
	assert.equal(ext.commands.has("todos"), false, "must not collide with third-party /todos command");
	assert.ok(ext.shortcuts.has("alt+t"), "registers alt+t collapse shortcut");

	const guidanceText = tool.promptGuidelines.join("\n");
	assert.ok(guidanceText.includes("首个 prompt"), "warns against only updating on the first prompt");
	assert.ok(guidanceText.includes("调整任务方向"), "warns about updating todos on mid-task direction change");
	assert.ok(guidanceText.includes("clear"), "warns about clearing and recreating todos for new tasks");
});

test("dev_todo supports batch create, update, blockedBy cycle guard, delete, list, get, clear and live widget", async () => {
	const loaded = await loadDevTodo();
	const ext = loaded.extensions[0];
	const tool = ext.tools.get("dev_todo").definition;
	const entries = [];
	loaded.runtime.appendEntry = (customType, data) => {
		entries.push({ type: "custom", customType, data });
	};
	const { ctx, widgets, notifications, renders } = makeMockCtx(entries);

	// 批量创建
	const created = await tool.execute(
		"c1",
		{
			action: "create",
			tasks: [
				{ subject: "阅读现状", activeForm: "正在阅读现状" },
				{ subject: "编写实现" },
			],
		},
		undefined,
		undefined,
		ctx,
	);
	assert.equal(created.details.tasks.length, 2);
	assert.equal(entries.length, 1);
	assert.equal(widgets.size, 1, "live widget should register after create");

	// 更新状态与依赖，以及循环依赖拦截
	const started = await tool.execute(
		"c2",
		{ action: "update", id: 1, status: "in_progress", activeForm: "正在核查代码" },
		undefined,
		undefined,
		ctx,
	);
	assert.equal(started.details.tasks[0].status, "in_progress");

	const depAdded = await tool.execute(
		"c3",
		{ action: "update", id: 2, addBlockedBy: [1] },
		undefined,
		undefined,
		ctx,
	);
	assert.deepEqual(depAdded.details.tasks[1].blockedBy, [1]);

	const cycle = await tool.execute(
		"c4",
		{ action: "update", id: 1, addBlockedBy: [2] },
		undefined,
		undefined,
		ctx,
	);
	assert.ok(cycle.details.error?.includes("循环"), "must reject dependency cycles");

	// 渲染面板并验证点击标题折叠/展开
	const widget = widgets.get("dev-todos-panel");
	const expanded = widget.render(80).join("\n");
	assert.ok(expanded.includes("Dev Todos (0/2)"));
	assert.ok(expanded.includes("正在核查代码"));

	widget.handleMouse({ type: "click", button: "left", y: 0, x: 2 });
	assert.equal(renders.forced, 1);
	const collapsed = widget.render(80).join("\n");
	assert.ok(collapsed.includes("Alt+T"));

	// /dev-todos 命令输出分组摘要
	await ext.commands.get("dev-todos").handler("", ctx);
	assert.equal(notifications.length, 1);
	assert.ok(notifications[0].message.includes("进行中 1"));
	assert.ok(notifications[0].message.includes("待办 1"));

	// 删除与清空后隐藏面板
	const del = await tool.execute("c5", { action: "delete", id: 2 }, undefined, undefined, ctx);
	assert.equal(del.details.tasks[1].status, "deleted");

	const cleared = await tool.execute("c6", { action: "clear" }, undefined, undefined, ctx);
	assert.equal(cleared.details.tasks.length, 0);
	assert.equal(widgets.size, 0, "widget must hide when list is empty");
});

test("turn-reminders.ts independently injects todo anti-drift and dev_ask clarification reminders on before_agent_start", async () => {
	const loaded = await loadExtensions(
		[path.join(root, "extensions/dev-todo.ts"), path.join(root, "extensions/turn-reminders.ts")],
		root,
	);
	assert.deepEqual(loaded.errors, []);

	const todoExt = loaded.extensions[0];
	const reminderExt = loaded.extensions[1];
	assert.equal(
		todoExt.handlers.get("before_agent_start")?.length ?? 0,
		0,
		"dev-todo.ts must not duplicate before_agent_start once extracted to turn-reminders.ts",
	);

	const beforeStart = reminderExt.handlers.get("before_agent_start")?.[0];
	assert.ok(beforeStart, "turn-reminders.ts registers before_agent_start hook");

	const tool = todoExt.tools.get("dev_todo").definition;
	const entries = [];
	loaded.runtime.appendEntry = (customType, data) => {
		entries.push({ type: "custom", customType, data });
	};
	const { ctx } = makeMockCtx(entries);

	// 1. 空状态：通过 message(display:false) 注入，不改 systemPrompt（保留 Prompt Cache），同时包含 Todo + 澄清提醒
	const emptyRes = await beforeStart({ systemPrompt: "BASE" }, ctx);
	assert.equal(emptyRes.systemPrompt, undefined, "must not overwrite systemPrompt so prompt cache stays intact");
	assert.equal(emptyRes.message?.customType, "turn-reminders");
	assert.equal(emptyRes.message?.display, false);
	assert.ok(emptyRes.message.content.includes("当前待办清单为空"));
	assert.ok(emptyRes.message.content.includes("本轮澄清确认提醒"));
	assert.ok(emptyRes.message.content.includes("dev_ask"));
	assert.ok(emptyRes.message.content.includes("其他可用的 ask 类工具"));
	assert.ok(emptyRes.message.content.includes("纯文本提问"));
	assert.ok(emptyRes.message.content.includes("旧文档"));

	// 2. 有未完成项：提醒继续更新 & 中途改向时同步 delete/update/create，同时仍带澄清提醒
	await tool.execute("t1", { action: "create", subject: "实现核心逻辑" }, undefined, undefined, ctx);
	const activeRes = await beforeStart({ systemPrompt: "BASE" }, ctx);
	assert.equal(activeRes.systemPrompt, undefined);
	assert.equal(activeRes.message?.display, false);
	assert.ok(activeRes.message.content.includes("仍有 1 项未完成"));
	assert.ok(activeRes.message.content.includes("中途改向/改需求"));
	assert.ok(activeRes.message.content.includes("不要只在首个 prompt 更新"));
	assert.ok(activeRes.message.content.includes("本轮澄清确认提醒"));

	// 3. 全部完成：提醒新功能前先 clear 再 create，同时仍带澄清提醒
	await tool.execute("t2", { action: "update", id: 1, status: "completed" }, undefined, undefined, ctx);
	const doneRes = await beforeStart({ systemPrompt: "BASE" }, ctx);
	assert.equal(doneRes.systemPrompt, undefined);
	assert.equal(doneRes.message?.display, false);
	assert.ok(doneRes.message.content.includes("已全部完成"));
	assert.ok(doneRes.message.content.includes("clear"));
	assert.ok(doneRes.message.content.includes("不要停留在旧已完成清单上不再建单"));
	assert.ok(doneRes.message.content.includes("本轮澄清确认提醒"));
});

test("session_start / session_compact / session_tree replay persisted dev_todo state and restore widget", async () => {
	const entries = [
		{
			type: "custom",
			customType: "dev-todo-state",
			data: {
				action: "create",
				nextId: 3,
				tasks: [
					{ id: 1, subject: "旧任务一", status: "completed" },
					{ id: 2, subject: "旧任务二", status: "in_progress", activeForm: "正在收尾" },
				],
			},
		},
	];
	const loaded = await loadDevTodo();
	const ext = loaded.extensions[0];
	const { ctx, widgets } = makeMockCtx(entries);

	const onStart = ext.handlers.get("session_start")?.[0];
	await onStart({}, ctx);
	assert.equal(widgets.size, 1, "widget should restore from session branch");
	const rendered = widgets.get("dev-todos-panel").render(80).join("\n");
	assert.ok(rendered.includes("Dev Todos (1/2)"));
	assert.ok(rendered.includes("正在收尾"));

	// 验证已完成任务仅对标题调用 theme.strikethrough，不对 #id 调用
	const struck = [];
	const spyTheme = Object.create(theme);
	spyTheme.strikethrough = (text) => {
		struck.push(text);
		return `\x1b[9m${text}\x1b[29m`;
	};
	ctx.ui.theme = spyTheme;
	const spyRendered = widgets.get("dev-todos-panel").render(80).join("\n");
	assert.equal(struck.length, 1);
	assert.ok(struck[0].includes("旧任务一"), "completed task subject should have strikethrough");
	assert.ok(!struck[0].includes("#1"), "completed task #id must not have strikethrough");
	assert.ok(spyRendered.includes("\x1b[9m") && spyRendered.includes("旧任务一"));
	assert.ok(!spyRendered.includes("\x1b[9m#1"));
});

test("workflow execution prompts and APPEND_SYSTEM reinforce todo discipline", async () => {
	const extensions = await loadExtensions([
		path.join(root, "extensions/pre-check.ts"),
		path.join(root, "extensions/dev-prompts.ts"),
		path.join(root, "extensions/perf-deep-optimize.ts"),
	], root);
	assert.deepEqual(extensions.errors, []);

	const findCmd = (name) => extensions.extensions
		.flatMap((ext) => [...ext.commands.values()])
		.find((cmd) => cmd.name === name);

	// 验证 /dev-pre-check 确认开工后发送的执行提示词包含 todo 防遗忘纪律
	const preMessages = [];
	const preHiddenMessages = [];
	const preEntries = [];
	let preDialogIdx = 0;
	const preDialogs = ["是 — 意图正确，开始执行", "不举行太阳议会", "1. 普通版"];
	extensions.runtime.sendMessage = (message, options) => {
		preHiddenMessages.push({ message, options });
	};
	extensions.runtime.sendUserMessage = (content) => {
		preMessages.push(content);
		preEntries.push({
			type: "message",
			timestamp: new Date(Date.now() + 1).toISOString(),
			message: { role: "assistant", content: [{ type: "text", text: "初版意图复述" }] },
		});
	};
	await findCmd("dev-pre-check").handler("实现功能 A", {
		cwd: root,
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getEntries: () => preEntries },
		ui: { notify() {}, custom: () => Promise.resolve(preDialogs[preDialogIdx++]) },
	});
	assert.equal(preMessages.length, 2);
	assert.equal(preHiddenMessages.length, 2);
	assert.ok(preMessages[1].includes("dev_todo"));
	assert.ok(preMessages[1].includes("不要只在首个 prompt 维护"));
	assert.ok(preMessages[1].includes("调整任务方向"));
	assert.ok(preMessages[1].includes("clear"));

	// 验证 /dev-feat 执行提示词包含 todo 防遗忘纪律
	const featMessages = [];
	const featEntries = [];
	extensions.runtime.sendUserMessage = (content) => {
		featMessages.push(content);
		featEntries.push({
			type: "message",
			timestamp: new Date(Date.now() + 1).toISOString(),
			message: { role: "assistant", content: [{ type: "text", text: "已复述" }] },
		});
	};
	await findCmd("dev-feat").handler("实现功能 B", {
		cwd: root,
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getEntries: () => featEntries },
		ui: { notify() {}, custom: () => Promise.resolve("是 — 意图正确，开始执行") },
	});
	assert.equal(featMessages.length, 2);
	assert.ok(featMessages[1].includes("dev_todo"));
	assert.ok(featMessages[1].includes("不要只在首个 prompt 维护"));

	// 验证 /perf-deep-optimize 执行提示词包含 todo 防遗忘纪律
	const perfMessages = [];
	const perfEntries = [];
	let dialogIdx = 0;
	extensions.runtime.sendUserMessage = (content) => {
		perfMessages.push(content);
		perfEntries.push({
			type: "message",
			timestamp: new Date(Date.now() + 1).toISOString(),
			message: { role: "assistant", content: [{ type: "text", text: "边界确认\n[PERF-OPT:APPROVED]" }] },
		});
	};
	await findCmd("perf-deep-optimize").handler("src/core", {
		cwd: root,
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getEntries: () => perfEntries },
		ui: {
			notify() {},
			custom: () => Promise.resolve(dialogIdx++ === 0 ? "性能与内存平衡（推荐）" : "仅优化内部实现（推荐）"),
		},
	});
	assert.equal(perfMessages.length, 2);
	assert.ok(perfMessages[1].includes("dev_todo"));
	assert.ok(perfMessages[1].includes("调整任务方向"));

	// 验证 APPEND_SYSTEM.md 包含 todo 三条防遗忘纪律与现状/决策分离原则
	const appendSystem = readFileSync(path.join(root, "prompts/APPEND_SYSTEM.md"), "utf8");
	assert.ok(appendSystem.includes("任务清单纪律"));
	assert.ok(appendSystem.includes("禁止只在首个 prompt 维护 todos"));
	assert.ok(appendSystem.includes("中途转向必须重排清单"));
	assert.ok(appendSystem.includes("新任务必须清空重建"));
	assert.ok(appendSystem.includes("查清现状与需求决策分开"));
	assert.ok(appendSystem.includes("旧文档"));
});
