import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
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
const { initTheme, theme } = await import(new URL("./modes/interactive/theme/theme.js", entry));
const require = createRequire(entry);
const { visibleWidth, wrapTextWithAnsi } = await import(pathToFileURL(require.resolve("@earendil-works/pi-tui")));
initTheme("dark", false);
const loaded = await loadExtensions([path.join(root, "extensions/dev-ask.ts")], root);
assert.deepEqual(loaded.errors, [], "dev_ask must load through Pi's extension loader");
const tool = loaded.extensions[0].tools.get("dev_ask").definition;
const clean = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");
const up = "\x1b[A";
const down = "\x1b[B";
const enter = "\r";
const escape = "\x1b";
const pageDown = "\x1b[6~";
const pageUp = "\x1b[5~";
const space = " ";
const backspace = "\x7f";

async function ask(questions, dialogs, rows = 32) {
	let calls = 0;
	let renders = 0;
	const terminal = { rows, columns: 120 };
	const ctx = {
		hasUI: true,
		ui: {
			custom(factory) {
				const dialog = dialogs[calls++];
				assert.ok(dialog, "unexpected dialog");
				if (typeof dialog === "string") return Promise.resolve(dialog);
				return new Promise((resolve, reject) => {
					const component = factory({ terminal, requestRender() { renders++; } }, theme, {}, resolve);
					try {
						dialog(component, terminal);
					} catch (error) {
						reject(error);
					}
				});
			},
		},
	};
	const result = await tool.execute("test", { questions }, undefined, undefined, ctx);
	assert.equal(calls, dialogs.length);
	return { result, renders };
}

const question = {
	header: "展示方式",
	question: "如何展示当前选项的完整说明？",
	options: [
		{
			label: "方案甲",
			description: "甲的说明：" + "说明文字应自动换行，保留中文和 English 内容。".repeat(6) + "甲的说明终点",
			preview: "```text\n+-------+\n| input |\n+---+---+\n    |\n    v\n  output\n```",
		},
		{ label: "方案乙", description: "乙的独有说明", preview: "## 乙的预览\n\n**Markdown 内容**" },
	],
};

function render(component, width) {
	const lines = component.render(width);
	for (const line of lines) assert.ok(visibleWidth(line) <= width, `line exceeds width ${width}: ${clean(line)}`);
	return lines.map(clean).join("\n");
}

test("schema exposes an optional Markdown preview, multiSelect and retains question limits", () => {
	const questions = tool.parameters.properties.questions;
	const options = questions.items.properties.options;
	assert.equal(options.minItems, 2);
	assert.equal(options.maxItems, 4);
	assert.equal(questions.maxItems, undefined);
	assert.equal(questions.items.properties.multiSelect.type, "boolean");
	assert.ok(!questions.items.required.includes("multiSelect"));
	assert.equal(options.items.properties.preview.type, "string");
	assert.ok(!options.items.required.includes("preview"));
	assert.equal(tool.defaultActive, true);
	assert.equal(tool.exposure, "model-only");
});

test("default sessions and reload declare dev_ask with general-purpose and grilling guidance", async () => {
	let extensions = await loadExtensions([path.join(root, "extensions/dev-ask.ts")], root);
	const resourceLoader = {
		getExtensions: () => extensions,
		getSkills: () => ({ skills: [], diagnostics: [] }),
		getPrompts: () => ({ prompts: [], diagnostics: [] }),
		getThemes: () => ({ themes: [], diagnostics: [] }),
		getAgentsFiles: () => ({ agentsFiles: [] }),
		getSystemPrompt: () => undefined,
		getSystemPromptSource: () => undefined,
		getAppendSystemPrompt: () => [],
		getAppendSystemPromptSources: () => [],
		extendResources() {},
		async reload() {
			extensions = await loadExtensions([path.join(root, "extensions/dev-ask.ts")], root);
			assert.deepEqual(extensions.errors, []);
		},
	};
	const { session } = await createAgentSession({
		cwd: root,
		resourceLoader,
		sessionManager: SessionManager.inMemory(root),
		settingsManager: SettingsManager.inMemory(),
	});
	try {
		assert.ok(session.getActiveToolNames().includes("dev_ask"));
		assert.ok(session.systemPrompt.includes("dev_ask"));
		assert.ok(session.systemPrompt.includes("grilling"));
		assert.ok(tool.description.includes("需求澄清"));
		assert.ok(tool.parameters.properties.questions.description.includes("前置"));
		await session.reload();
		assert.ok(session.getActiveToolNames().includes("dev_ask"));
		assert.ok(session.systemPrompt.includes("grilling"));
	} finally {
		session.dispose();
	}
});

