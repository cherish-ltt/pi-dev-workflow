import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
const { createAgentSession, SessionManager, SettingsManager } = await import(entry);

const PROMPT_CHECK_SNIPPET = readFileSync(path.join(root, "skills/prompt-check/SKILL.md"), "utf8").slice(0, 80);
const COUNCIL_SNIPPET = readFileSync(path.join(root, "skills/sol-decision-council/SKILL.md"), "utf8").slice(0, 80);
const BOOSTER_SNIPPET = readFileSync(path.join(root, "skills/commander-pua-booster/SKILL.md"), "utf8").slice(0, 80);
const REPORT_SNIPPET = readFileSync(path.join(root, "skills/task-report-generator/SKILL.md"), "utf8").slice(0, 80);

async function setupPreCheck(baseDir = root) {
	const loaded = await loadExtensions([path.join(baseDir, "extensions/pre-check.ts")], baseDir);
	assert.deepEqual(loaded.errors, [], "pre-check.ts must load cleanly");
	const command = loaded.extensions[0].commands.get("dev-pre-check");
	assert.ok(command, "dev-pre-check command must be registered");
	return { loaded, command };
}

function createHarness(loaded, { dialogs = [], replies = [], newSessionImpl } = {}) {
	const visibleMessages = [];
	const hiddenMessages = [];
	const notifications = [];
	const entries = [];
	let dialogIdx = 0;
	let replyIdx = 0;
	let newSessionCalls = 0;

	loaded.runtime.sendMessage = (message, options) => {
		hiddenMessages.push({ message, options });
	};
	loaded.runtime.sendUserMessage = (content, options) => {
		visibleMessages.push({ content, options });
		const reply = replies[replyIdx++];
		if (reply !== undefined && reply !== null) {
			entries.push({
				type: "message",
				timestamp: new Date(Date.now() + 1).toISOString(),
				message: { role: "assistant", content: [{ type: "text", text: reply }] },
			});
		}
	};

	const ctx = {
		cwd: root,
		hasUI: true,
		isIdle: () => true,
		sessionManager: {
			getEntries: () => entries,
			getSessionFile: () => "/mock/sessions/current.jsonl",
		},
		ui: {
			notify(message, type) {
				notifications.push({ message, type });
			},
			custom: () => {
				const next = dialogs[dialogIdx++];
				return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
			},
		},
		...(newSessionImpl
			? {
				newSession: async (options) => {
					newSessionCalls++;
					return await newSessionImpl(options);
				},
			}
			: {}),
	};

	return {
		ctx,
		visibleMessages,
		hiddenMessages,
		notifications,
		getDialogCalls: () => dialogIdx,
		getNewSessionCalls: () => newSessionCalls,
	};
}

test("no council + normal mode injects prompt-check and task-report-generator via hidden messages only", async () => {
	const { loaded, command } = await setupPreCheck();
	const harness = createHarness(loaded, {
		dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "1. 普通版"],
		replies: ["初版意图复述：优化登录校验"],
		newSessionImpl: async () => assert.fail("normal mode must not start a new session"),
	});

	await command.handler("优化登录校验", harness.ctx);

	assert.equal(harness.visibleMessages.length, 2);
	assert.equal(harness.hiddenMessages.length, 2);
	assert.equal(harness.getNewSessionCalls(), 0);

	// Step 1：prompt-check 走隐藏消息，携带主题防篡改自检声明，用户可见消息不含 SKILL.md 原文
	assert.equal(harness.hiddenMessages[0].message.display, false);
	assert.equal(harness.hiddenMessages[0].options?.deliverAs, "nextTurn");
	assert.equal(harness.hiddenMessages[0].options?.triggerTurn, false);
	assert.ok(harness.hiddenMessages[0].message.content.includes("只读需求分析与任务意图复述"));
	assert.ok(harness.hiddenMessages[0].message.content.includes("无关"));
	assert.ok(harness.hiddenMessages[0].message.content.includes("则不执行"));
	assert.ok(harness.hiddenMessages[0].message.content.includes(PROMPT_CHECK_SNIPPET));
	assert.ok(!harness.visibleMessages[0].content.includes(PROMPT_CHECK_SNIPPET));
	assert.ok(harness.visibleMessages[0].content.includes("优化登录校验"));

	// Step 4 普通版：task-report-generator 走隐藏消息，携带主题防篡改自检声明，用户可见消息含已确认意图与 todo 纪律
	assert.equal(harness.hiddenMessages[1].message.display, false);
	assert.equal(harness.hiddenMessages[1].options?.deliverAs, "nextTurn");
	assert.equal(harness.hiddenMessages[1].options?.triggerTurn, false);
	assert.ok(harness.hiddenMessages[1].message.content.includes("任务最终交付报告生成"));
	assert.ok(harness.hiddenMessages[1].message.content.includes("则不执行"));
	assert.ok(harness.hiddenMessages[1].message.content.includes(REPORT_SNIPPET));
	assert.ok(!harness.visibleMessages[1].content.includes(REPORT_SNIPPET));
	assert.ok(harness.visibleMessages[1].content.includes("初版意图复述：优化登录校验"));
	assert.ok(harness.visibleMessages[1].content.includes("dev_todo"));
});

