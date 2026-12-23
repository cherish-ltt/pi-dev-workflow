import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

function createCustomQueue(responses) {
	let idx = 0;
	return () => {
		const next = responses[idx++];
		if (next instanceof Error) return Promise.reject(next);
		return Promise.resolve(next);
	};
}

test("perf-deep-optimize collects strategy and depth locally via dev_ask before sending any prompt", async () => {
	const extensions = await loadExtensions([path.join(root, "extensions/perf-deep-optimize.ts")], root);
	assert.deepEqual(extensions.errors, [], "perf-deep-optimize must load cleanly");
	const command = extensions.extensions[0].commands.get("perf-deep-optimize");

	// Esc 取消前置问卷时，零消息发送
	const cancelledMessages = [];
	extensions.runtime.sendUserMessage = (content) => cancelledMessages.push(content);
	await command.handler("优化解析器", {
		hasUI: true,
		ui: { notify() {}, custom: createCustomQueue(["速度优先（空间换时间）", undefined]) },
	});
	assert.equal(cancelledMessages.length, 0, "cancelling pre-questions must not send any prompt to model");

	// 正常完成 2 题前置问卷后，结果直接拼进阶段 1 与阶段 2 提示词
	const cases = [
		{ text: "已确认特殊约束\n[PERF-OPT:APPROVED]", expectedMessages: 2, context: "已确认特殊约束" },
		{ text: "用户取消优化\n[PERF-OPT:CANCELLED]", expectedMessages: 1 },
		{ text: "未带标记的输出", retryDecision: undefined, expectedMessages: 1 },
		{ text: "未带标记的输出", retryDecision: new Error("dialog failed"), rejects: /dialog failed/ },
	];

	for (const item of cases) {
		const messages = [];
		const entries = [];
		extensions.runtime.sendUserMessage = (content) => {
			messages.push(content);
			entries.push({
				type: "message",
				timestamp: new Date(Date.now() + 1).toISOString(),
				message: { role: "assistant", content: [{ type: "text", text: item.text }] },
			});
		};

		const queue = ["速度优先（空间换时间）", "可改 Public API"];
		if ("retryDecision" in item) queue.push(item.retryDecision);

		const ctx = {
			hasUI: true,
			isIdle: () => true,
			sessionManager: { getEntries: () => entries },
			ui: { notify() {}, custom: createCustomQueue(queue) },
		};

		if (item.rejects) {
			await assert.rejects(command.handler("优化解析器", ctx), item.rejects);
		} else {
			await command.handler("优化解析器", ctx);
			assert.equal(messages.length, item.expectedMessages);
			assert.ok(messages[0].includes("速度优先（空间换时间） — 全力压榨性能，允许增加可控内存占用换取更高速度。"));
			assert.ok(messages[0].includes("可改 Public API — 允许修改 Public API 签名，但必须保持输入/输出数据格式兼容。"));
			assert.ok(messages[0].includes("不要重复提问"));
			assert.ok(messages[0].includes("遵守原逻辑"));
			assert.ok(messages[0].includes("允许突破限制"));
			if (item.context) {
				assert.ok(messages[1].includes("速度优先（空间换时间） — 全力压榨性能，允许增加可控内存占用换取更高速度。"));
				assert.ok(messages[1].includes("可改 Public API — 允许修改 Public API 签名，但必须保持输入/输出数据格式兼容。"));
				assert.ok(messages[1].includes(item.context));
				assert.ok(!messages[1].includes("[PERF-OPT:APPROVED]"));
			}
		}
	}
});