test("pre-check council outcome and errors never manage the active tool list", async () => {
	const cases = [
		{
			councilText: "太阳议会终版蓝图\n[SOL-COUNCIL:APPROVED]",
			decisions: ["是 — 意图正确，开始执行", "举行太阳议会", "1. 普通版"],
			expectedMessages: 3,
			intent: "太阳议会终版蓝图",
		},
		{
			councilText: "方案已保存\n[SOL-COUNCIL:SAVED]",
			decisions: ["是 — 意图正确，开始执行", "举行太阳议会"],
			expectedMessages: 2,
		},
		{
			councilText: "已取消\n[SOL-COUNCIL:CANCELLED]",
			decisions: ["是 — 意图正确，开始执行", "举行太阳议会"],
			expectedMessages: 2,
		},
		{
			councilText: "未带签署标记的输出",
			decisions: ["是 — 意图正确，开始执行", "举行太阳议会", undefined],
			expectedMessages: 2,
		},
		{
			councilText: "未带签署标记的输出",
			decisions: ["是 — 意图正确，开始执行", "举行太阳议会", new Error("dialog failed")],
			rejects: /dialog failed/,
		},
	];
	for (const item of cases) {
		const extensions = await loadExtensions([path.join(root, "extensions/pre-check.ts")], root);
		assert.deepEqual(extensions.errors, []);
		const command = extensions.extensions[0].commands.get("dev-pre-check");
		const messages = [];
		const hiddenMessages = [];
		const entries = [];
		let step = 0;
		let dialogIdx = 0;
		extensions.runtime.getActiveTools = () => assert.fail("pre-check must not inspect active tools");
		extensions.runtime.setActiveTools = () => assert.fail("pre-check must not change active tools");
		extensions.runtime.sendMessage = (message, options) => {
			hiddenMessages.push({ message, options });
		};
		extensions.runtime.sendUserMessage = (content) => {
			messages.push(content);
			const reply = step++ === 0 ? "初版意图复述" : item.councilText;
			entries.push({ type: "message", timestamp: new Date(Date.now() + 1).toISOString(),
				message: { role: "assistant", content: [{ type: "text", text: reply }] } });
		};
		const ctx = {
			hasUI: true,
			isIdle: () => true,
			sessionManager: { getEntries: () => entries },
			ui: {
				notify() {},
				custom: () => {
					const next = item.decisions[dialogIdx++];
					return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
				},
			},
		};
		if (item.rejects) {
			await assert.rejects(command.handler("测试任务", ctx), item.rejects);
		} else {
			await command.handler("测试任务", ctx);
			assert.equal(messages.length, item.expectedMessages);
			assert.equal(hiddenMessages.length, item.expectedMessages);
			for (const hidden of hiddenMessages) {
				assert.equal(hidden.message.display, false);
				assert.equal(hidden.options?.deliverAs, "nextTurn");
				assert.equal(hidden.options?.triggerTurn, false);
			}
			if (item.intent) assert.ok(messages[2].includes(item.intent));
		}
	}
});