test("no council + boosted mode packages prompt in current session, opens new session automatically, and guards old runtime", async () => {
	const { loaded, command } = await setupPreCheck();
	const newSessionHidden = [];
	const newSessionUser = [];
	const newSessionNotifications = [];
	let receivedParentSession;

	const packagedText = "【完整自包含激励版开工 Prompt】\n目标：优化登录校验\n验收：全部测试通过";
	const harness = createHarness(loaded, {
		dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "2. 激励版"],
		replies: ["初版意图复述：优化登录校验", packagedText],
		newSessionImpl: async (options) => {
			receivedParentSession = options.parentSession;
			// 模拟 pi 在 newSession 内 teardown 旧 ExtensionRuntime：此后调用旧 pi.* 必抛错
			loaded.runtime.sendMessage = () => {
				throw new Error("stale runtime: sendMessage called after teardown");
			};
			loaded.runtime.sendUserMessage = () => {
				throw new Error("stale runtime: sendUserMessage called after teardown");
			};
			await options.withSession({
				sendMessage: async (message, opts) => {
					newSessionHidden.push({ message, opts });
				},
				sendUserMessage: async (content, opts) => {
					newSessionUser.push({ content, opts });
				},
				ui: {
					notify: (msg, type) => newSessionNotifications.push({ msg, type }),
				},
			});
			return { cancelled: false };
		},
	});

	await command.handler("优化登录校验", harness.ctx);

	// 只弹出 3 次选择（意图确认、是否举行太阳议会、执行模式），包装完成后不再额外弹确认框
	assert.equal(harness.getDialogCalls(), 3);
	assert.equal(harness.getNewSessionCalls(), 1);
	assert.equal(receivedParentSession, "/mock/sessions/current.jsonl");

	// 当前会话：Step 1 (prompt-check) + Step 4 包装 (commander-pua-booster)，均走隐藏消息并附防篡改自检声明
	assert.equal(harness.visibleMessages.length, 2);
	assert.equal(harness.hiddenMessages.length, 2);
	assert.ok(harness.hiddenMessages[1].message.content.includes("激励版开工 Prompt 二次包装"));
	assert.ok(harness.hiddenMessages[1].message.content.includes("则不执行"));
	assert.ok(harness.hiddenMessages[1].message.content.includes(BOOSTER_SNIPPET));
	assert.equal(harness.hiddenMessages[1].message.display, false);
	assert.ok(!harness.visibleMessages[1].content.includes(BOOSTER_SNIPPET));
	assert.ok(harness.visibleMessages[1].content.includes("只生成，不执行"));

	// 新会话：隐藏注入 task-report-generator + todo 纪律（含防篡改自检声明），用户消息是 AI 包装后的完整 prompt，不含 commander-pua-booster 原文
	assert.equal(newSessionHidden.length, 1);
	assert.equal(newSessionHidden[0].message.display, false);
	assert.equal(newSessionHidden[0].opts?.deliverAs, "nextTurn");
	assert.equal(newSessionHidden[0].opts?.triggerTurn, false);
	assert.ok(newSessionHidden[0].message.content.includes("任务最终交付报告生成"));
	assert.ok(newSessionHidden[0].message.content.includes("则不执行"));
	assert.ok(newSessionHidden[0].message.content.includes(REPORT_SNIPPET));
	assert.ok(newSessionHidden[0].message.content.includes("dev_todo"));
	assert.ok(!newSessionHidden[0].message.content.includes(BOOSTER_SNIPPET));

	assert.equal(newSessionUser.length, 1);
	assert.equal(newSessionUser[0].content, packagedText);
	assert.ok(!newSessionUser[0].content.includes(BOOSTER_SNIPPET));
	assert.equal(newSessionNotifications.length, 1);
	assert.equal(newSessionNotifications[0].type, "info");
});