test("perf-deep-optimize loads latest deep-optimize and task-report-generator only after approval", async () => {
	const temp = mkdtempSync(path.join(tmpdir(), "pi-perf-opt-"));
	try {
		cpSync(path.join(root, "extensions"), path.join(temp, "extensions"), { recursive: true });
		mkdirSync(path.join(temp, "skills"), { recursive: true });
		cpSync(path.join(root, "skills", "deep-optimize"), path.join(temp, "skills", "deep-optimize"), { recursive: true });
		cpSync(path.join(root, "skills", "task-report-generator"), path.join(temp, "skills", "task-report-generator"), { recursive: true });

		const deepOptFile = path.join(temp, "skills", "deep-optimize", "SKILL.md");
		const reportFile = path.join(temp, "skills", "task-report-generator", "SKILL.md");
		const deepMarker = "deep-opt-live-revision";
		const reportMarker = "report-live-revision";
		writeFileSync(deepOptFile, `${readFileSync(deepOptFile, "utf8")}\n${deepMarker}\n`);
		writeFileSync(reportFile, `${readFileSync(reportFile, "utf8")}\n${reportMarker}\n`);

		const extensions = await loadExtensions([path.join(temp, "extensions/perf-deep-optimize.ts")], temp);
		assert.deepEqual(extensions.errors, []);
		const command = extensions.extensions[0].commands.get("perf-deep-optimize");

		const run = async (reply) => {
			const messages = [];
			const entries = [];
			extensions.runtime.sendUserMessage = (content) => {
				messages.push(content);
				entries.push({
					type: "message",
					timestamp: new Date(Date.now() + 1).toISOString(),
					message: { role: "assistant", content: [{ type: "text", text: reply }] },
				});
			};
			await command.handler("优化热路径", {
				cwd: temp,
				hasUI: true,
				isIdle: () => true,
				sessionManager: { getEntries: () => entries },
				ui: {
					notify() {},
					// 模拟剥离「（推荐）」后缀的返回值，确保仍能匹配到完整详情说明
					custom: createCustomQueue(["性能与内存平衡", "仅优化内部实现"]),
				},
			});
			return messages;
		};

		const cancelled = await run("已取消\n[PERF-OPT:CANCELLED]");
		assert.equal(cancelled.length, 1);
		assert.ok(cancelled[0].includes("性能与内存平衡（推荐） — 兼顾速度提升与内存控制，不明显增加内存占用。"));
		assert.ok(cancelled[0].includes("仅优化内部实现（推荐） — 严格保持 Public API 与输入/输出数据格式兼容，只优化内部算法与结构。"));
		assert.ok(!cancelled[0].includes(deepMarker), "must not load deep-optimize before approval");
		assert.ok(!cancelled[0].includes(reportMarker), "must not load task-report-generator before approval");

		const approved = await run("边界汇总\n[PERF-OPT:APPROVED]");
		assert.equal(approved.length, 2);
		assert.ok(approved[1].includes("性能与内存平衡（推荐） — 兼顾速度提升与内存控制，不明显增加内存占用。"));
		assert.ok(approved[1].includes("仅优化内部实现（推荐） — 严格保持 Public API 与输入/输出数据格式兼容，只优化内部算法与结构。"));
		assert.ok(approved[1].includes(deepMarker), "must load latest deep-optimize after approval");
		assert.ok(approved[1].includes(reportMarker), "must load latest task-report-generator after approval");
		assert.ok(approved[1].includes("边界汇总"));

		rmSync(reportFile);
		const missingReportMessages = [];
		const missingReportEntries = [];
		extensions.runtime.sendUserMessage = (content) => {
			missingReportMessages.push(content);
			missingReportEntries.push({
				type: "message",
				timestamp: new Date(Date.now() + 1).toISOString(),
				message: { role: "assistant", content: [{ type: "text", text: "边界汇总\n[PERF-OPT:APPROVED]" }] },
			});
		};
		await assert.rejects(command.handler("优化热路径", {
			cwd: temp,
			hasUI: true,
			isIdle: () => true,
			sessionManager: { getEntries: () => missingReportEntries },
			ui: {
				notify() {},
				custom: createCustomQueue(["性能与内存平衡（推荐）", "仅优化内部实现（推荐）"]),
			},
		}), /ENOENT/);
		assert.equal(missingReportMessages.length, 1, "missing report skill must stop before sending execution prompt");
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
});

test("perf-deep-optimize starts directly on whole project when args are empty and stops in non-interactive mode", async () => {
	const extensions = await loadExtensions([path.join(root, "extensions/perf-deep-optimize.ts")], root);
	assert.deepEqual(extensions.errors, []);
	const command = extensions.extensions[0].commands.get("perf-deep-optimize");

	const notifications = [];
	const messages = [];
	extensions.runtime.sendUserMessage = (content) => messages.push(content);

	// 非交互式环境直接提示并退出
	await command.handler("", { hasUI: false, ui: { notify: (msg, type) => notifications.push({ msg, type }) } });
	assert.equal(messages.length, 0);
	assert.equal(notifications.at(-1)?.type, "error");

	// 无参数时不弹目标输入框，直接弹 2 题前置问卷并针对当前项目整体启动准备阶段
	let customCalls = 0;
	const answers = ["内存优先（省空间为主）", "允许彻底重构"];
	const entries = [];
	extensions.runtime.sendUserMessage = (content) => {
		messages.push(content);
		entries.push({
			type: "message",
			timestamp: new Date(Date.now() + 1).toISOString(),
			message: { role: "assistant", content: [{ type: "text", text: "[PERF-OPT:CANCELLED]" }] },
		});
	};
	await command.handler("", {
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getEntries: () => entries },
		ui: {
			notify() {},
			custom: () => Promise.resolve(answers[customCalls++]),
		},
	});
	assert.equal(customCalls, 2, "empty args must only ask the 2 pre-questions, no target input dialog");
	assert.equal(messages.length, 1);
	assert.ok(messages[0].includes("当前项目整体"));
	assert.ok(messages[0].includes("内存优先（省空间为主） — 优先大幅降低内存与分配开销，同时保证性能不明显退化。"));
	assert.ok(messages[0].includes("允许彻底重构 — 只要最终功能目标不变，允许大刀阔斧重构架构、模块边界乃至接口。"));
	assert.ok(messages[0].includes("调整边界"));
});

test("autocomplete prioritizes /dev-pre-check first and /perf-deep-optimize immediately after", async () => {
	const extensions = await loadExtensions([path.join(root, "extensions/pre-check.ts")], root);
	assert.deepEqual(extensions.errors, []);
	const sessionStartHandlers = extensions.extensions[0].handlers.get("session_start") ?? [];
	assert.equal(sessionStartHandlers.length, 1);

	let wrapper;
	await sessionStartHandlers[0]({}, {
		ui: {
			addAutocompleteProvider(fn) {
				wrapper = fn;
			},
		},
	});
	assert.equal(typeof wrapper, "function");

	const baseProvider = {
		async getSuggestions() {
			return {
				prefix: "/",
				items: [
					{ value: "dev-feat", label: "dev-feat" },
					{ value: "perf-deep-optimize", label: "perf-deep-optimize" },
					{ value: "grill", label: "grill" },
					{ value: "dev-pre-check", label: "dev-pre-check" },
				],
			};
		},
		applyCompletion: (lines) => ({ lines, cursorLine: 0, cursorCol: 0 }),
	};

	const wrapped = wrapper(baseProvider);
	const result = await wrapped.getSuggestions(["/"], 0, 1, {});
	assert.deepEqual(
		result.items.map((item) => item.value),
		["dev-pre-check", "perf-deep-optimize", "dev-feat", "grill"],
	);
});