test("dev commands load the bundled prompt-check and task-report-generator skills at the right step", async () => {
	const temp = mkdtempSync(path.join(tmpdir(), "pi-pre-check-"));
	try {
		cpSync(path.join(root, "extensions"), path.join(temp, "extensions"), { recursive: true });
		mkdirSync(path.join(temp, "skills"), { recursive: true });
		cpSync(path.join(root, "skills", "task-report-generator"),
			path.join(temp, "skills", "task-report-generator"), { recursive: true });
		cpSync(path.join(root, "skills", "sol-decision-council"),
			path.join(temp, "skills", "sol-decision-council"), { recursive: true });
		cpSync(path.join(root, "skills", "commander-pua-booster"),
			path.join(temp, "skills", "commander-pua-booster"), { recursive: true });
		mkdirSync(path.join(temp, "skills", "prompt-check"), { recursive: true });
		const skill = path.join(temp, "skills", "prompt-check", "SKILL.md");
		const councilSkill = path.join(temp, "skills", "sol-decision-council", "SKILL.md");
		const reportSkill = path.join(temp, "skills", "task-report-generator", "SKILL.md");
		const original = readFileSync(path.join(root, "skills", "prompt-check", "SKILL.md"), "utf8");
		const councilOriginal = readFileSync(path.join(root, "skills", "sol-decision-council", "SKILL.md"), "utf8");
		const reportOriginal = readFileSync(path.join(root, "skills", "task-report-generator", "SKILL.md"), "utf8");
		writeFileSync(skill, original);
		writeFileSync(councilSkill, councilOriginal);
		writeFileSync(reportSkill, reportOriginal);
		const extensions = await loadExtensions([
			path.join(temp, "extensions/pre-check.ts"), path.join(temp, "extensions/dev-prompts.ts"),
		], temp);
		assert.deepEqual(extensions.errors, []);

		const commandFor = (name) => extensions.extensions
			.flatMap((extension) => [...extension.commands.values()])
			.find((item) => item.name === name);

		const run = async (name, decisions) => {
			const messages = [];
			const hiddenMessages = [];
			const entries = [];
			const list = Array.isArray(decisions) ? decisions : [decisions];
			let dialogIdx = 0;
			let turn = 0;
			extensions.runtime.sendMessage = (message, options) => {
				hiddenMessages.push({ message, options });
			};
			extensions.runtime.sendUserMessage = (content) => {
				messages.push(content);
				const reply = name === "dev-pre-check" && turn === 1
					? "太阳议会终版蓝图\n[SOL-COUNCIL:APPROVED]"
					: "已复述";
				turn++;
				entries.push({ type: "message", timestamp: new Date(Date.now() + 1).toISOString(),
					message: { role: "assistant", content: [{ type: "text", text: reply }] } });
			};
			await commandFor(name).handler("测试任务", {
				cwd: temp,
				hasUI: true,
				isIdle: () => true,
				sessionManager: { getEntries: () => entries },
				ui: { notify() {}, custom: () => Promise.resolve(list[dialogIdx++]) },
			});
			return { messages, hiddenMessages };
		};

		for (const name of ["dev-pre-check", "dev-feat", "dev-fix", "dev-refactor", "dev-test"]) {
			const marker = `skill revision for ${name}`;
			const councilMarker = `council revision for ${name}`;
			const reportMarker = `report revision for ${name}`;
			writeFileSync(skill, `${original}\n${marker}\n`);
			writeFileSync(councilSkill, `${councilOriginal}\n${councilMarker}\n`);
			writeFileSync(reportSkill, `${reportOriginal}\n${reportMarker}\n`);

			if (name === "dev-pre-check") {
				const cancelled = await run(name, [undefined]);
				assert.equal(cancelled.messages.length, 1, `${name} must stop on cancellation`);
				assert.equal(cancelled.hiddenMessages.length, 1, `${name} must send hidden prompt-check skill`);
				assert.equal(cancelled.hiddenMessages[0].message.display, false);
				assert.ok(cancelled.hiddenMessages[0].message.content.includes(marker),
					`${name} must load the latest prompt-check skill in hidden message`);
				assert.ok(!cancelled.messages[0].includes(marker),
					`${name} must not inline prompt-check SKILL.md into visible user message`);
				assert.ok(!cancelled.hiddenMessages[0].message.content.includes(councilMarker),
					`${name} must not load sol-decision-council before user opts in`);
				assert.ok(cancelled.messages[0].includes("测试任务"));
				assert.ok(!cancelled.hiddenMessages[0].message.content.includes(reportMarker),
					`${name} must not load the report skill before confirmation`);

				const accepted = await run(name, ["是 — 意图正确，开始执行", "举行太阳议会", "1. 普通版"]);
				assert.equal(accepted.messages.length, 3, `${name} must send council and execution prompts after confirmation`);
				assert.equal(accepted.hiddenMessages.length, 3);
				assert.ok(accepted.hiddenMessages[1].message.content.includes(councilMarker),
					`${name} must load the latest sol-decision-council skill in hidden message`);
				assert.ok(!accepted.messages[1].includes(councilMarker),
					`${name} must not inline sol-decision-council SKILL.md into visible message`);
				assert.ok(accepted.hiddenMessages[2].message.content.includes(reportMarker),
					`${name} must load the latest task-report-generator skill in hidden message`);
				assert.ok(!accepted.messages[2].includes(reportMarker),
					`${name} must not inline task-report-generator SKILL.md into visible message`);
				assert.ok(accepted.messages[2].includes("测试任务"));
			} else {
				const cancelled = await run(name, undefined);
				assert.equal(cancelled.messages.length, 1, `${name} must stop on cancellation`);
				assert.ok(cancelled.messages[0].includes(marker), `${name} must load the latest prompt-check skill`);
				assert.ok(!cancelled.messages[0].includes(councilMarker),
					`${name} must not load sol-decision-council`);
				assert.ok(cancelled.messages[0].includes("测试任务"));
				assert.ok(!cancelled.messages[0].includes(reportMarker),
					`${name} must not load the report skill before confirmation`);

				const accepted = await run(name, "是 — 意图正确，开始执行");
				assert.equal(accepted.messages.length, 2, `${name} must send the execution prompt after confirmation`);
				assert.ok(accepted.messages[1].includes(reportMarker),
					`${name} must load the latest task-report-generator skill`);
				assert.ok(accepted.messages[1].includes("测试任务"));
			}
		}

		rmSync(reportSkill);
		const missingReportMessages = [];
		const missingReportEntries = [];
		let missingDialogIdx = 0;
		const missingDialogs = ["是 — 意图正确，开始执行", "不举行太阳议会", "1. 普通版"];
		extensions.runtime.sendMessage = () => {};
		extensions.runtime.sendUserMessage = (content) => {
			missingReportMessages.push(content);
			missingReportEntries.push({ type: "message", timestamp: new Date(Date.now() + 1).toISOString(),
				message: { role: "assistant", content: [{ type: "text", text: "已复述" }] } });
		};
		await assert.rejects(commandFor("dev-pre-check").handler("测试任务", {
			cwd: temp,
			hasUI: true,
			isIdle: () => true,
			sessionManager: { getEntries: () => missingReportEntries },
			ui: { notify() {}, custom: () => Promise.resolve(missingDialogs[missingDialogIdx++]) },
		}), /ENOENT/);
		assert.equal(missingReportMessages.length, 1,
			"a missing report skill must stop before sending the execution prompt");

		rmSync(skill);
		let sent = false;
		extensions.runtime.sendMessage = () => { sent = true; };
		extensions.runtime.sendUserMessage = () => { sent = true; };
		await assert.rejects(commandFor("dev-pre-check").handler("测试任务", { hasUI: true, ui: { notify() {} } }), /ENOENT/);
		assert.equal(sent, false, "a missing prompt-check skill must stop before sending the task");
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
});

test("initial and navigated details only contain the highlighted option; ASCII alignment survives", async () => {
	const { result, renders } = await ask([question], [(component) => {
		const initial = render(component, 120);
		assert.ok(initial.includes("甲的说明终点"));
		assert.ok(initial.includes("| input |"));
		assert.ok(initial.includes("    |"));
		assert.ok(initial.includes("  output"));
		assert.ok(!initial.includes("乙的独有说明"));
		component.handleInput(down);
		const second = render(component, 120);
		assert.ok(second.includes("乙的独有说明"));
		assert.ok(second.includes("Markdown 内容"));
		assert.ok(!second.includes("甲的说明"));
		assert.ok(!second.includes("| input |"));
		component.handleInput(down);
		const custom = render(component, 120);
		assert.ok(custom.includes("直接输入自己的答案"));
		assert.ok(custom.includes("自定义输入:"));
		assert.ok(!custom.includes("乙的独有说明"));
		component.handleInput(up);
		component.handleInput(enter);
	}]);
	assert.equal(result.details.answers[0].answer, "方案乙");
	assert.equal(result.details.cancelled, false);
	assert.ok(renders > 0);
});

test("description-only questions switch details too", async () => {
	const plain = { ...question, options: question.options.map(({ label, description }) => ({ label, description })) };
	await ask([plain], [(component) => {
		assert.ok(!render(component, 100).includes("乙的独有说明"));
		component.handleInput(down);
		const text = render(component, 100);
		assert.ok(text.includes("乙的独有说明"));
		assert.ok(!text.includes("甲的说明"));
		component.handleInput(enter);
	}]);
});

test("narrow layout wraps without loss; resize and invalidation preserve selected details", async () => {
	await ask([question], [(component) => {
		for (const width of [10, 20, 40, 79, 80, 100, 160]) {
			const text = render(component, width);
			assert.ok(text.replace(/\s|[│╭╮╰╯─]/g, "").includes("甲的说明终点"), `description lost at ${width}`);
		}
		const narrow = render(component, 40);
		assert.ok(narrow.indexOf("自己输入") < narrow.indexOf("甲的说明"));
		component.handleInput(down);
		component.invalidate();
		assert.ok(render(component, 80).includes("乙的独有说明"));
		assert.ok(!render(component, 30).includes("甲的说明"));
		component.handleInput(enter);
	}], 240);
});

test("long details are fully reachable by paging and reset on option changes", async () => {
	const long = { ...question, options: [
		{ label: "长说明", description: Array.from({ length: 70 }, (_, i) => `第${i}行说明`).join("\n"), preview: "```text\n预览末尾\n```" },
		question.options[1],
	] };
	await ask([long], [(component, terminal) => {
		let text = render(component, 100);
		assert.ok(text.includes("第0行说明"));
		assert.ok(!text.includes("预览末尾"));
		assert.ok(text.includes("详情 1-"));
		for (let i = 0; i < 20; i++) {
			component.handleInput(pageDown);
			text = render(component, 100);
			assert.ok(text.split("\n").length <= terminal.rows);
		}
		assert.ok(text.includes("预览末尾"));
		component.handleInput(pageUp);
		assert.ok(!render(component, 100).includes("预览末尾"));
		component.handleInput(down);
		assert.ok(render(component, 100).includes("乙的独有说明"));
		component.handleInput(up);
		assert.ok(render(component, 100).includes("第0行说明"));
		component.handleInput(enter);
	}], 20);
});

test("narrow, short terminals can page through details without changing the answer", async () => {
	await ask([question], [(component, terminal) => {
		const seen = [];
		for (let i = 0; i < 30; i++) {
			const text = render(component, 40);
			assert.ok(text.split("\n").length <= terminal.rows);
			seen.push(text);
			component.handleInput(pageDown);
		}
		for (const line of wrapTextWithAnsi(question.options[0].description, 36)) {
			assert.ok(seen.some((page) => page.includes(line)), `description line not reachable: ${line}`);
		}
		assert.ok(seen.join("\n").includes("output"));
		component.handleInput(enter);
	}], 24);
});

test("moving from a preview option to a plain option leaves no stale preview", async () => {
	const mixed = { ...question, options: [question.options[0], { label: "无预览", description: "只展示普通说明" }] };
	await ask([mixed], [(component) => {
		assert.ok(render(component, 100).includes("| input |"));
		component.handleInput(down);
		const text = render(component, 100);
		assert.ok(text.includes("只展示普通说明"));
		assert.ok(!text.includes("| input |"));
		component.handleInput(enter);
	}]);
});

test("back navigation, inline custom answers and cancellation retain questionnaire semantics", async () => {
	const { result } = await ask([question, { ...question, header: "第二题" }], [
		(component) => { render(component, 100); component.handleInput(enter); },
		(component) => {
			const text = render(component, 100);
			assert.ok(text.includes("返回上一题并重新作答"));
			assert.ok(!text.includes("甲的说明"));
			component.handleInput(enter);
		},
		(component) => { component.handleInput(down); component.handleInput(enter); },
		(component) => {
			component.handleInput(up); // 环绕到末尾「自己输入」
			const customFocused = render(component, 100);
			assert.ok(customFocused.includes("自定义输入:"));
			// 空内容按 Enter 不跳转也不提交，提示用户输入
			component.handleInput(enter);
			assert.ok(render(component, 100).includes("请输入自定义内容"));
			// 在当前页面直接行内输入并提交（无二次弹窗）
			for (const ch of "  自定义答案  ") component.handleInput(ch);
			assert.ok(render(component, 100).includes("自定义答案"));
			component.handleInput(enter);
		},
	]);
	assert.deepEqual(result.details.answers.map(({ answer }) => answer), ["方案乙", "自定义答案"]);
	assert.equal(result.details.cancelled, false);
	const cancelled = await ask([question, question], [
		(component) => component.handleInput(enter),
		(component) => component.handleInput(escape),
	]);
	assert.equal(cancelled.result.details.cancelled, true);
	assert.deepEqual(cancelled.result.details.answers.map(({ answer }) => answer), ["方案甲", null]);
	assert.ok(cancelled.result.content[0].text.includes("不代表用户同意推荐项"));
});

test("single-select inline custom input preserves answer on back navigation and fits narrow terminals", async () => {
	const { result } = await ask([question, { ...question, header: "第二题" }], [
		// 第一题使用行内自定义输入
		(component) => {
			component.handleInput(down); // 方案乙
			component.handleInput(down); // 自己输入
			for (const ch of "自定义初稿") component.handleInput(ch);
			for (const width of [10, 20, 40, 80, 120]) {
				render(component, width);
			}
			component.handleInput(enter);
		},
		// 第二题返回上一题
		(component) => {
			component.handleInput(enter);
		},
		// 回到第一题时应保留刚才的自定义输入，并可继续编辑提交
		(component) => {
			assert.ok(render(component, 100).includes("自定义初稿"));
			component.handleInput(down); // 方案乙
			component.handleInput(down); // 自己输入
			for (const ch of "终版") component.handleInput(ch);
			component.handleInput(enter);
		},
		// 第二题选方案甲
		(component) => {
			component.handleInput(down); // 方案甲
			component.handleInput(enter);
		},
	]);
	assert.equal(result.details.cancelled, false);
	assert.deepEqual(result.details.answers.map(({ answer }) => answer), ["自定义初稿终版", "方案甲"]);
});

test("non-interactive sessions still report that no question was shown", async () => {
	const result = await tool.execute("test", { questions: [question] }, undefined, undefined, { hasUI: false });
	assert.equal(result.details.cancelled, true);
	assert.deepEqual(result.details.answers, []);
	assert.ok(result.content[0].text.includes("没有交互界面"));
});

test("multiSelect supports space toggle, preserves ASCII preview, requires at least one selection, and combines inline custom input", async () => {
	const multi = {
		...question,
		multiSelect: true,
		options: [
			question.options[0],
			question.options[1],
			{ label: "方案丙", description: "丙的说明" },
		],
	};
	const { result } = await ask([multi], [(component) => {
		const initial = render(component, 120);
		assert.ok(initial.includes("（多选）"));
		assert.ok(initial.includes("[ ] 方案甲"));
		assert.ok(initial.includes("| input |"));
		assert.ok(initial.includes("    |"));
		assert.ok(initial.includes("  output"));

		// 未勾选任何项时按 Enter 不提交并给出提示
		component.handleInput(enter);
		const emptyWarning = render(component, 120);
		assert.ok(emptyWarning.includes("请至少选择一项"));

		// Space 勾选再取消再勾选第一项
		component.handleInput(space);
		assert.ok(render(component, 120).includes("[✔] 方案甲"));
		component.handleInput(space);
		assert.ok(render(component, 120).includes("[ ] 方案甲"));
		component.handleInput(space);

		// 下移到第三项勾选，右侧详情同步切换
		component.handleInput(down);
		assert.ok(render(component, 120).includes("乙的独有说明"));
		component.handleInput(down);
		assert.ok(render(component, 120).includes("丙的说明"));
		component.handleInput(space);

		// 下移到末尾自定义项，直接行内输入（不弹二次对话框）
		component.handleInput(down);
		const customFocused = render(component, 120);
		assert.ok(customFocused.includes("自定义输入:"));
		for (const ch of "补充方案丁") component.handleInput(ch);
		const customTyped = render(component, 120);
		assert.ok(customTyped.includes("[✔] 补充方案丁"));

		// 按 Enter 一并提交已勾选的预设选项与自定义内容
		component.handleInput(enter);
	}]);
	assert.equal(result.details.cancelled, false);
	assert.deepEqual(result.details.answers[0].selected, ["方案甲", "方案丙", "补充方案丁"]);
	assert.equal(result.details.answers[0].answer, "方案甲、方案丙、补充方案丁");
	assert.ok(result.content[0].text.includes("方案甲、方案丙、补充方案丁"));
});

test("multiSelect allows custom-only answer, backspace unchecks empty custom input, and back navigation restores previous selections", async () => {
	const multi1 = { ...question, header: "多选题1", multiSelect: true };
	const multi2 = { ...question, header: "多选题2", multiSelect: true };
	const { result } = await ask([multi1, multi2], [
		// 第一题只选方案乙
		(component) => {
			component.handleInput(down);
			component.handleInput(space);
			component.handleInput(enter);
		},
		// 第二题直接按 Enter 选「返回上一题」
		(component) => {
			const text = render(component, 100);
			assert.ok(text.includes("返回上一题并重新作答"));
			component.handleInput(enter);
		},
		// 回到第一题时应保留刚才的「方案乙」勾选状态，再加选方案甲
		(component) => {
			const restored = render(component, 100);
			assert.ok(restored.includes("[✔] 方案乙"));
			component.handleInput(space);
			component.handleInput(enter);
		},
		// 第二题：先在自定义行输入再清空确认取消打钩，再重新输入自定义内容单独提交
		(component) => {
			component.handleInput(down); // 方案甲
			component.handleInput(down); // 方案乙
			component.handleInput(down); // 自己输入
			component.handleInput("X");
			assert.ok(render(component, 100).includes("[✔] X"));
			component.handleInput(backspace);
			assert.ok(render(component, 100).includes("[ ] ✎ 自己输入"));
			for (const ch of "只写自定义") component.handleInput(ch);
			component.handleInput(enter);
		},
	]);
	assert.equal(result.details.cancelled, false);
	assert.deepEqual(result.details.answers[0].selected, ["方案甲", "方案乙"]);
	assert.deepEqual(result.details.answers[1].selected, ["只写自定义"]);
});