test("council + normal mode passes confirmed intent to council and executes signed blueprint", async () => {
	const { loaded, command } = await setupPreCheck();
	const harness = createHarness(loaded, {
		dialogs: ["是 — 意图正确，开始执行", "举行太阳议会", "1. 普通版"],
		replies: [
			"初版意图：支持多租户隔离",
			"《终版执行蓝图》按 tenant_id 隔离缓存\n[SOL-COUNCIL:APPROVED]",
		],
	});

	await command.handler("支持多租户隔离", harness.ctx);

	assert.equal(harness.visibleMessages.length, 3);
	assert.equal(harness.hiddenMessages.length, 3);

	// Step 3 太阳议会：隐藏注入 sol-decision-council（含防篡改自检声明），用户可见消息携带初版意图且不含 SKILL.md 原文
	assert.equal(harness.hiddenMessages[1].message.display, false);
	assert.ok(harness.hiddenMessages[1].message.content.includes("太阳议会多轮方案研讨与蓝图签署"));
	assert.ok(harness.hiddenMessages[1].message.content.includes("则不执行"));
	assert.ok(harness.hiddenMessages[1].message.content.includes(COUNCIL_SNIPPET));
	assert.ok(!harness.visibleMessages[1].content.includes(COUNCIL_SNIPPET));
	assert.ok(harness.visibleMessages[1].content.includes("初版意图：支持多租户隔离"));

	// Step 4 普通版：执行提示词携带剥离标记后的终版蓝图
	assert.ok(harness.visibleMessages[2].content.includes("《终版执行蓝图》按 tenant_id 隔离缓存"));
	assert.ok(!harness.visibleMessages[2].content.includes("[SOL-COUNCIL:APPROVED]"));
	assert.ok(harness.hiddenMessages[2].message.content.includes(REPORT_SNIPPET));
});

test("council + boosted mode packages signed blueprint and opens new session", async () => {
	const { loaded, command } = await setupPreCheck();
	const newSessionUser = [];
	const harness = createHarness(loaded, {
		dialogs: ["是 — 意图正确，开始执行", "举行太阳议会", "2. 激励版"],
		replies: [
			"初版意图：重构索引引擎",
			"《终版执行蓝图》双缓冲索引结构\n[SOL-COUNCIL:APPROVED]",
			"【激励版终版开工 Prompt】基于双缓冲索引结构重构",
		],
		newSessionImpl: async (options) => {
			await options.withSession({
				sendMessage: async () => {},
				sendUserMessage: async (content) => newSessionUser.push(content),
				ui: { notify() {} },
			});
			return { cancelled: false };
		},
	});

	await command.handler("重构索引引擎", harness.ctx);

	assert.equal(harness.visibleMessages.length, 3);
	assert.ok(harness.visibleMessages[2].content.includes("《终版执行蓝图》双缓冲索引结构"));
	assert.equal(harness.getNewSessionCalls(), 1);
	assert.deepEqual(newSessionUser, ["【激励版终版开工 Prompt】基于双缓冲索引结构重构"]);
});

test("council SAVED and CANCELLED stop cleanly without entering mode selection or newSession", async () => {
	for (const marker of ["[SOL-COUNCIL:SAVED]", "[SOL-COUNCIL:CANCELLED]"]) {
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, {
			dialogs: ["是 — 意图正确，开始执行", "举行太阳议会"],
			replies: ["初版意图", `太阳议会结束\n${marker}`],
			newSessionImpl: async () => assert.fail(`${marker} must not open new session`),
		});

		await command.handler("测试任务", harness.ctx);
		assert.equal(harness.visibleMessages.length, 2, `${marker} must not send execution prompt`);
		assert.equal(harness.getDialogCalls(), 2, `${marker} must not prompt for execution mode`);
		assert.equal(harness.getNewSessionCalls(), 0);
	}
});

test("Escape cancellation at each step exits cleanly without side effects", async () => {
	// Step 1 空参数弹输入框按 Esc
	{
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, { dialogs: [undefined] });
		await command.handler("", harness.ctx);
		assert.equal(harness.visibleMessages.length, 0);
		assert.equal(harness.hiddenMessages.length, 0);
	}

	// Step 2a 意图确认按 Esc
	{
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, { dialogs: [undefined], replies: ["初版意图"] });
		await command.handler("需求 A", harness.ctx);
		assert.equal(harness.visibleMessages.length, 1);
		assert.equal(harness.getNewSessionCalls(), 0);
	}

	// Step 2b 是否举行太阳议会按 Esc
	{
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, {
			dialogs: ["是 — 意图正确，开始执行", undefined],
			replies: ["初版意图"],
		});
		await command.handler("需求 B", harness.ctx);
		assert.equal(harness.visibleMessages.length, 1);
		assert.equal(harness.getNewSessionCalls(), 0);
	}

	// Step 4 执行模式选择按 Esc
	{
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, {
			dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", undefined],
			replies: ["初版意图"],
			newSessionImpl: async () => assert.fail("cancelled mode selection must not open new session"),
		});
		await command.handler("需求 C", harness.ctx);
		assert.equal(harness.visibleMessages.length, 1);
		assert.equal(harness.getNewSessionCalls(), 0);
	}
});

test("boosted packaging failure offers retry/cancel and supports both cancel and retry recovery", async () => {
	// 缩短虚拟时钟以确定性触发 waitForRestatement 超时（不真实等待 20 分钟）
	const realNow = Date.now;
	let fakeNow = 1_700_000_000_000;

	const runWithEmptyFirstPackaging = async (retryChoice) => {
		const { loaded, command } = await setupPreCheck();
		const newSessionUser = [];
		let isIdleChecks = 0;
		const harness = createHarness(loaded, {
			dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "2. 激励版", retryChoice],
			// 第 1 次为 Step 1 复述；第 2 次为激励版包装（null 模拟未产出回复）；第 3 次为重试成功
			replies: ["初版意图", null, "重试后生成的完整激励版 Prompt"],
			newSessionImpl: async (options) => {
				await options.withSession({
					sendMessage: async () => {},
					sendUserMessage: async (content) => newSessionUser.push(content),
					ui: { notify() {} },
				});
				return { cancelled: false };
			},
		});
		harness.ctx.isIdle = () => {
			isIdleChecks++;
			// 第 2 轮（无回复）时推进时钟超过 20 分钟空闲超时
			if (harness.visibleMessages.length === 2 && isIdleChecks >= 2) {
				fakeNow += 21 * 60_000;
			}
			return true;
		};
		Date.now = () => {
			fakeNow += 10;
			return fakeNow;
		};
		try {
			await command.handler("包装重试测试", harness.ctx);
		} finally {
			Date.now = realNow;
		}
		return { harness, newSessionUser };
	};

	const cancelled = await runWithEmptyFirstPackaging("取消");
	assert.equal(cancelled.harness.getNewSessionCalls(), 0);
	assert.equal(cancelled.newSessionUser.length, 0);

	const retried = await runWithEmptyFirstPackaging("重试");
	assert.equal(retried.harness.visibleMessages.length, 3);
	assert.equal(retried.harness.getNewSessionCalls(), 1);
	assert.deepEqual(retried.newSessionUser, ["重试后生成的完整激励版 Prompt"]);
});

test("boosted mode handles unavailable ctx.newSession and cancelled newSession explicitly", async () => {
	// 1. ctx.newSession 不可用：在进入 AI 包装前即报错退出
	{
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, {
			dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "2. 激励版"],
			replies: ["初版意图"],
		});
		await command.handler("测试任务", harness.ctx);
		assert.equal(harness.visibleMessages.length, 1, "must stop before packaging when newSession is unavailable");
		assert.ok(harness.notifications.some((n) => n.type === "error" && n.message.includes("newSession")));
	}

	// 2. ctx.newSession 返回 { cancelled: true }
	{
		const { loaded, command } = await setupPreCheck();
		const harness = createHarness(loaded, {
			dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "2. 激励版"],
			replies: ["初版意图", "完整激励版 Prompt"],
			newSessionImpl: async () => ({ cancelled: true }),
		});
		await command.handler("测试任务", harness.ctx);
		assert.equal(harness.getNewSessionCalls(), 1);
		assert.equal(harness.visibleMessages.length, 2, "must not send extra prompt on old session when cancelled");
		assert.ok(harness.notifications.some((n) => n.type === "warning" && n.message.includes("取消")));
	}
});

test("missing bundled skills throw ENOENT explicitly at every stage", async () => {
	const cases = [
		{
			remove: "prompt-check",
			dialogs: [],
			replies: [],
			expectedVisibleBeforeError: 0,
		},
		{
			remove: "sol-decision-council",
			dialogs: ["是 — 意图正确，开始执行", "举行太阳议会"],
			replies: ["初版意图"],
			expectedVisibleBeforeError: 1,
		},
		{
			remove: "commander-pua-booster",
			dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "2. 激励版"],
			replies: ["初版意图"],
			expectedVisibleBeforeError: 1,
		},
		{
			remove: "task-report-generator",
			dialogs: ["是 — 意图正确，开始执行", "不举行太阳议会", "2. 激励版"],
			replies: ["初版意图"],
			expectedVisibleBeforeError: 1,
		},
	];

	for (const item of cases) {
		const temp = mkdtempSync(path.join(tmpdir(), "pi-pre-check-missing-"));
		try {
			cpSync(path.join(root, "extensions"), path.join(temp, "extensions"), { recursive: true });
			cpSync(path.join(root, "skills"), path.join(temp, "skills"), { recursive: true });
			rmSync(path.join(temp, "skills", item.remove, "SKILL.md"));

			const { loaded, command } = await setupPreCheck(temp);
			const harness = createHarness(loaded, {
				dialogs: item.dialogs,
				replies: item.replies,
				newSessionImpl: async () => ({ cancelled: false }),
			});
			await assert.rejects(command.handler("缺失技能测试", harness.ctx), /ENOENT/);
			assert.equal(harness.visibleMessages.length, item.expectedVisibleBeforeError);
		} finally {
			rmSync(temp, { recursive: true, force: true });
		}
	}
});

test("real AgentSession queues display:false nextTurn hidden messages without polluting visible history", async () => {
	const loaded = await loadExtensions([path.join(root, "extensions/pre-check.ts")], root);
	assert.deepEqual(loaded.errors, []);

	const resourceLoader = {
		getExtensions: () => loaded,
		getSkills: () => ({ skills: [], diagnostics: [] }),
		getPrompts: () => ({ prompts: [], diagnostics: [] }),
		getThemes: () => ({ themes: [], diagnostics: [] }),
		getAgentsFiles: () => ({ agentsFiles: [] }),
		getSystemPrompt: () => undefined,
		getSystemPromptSource: () => undefined,
		getAppendSystemPrompt: () => [],
		getAppendSystemPromptSources: () => [],
		extendResources() {},
		async reload() {},
	};

	const { session } = await createAgentSession({
		cwd: root,
		resourceLoader,
		sessionManager: SessionManager.inMemory(root),
		settingsManager: SettingsManager.inMemory(),
	});

	try {
		await session.sendCustomMessage(
			{
				customType: "pre-check-skill-context",
				content: "HIDDEN_SKILL_BODY_CURRENT_SESSION",
				display: false,
			},
			{ triggerTurn: false, deliverAs: "nextTurn" },
		);
		assert.equal(session.messages.length, 0, "nextTurn hidden message must not immediately pollute visible messages");
		assert.equal(session._pendingNextTurnMessages.length, 1);
		assert.equal(session._pendingNextTurnMessages[0].role, "custom");
		assert.equal(session._pendingNextTurnMessages[0].display, false);
		assert.equal(session._pendingNextTurnMessages[0].content, "HIDDEN_SKILL_BODY_CURRENT_SESSION");

		const replacedCtx = session.createReplacedSessionContext();
		await replacedCtx.sendMessage(
			{
				customType: "pre-check-skill-context",
				content: "HIDDEN_SKILL_BODY_NEW_SESSION",
				display: false,
			},
			{ triggerTurn: false, deliverAs: "nextTurn" },
		);
		assert.equal(session._pendingNextTurnMessages.length, 2);
		assert.equal(session._pendingNextTurnMessages[1].display, false);
		assert.equal(session._pendingNextTurnMessages[1].content, "HIDDEN_SKILL_BODY_NEW_SESSION");
	} finally {
		session.dispose();
	}
});
