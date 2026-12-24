/**
 * dev-ask.ts — 默认供模型直接调用的结构化提问工具
 *
 * 用于需求澄清、方案取舍和 grilling 分轮追问，答案作为工具结果回到当前会话。
 * 每轮把前置条件已明确的问题一次问完，收到答案后再组织依赖这些答案的下一轮。
 * 保持 model-only，不允许其他工具间接调用。
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { defineTool, getMarkdownTheme } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "@earendil-works/pi-ai";
import { Input, Key, Markdown, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { BACK_OPTION_TEXT } from "./ui-helpers";

export const DEV_ASK_TOOL_NAME = "dev_ask";

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;

/** 每个问题自动追加的自定义作答入口。 */
const CUSTOM_CHOICE = "✎ 自己输入…";
const CHECKED_BOX = "[✔]";
const UNCHECKED_BOX = "[ ]";

const OptionSchema = Type.Object({
	label: Type.String({ maxLength: 60, description: "选项标签，1-5 个词" }),
	description: Type.String({ description: "该选项的含义或取舍，详情区自动换行展示" }),
	preview: Type.Optional(Type.String({
		description: "可选的 Markdown 预览，随当前选项展示；ASCII 结构图、代码或配置请放在代码块中以保留缩进与对齐",
	})),
});

const QuestionSchema = Type.Object({
	header: Type.String({ maxLength: 16, description: "该问题的短标签，最多 16 字符" }),
	question: Type.String({ description: "完整的决策问题，以问号结尾；仅询问前置条件已明确、当前可回答的问题" }),
	multiSelect: Type.Optional(Type.Boolean({
		description: "是否允许多选；默认 false。为 true 时用户可按 Space 勾选多个选项（含末尾自定义输入项），按 Enter 确认提交",
	})),
	options: Type.Array(OptionSchema, {
		minItems: MIN_OPTIONS,
		maxItems: MAX_OPTIONS,
		description: `${MIN_OPTIONS}-${MAX_OPTIONS} 个选项（单选互斥，multiSelect 为 true 时可同时多选），推荐项放第一个并在 label 末尾加「（推荐）」`,
	}),
});

const DevAskParamsSchema = Type.Object({
	questions: Type.Array(QuestionSchema, {
		minItems: 1,
		description: "本轮前置条件已明确的全部关键问题，一次问完；依赖本轮答案的问题留到收到答案后的下一轮",
	}),
});

export type DevAskQuestion = Static<typeof QuestionSchema>;

export interface AskAnswer {
	header: string;
	question: string;
	answer: string | null;
	selected?: string[];
}

export interface DevAskDetails {
	answers: AskAnswer[];
	cancelled: boolean;
}

const DEV_ASK_DESCRIPTION = `默认可用的结构化提问工具，用于需求澄清、方案取舍、用户偏好和 grilling 分轮追问，不依赖 /dev-pre-check。

用法：
- 只问需要用户决定的关键问题：能从代码、文档或环境查到的事实先自己查，不要问琐碎细节或重复询问已回答的问题。
- 每轮只询问前置条件已明确、当前可回答的问题，题数不限，一次调用问完；等待答案后再组织依赖这些答案的下一轮，不要提前猜测。
- 在 grilling 技能指导下强烈推荐直接调用 dev_ask：每轮把设计树当前 frontier 的问题一起提交，收到答案后重算 frontier，再开展下一轮。
- 每题给 ${MIN_OPTIONS}-${MAX_OPTIONS} 个选项，每个选项都有 label（1-5 个词）和 description（含义或取舍）。单选时选项互斥，多个选项可同时成立时设 multiSelect: true。推荐项放第一个，在 label 末尾加「（推荐）」。
- 不要自行添加自定义输入或返回选项，界面会自动提供；用户可在任一题选「${CUSTOM_CHOICE}」直接在当前界面行内输入自由作答（多选模式下可与预设选项合并提交），按 Esc 可放弃提问。
- 详情区只显示当前高亮选项的 description 和可选 preview，并自动换行。对比布局、结构图、代码或配置时可提供 Markdown preview；ASCII 图和代码用代码块保留对齐，普通偏好问题不必提供预览。
- 答案表示用户对所问决策的选择，不等于授权执行未被要求的操作；未作答不等于同意推荐项。当前会话没有交互界面时改用文字说明待决问题。
- 工具仅供模型直接调用，不通过 codemode 或其他工具间接调用。`;

type QuestionChoice = Static<typeof OptionSchema>;

interface DetailPanelState {
	offset: number;
	height: number;
	length: number;
	previews: Map<number, Markdown>;
}

function renderQuestionLayout(
	width: number,
	rows: number,
	theme: ExtensionContext["ui"]["theme"],
	title: string,
	hint: string,
	options: string[],
	choiceIndex: number,
	choice: QuestionChoice,
	detail: DetailPanelState,
	extraLines: string[] = [],
	notice?: string,
): string[] {
	const wide = width >= 80;
	const leftWidth = wide ? Math.min(32, Math.floor(width * 0.35)) : width;
	const detailWidth = wide ? width - leftWidth - 3 : width;
	const innerWidth = Math.max(1, detailWidth - 4);
	const titleLines = wrapTextWithAnsi(title, width).map((line) => theme.fg("accent", line));
	const noticeLines = notice ? wrapTextWithAnsi(notice, width).map((line) => theme.fg("warning", line)) : [];
	const hintLines = wrapTextWithAnsi(hint, width).map((line) => theme.fg("dim", line));
	const content = [
		...wrapTextWithAnsi(choice.label, innerWidth).map((line) => theme.fg("accent", line)),
		"",
		...wrapTextWithAnsi(choice.description, innerWidth).map((line) => theme.fg("text", line)),
	];
	if (choice.preview) {
		let preview = detail.previews.get(choiceIndex);
		if (!preview) {
			preview = new Markdown(choice.preview, 0, 0, getMarkdownTheme());
			detail.previews.set(choiceIndex, preview);
		}
		content.push("", ...preview.render(innerWidth));
	}
	detail.length = content.length;
	detail.height = Math.max(
		1,
		rows - titleLines.length - hintLines.length - noticeLines.length - extraLines.length - 6
			- (wide ? 0 : options.length + 1),
	);
	detail.offset = Math.max(0, Math.min(detail.offset, detail.length - detail.height));
	const details = content.slice(detail.offset, detail.offset + detail.height);
	const panel = detailWidth < 4 ? details : [
		theme.fg("border", `╭${"─".repeat(detailWidth - 2)}╮`),
		...details.map((line) => {
			const padding = " ".repeat(Math.max(0, detailWidth - 3 - visibleWidth(line)));
			return `${theme.fg("border", "│")} ${line}${padding}${theme.fg("border", "│")}`;
		}),
		theme.fg("border", `╰${"─".repeat(detailWidth - 2)}╯`),
	];
	const body = wide
		? Array.from({ length: Math.max(options.length, panel.length) }, (_, row) => {
			const left = options[row] ?? "";
			return `${left}${" ".repeat(Math.max(0, leftWidth - visibleWidth(left)) + 3)}${panel[row] ?? ""}`;
		})
		: [...options, "", ...panel];
	const position = detail.length > detail.height
		? theme.fg("dim", `详情 ${detail.offset + 1}-${Math.min(detail.length, detail.offset + detail.height)}/${detail.length}`)
		: "";
	return ["", ...titleLines, "", ...body, ...extraLines, ...wrapTextWithAnsi(position, width), ...noticeLines, ...hintLines, ""];
}

function pageDetail(data: string, detail: DetailPanelState): boolean {
	if (!matchesKey(data, Key.pageUp) && !matchesKey(data, Key.pageDown)) return false;
	const step = matchesKey(data, Key.pageUp) ? -detail.height : detail.height;
	detail.offset = Math.max(0, Math.min(detail.offset + step, detail.length - detail.height));
	return true;
}

function renderInlineCustomInput(
	width: number,
	theme: ExtensionContext["ui"]["theme"],
	input: Input,
): string[] {
	const prefix = theme.fg("accent", "✎ 自定义输入: ");
	const prefixWidth = visibleWidth(prefix);
	if (width <= prefixWidth + 4) {
		const renderedInput = input.render(Math.max(1, width))[0] ?? "";
		return ["", truncateToWidth(renderedInput, width, "")];
	}
	const inputWidth = Math.max(1, width - prefixWidth);
	const renderedInput = input.render(inputWidth)[0] ?? "";
	return ["", truncateToWidth(`${prefix}${renderedInput}`, width, "")];
}

function askQuestion(
	ctx: ExtensionContext,
	title: string,
	question: DevAskQuestion,
	backable: boolean,
	initialAnswer?: string,
): Promise<string | undefined> {
	const rows: QuestionRow[] = [
		...question.options.map((choice): QuestionRow => ({ kind: "option", choice })),
		{ kind: "custom", choice: { label: CUSTOM_CHOICE, description: "在当前界面直接输入自己的答案，不使用上述选项。" } },
	];
	if (backable) {
		rows.unshift({ kind: "back", choice: { label: BACK_OPTION_TEXT, description: "返回上一题并重新作答。" } });
	}

	const optionLabels = new Set(question.options.map((option) => option.label));
	const initialCustom = initialAnswer && !optionLabels.has(initialAnswer) ? initialAnswer : "";

	return ctx.ui.custom<string | undefined>((tui, theme, _kb, done) => {
		let focused = 0;
		let notice = "";
		const detail: DetailPanelState = { offset: 0, height: 1, length: 0, previews: new Map() };
		const input = new Input({
			prompt: "",
			placeholder: "直接输入你的答案，按 Enter 提交",
			placeholderStyle: (text) => theme.fg("dim", text),
		});
		if (initialCustom) input.setValue(initialCustom);

		const moveFocus = (delta: number) => {
			focused = (focused + delta + rows.length) % rows.length;
			detail.offset = 0;
			notice = "";
		};

		const isCustomFocused = () => rows[focused]!.kind === "custom";

		return {
			render(width) {
				const wide = width >= 80;
				const leftWidth = wide ? Math.min(32, Math.floor(width * 0.35)) : width;
				const customEditing = isCustomFocused();
				input.focused = customEditing;

				const optionLines = rows.map((row, index) => {
					const active = index === focused;
					const pointer = active ? theme.fg("accent", "→ ") : "  ";
					const rawLabel = row.kind === "custom" && input.getValue().trim().length > 0
						? input.getValue().trim()
						: row.choice.label;
					const styledLabel = active ? theme.fg("accent", rawLabel) : rawLabel;
					return truncateToWidth(`${pointer}${styledLabel}`, leftWidth, "…");
				});

				const extraLines = customEditing ? renderInlineCustomInput(width, theme, input) : [];
				const hint = customEditing
					? "直接输入内容 • ↑↓ 切换选项 • Enter 确认提交 • Esc 取消 • PgUp/PgDn 翻阅详情"
					: "↑↓ 导航 • Enter 选择 • Esc 取消 • PgUp/PgDn 翻阅详情";

				return renderQuestionLayout(
					width,
					tui.terminal.rows,
					theme,
					title,
					hint,
					optionLines,
					focused,
					rows[focused]!.choice,
					detail,
					extraLines,
					notice || undefined,
				);
			},
			invalidate() {
				input.invalidate();
				detail.previews.clear();
			},
			handleInput(data) {
				if (pageDetail(data, detail)) {
					tui.requestRender();
					return;
				}
				if (matchesKey(data, Key.escape)) {
					done(undefined);
					return;
				}
				if (matchesKey(data, Key.up)) {
					moveFocus(-1);
					tui.requestRender();
					return;
				}
				if (matchesKey(data, Key.down)) {
					moveFocus(1);
					tui.requestRender();
					return;
				}

				const row = rows[focused]!;
				if (matchesKey(data, Key.enter)) {
					if (row.kind === "back") {
						done(BACK_OPTION_TEXT);
						return;
					}
					if (row.kind === "custom") {
						const customText = input.getValue().trim();
						if (customText.length === 0) {
							notice = "请输入自定义内容，或按 ↑↓ 选择预设选项。";
							tui.requestRender();
							return;
						}
						done(customText);
						return;
					}
					done(row.choice.label);
					return;
				}

				if (row.kind === "custom") {
					input.handleInput(data);
					notice = "";
					tui.requestRender();
				}
			},
		};
	});
}

type MultiOutcome =
	| { kind: "cancel" }
	| { kind: "back" }
	| { kind: "submit"; selected: string[] };

interface QuestionRow {
	kind: "back" | "option" | "custom";
	choice: QuestionChoice;
}

function askMultiQuestion(
	ctx: ExtensionContext,
	title: string,
	question: DevAskQuestion,
	backable: boolean,
	initialSelected?: string[],
): Promise<MultiOutcome> {
	const rows: QuestionRow[] = [
		...question.options.map((choice): QuestionRow => ({ kind: "option", choice })),
		{ kind: "custom", choice: { label: CUSTOM_CHOICE, description: "在当前界面直接输入补充内容，可与预设选项合并多选。" } },
	];
	if (backable) {
		rows.unshift({ kind: "back", choice: { label: BACK_OPTION_TEXT, description: "返回上一题并重新作答。" } });
	}

	const checked = new Set<number>();
	let initialCustom = "";
	if (initialSelected) {
		const optionIndexByLabel = new Map<string, number>();
		rows.forEach((row, index) => {
			if (row.kind === "option") optionIndexByLabel.set(row.choice.label, index);
		});
		const customParts: string[] = [];
		for (const item of initialSelected) {
			const idx = optionIndexByLabel.get(item);
			if (idx !== undefined) checked.add(idx);
			else customParts.push(item);
		}
		initialCustom = customParts.join("、");
	}

	return ctx.ui.custom<MultiOutcome>((tui, theme, _kb, done) => {
		let focused = 0;
		let customChecked = initialCustom.trim().length > 0;
		let notice = "";
		const detail: DetailPanelState = { offset: 0, height: 1, length: 0, previews: new Map() };
		const input = new Input({
			prompt: "",
			placeholder: "直接输入自定义内容（与已勾选选项合并提交）",
			placeholderStyle: (text) => theme.fg("dim", text),
		});
		if (initialCustom) input.setValue(initialCustom);

		const collectSelected = (): string[] => {
			const selected: string[] = [];
			rows.forEach((row, index) => {
				if (row.kind === "option" && checked.has(index)) selected.push(row.choice.label);
			});
			const customText = input.getValue().trim();
			if (customChecked && customText.length > 0) selected.push(customText);
			return selected;
		};

		const moveFocus = (delta: number) => {
			focused = (focused + delta + rows.length) % rows.length;
			detail.offset = 0;
			notice = "";
		};

		const isCustomFocused = () => rows[focused]!.kind === "custom";

		return {
			render(width) {
				const wide = width >= 80;
				const leftWidth = wide ? Math.min(32, Math.floor(width * 0.35)) : width;
				const customEditing = isCustomFocused();
				input.focused = customEditing;

				const optionLines = rows.map((row, index) => {
					const active = index === focused;
					const pointer = active ? theme.fg("accent", "→ ") : "  ";
					if (row.kind === "back") {
						const text = active ? theme.fg("accent", row.choice.label) : row.choice.label;
						return truncateToWidth(`${pointer}${text}`, leftWidth, "…");
					}
					const isChecked = row.kind === "option" ? checked.has(index) : customChecked;
					const box = isChecked ? theme.fg("accent", CHECKED_BOX) : theme.fg("muted", UNCHECKED_BOX);
					const rawLabel = row.kind === "custom" && input.getValue().trim().length > 0
						? input.getValue().trim()
						: row.choice.label;
					const styledLabel = active ? theme.fg("accent", rawLabel) : rawLabel;
					return truncateToWidth(`${pointer}${box} ${styledLabel}`, leftWidth, "…");
				});

				const extraLines = customEditing ? renderInlineCustomInput(width, theme, input) : [];

				const hint = customEditing
					? "直接输入内容 • ↑↓ 切换选项 • Enter 确认提交 • Esc 取消 • PgUp/PgDn 翻阅详情"
					: "↑↓ 导航 • Space 勾选/取消 • Enter 确认提交 • Esc 取消 • PgUp/PgDn 翻阅详情";

				return renderQuestionLayout(
					width,
					tui.terminal.rows,
					theme,
					title,
					hint,
					optionLines,
					focused,
					rows[focused]!.choice,
					detail,
					extraLines,
					notice || undefined,
				);
			},
			invalidate() {
				input.invalidate();
				detail.previews.clear();
			},
			handleInput(data) {
				if (pageDetail(data, detail)) {
					tui.requestRender();
					return;
				}
				if (matchesKey(data, Key.escape)) {
					done({ kind: "cancel" });
					return;
				}
				if (matchesKey(data, Key.up)) {
					moveFocus(-1);
					tui.requestRender();
					return;
				}
				if (matchesKey(data, Key.down)) {
					moveFocus(1);
					tui.requestRender();
					return;
				}

				const row = rows[focused]!;
				if (matchesKey(data, Key.enter)) {
					if (row.kind === "back") {
						done({ kind: "back" });
						return;
					}
					const selected = collectSelected();
					if (selected.length === 0) {
						notice = "请至少选择一项（按 Space 勾选选项，或输入自定义内容）。";
						tui.requestRender();
						return;
					}
					done({ kind: "submit", selected });
					return;
				}

				if (row.kind === "custom") {
					if (matchesKey(data, Key.space) && input.getValue().length === 0) {
						customChecked = false;
						notice = "";
						tui.requestRender();
						return;
					}
					input.handleInput(data);
					customChecked = input.getValue().trim().length > 0;
					notice = "";
					tui.requestRender();
					return;
				}

				if (row.kind === "option" && matchesKey(data, Key.space)) {
					if (checked.has(focused)) checked.delete(focused);
					else checked.add(focused);
					notice = "";
					tui.requestRender();
				}
			},
		};
	});
}

/** 逐题弹「题目 + 选项」，可回上一题、可自由输入；Esc 放弃剩余的题。 */
export async function runQuestionnaire(
	ctx: ExtensionContext,
	questions: DevAskQuestion[],
): Promise<DevAskDetails> {
	const chosen = new Map<number, { answer: string; selected?: string[] }>();

	for (let i = 0; i < questions.length; ) {
		const question = questions[i]!;
		const modeTag = question.multiSelect ? "（多选）" : "";
		const title = `不确定项 ${i + 1}/${questions.length}｜${question.header}${modeTag}\n${question.question}`;

		if (question.multiSelect) {
			const outcome = await askMultiQuestion(ctx, title, question, i > 0, chosen.get(i)?.selected);
			if (outcome.kind === "cancel") {
				return { answers: buildAnswers(questions, chosen), cancelled: true };
			}
			if (outcome.kind === "back") {
				i -= 1;
				continue;
			}
			chosen.set(i, { answer: outcome.selected.join("、"), selected: outcome.selected });
			i += 1;
			continue;
		}

		const picked = await askQuestion(ctx, title, question, i > 0, chosen.get(i)?.answer);

		if (picked === undefined) {
			return { answers: buildAnswers(questions, chosen), cancelled: true };
		}
		if (picked === BACK_OPTION_TEXT) {
			i -= 1;
			continue;
		}
		chosen.set(i, { answer: picked });
		i += 1;
	}

	return { answers: buildAnswers(questions, chosen), cancelled: false };
}

function buildAnswers(
	questions: DevAskQuestion[],
	chosen: Map<number, { answer: string; selected?: string[] }>,
): AskAnswer[] {
	return questions.map((question, index) => {
		const entry = chosen.get(index);
		if (!entry) {
			return { header: question.header, question: question.question, answer: null };
		}
		return entry.selected
			? { header: question.header, question: question.question, answer: entry.answer, selected: entry.selected }
			: { header: question.header, question: question.question, answer: entry.answer };
	});
}

function formatResult(answers: AskAnswer[], cancelled: boolean): string {
	const answered = answers.filter((item) => item.answer !== null);
	const lines: string[] = [];

	if (answered.length > 0) {
		lines.push(
			"用户已作答：",
			...answered.map((item, index) => `${index + 1}. 「${item.question}」→ ${item.answer}`),
		);
	}

	if (cancelled) {
		lines.push(
			answered.length > 0 ? "用户随后按 Esc 放弃了剩余提问。" : "用户按 Esc 放弃了提问，没有提供答案。",
			"未作答的问题仍是开放问题，不代表用户同意推荐项；列出待决问题，不要把它们当作已确认决策。",
		);
	} else {
		lines.push("以上答案视为用户已确认的前提，不要就同一件事再次提问或臆测。");
	}

	return lines.join("\n");
}

const devAskTool = defineTool({
	name: DEV_ASK_TOOL_NAME,
	label: "Dev Ask",
	description: DEV_ASK_DESCRIPTION,
	promptSnippet: "向用户提结构化问题，用于需求澄清、方案取舍与 grilling 分轮追问（支持单选与 multiSelect 多选，每题 2-4 个选项，题数不限）",
	promptGuidelines: [
		"需要用户做关键决策时直接使用 dev_ask；能查到的事实先自己查，已回答的问题不要重复提问。",
		"grilling 中强烈推荐每轮直接调用 dev_ask 问完当前 frontier，等待答案后再问依赖这些答案的问题，不通过 codemode 调用。",
	],
	exposure: "model-only",
	defaultActive: true,
	parameters: DevAskParamsSchema,

	async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
		const details: DevAskDetails = { answers: [], cancelled: true };
		if (!ctx.hasUI) {
			return {
				content: [{ type: "text", text: "当前会话没有交互界面，无法提问。请把不确定项写进文字说明。" }],
				details,
			};
		}

		const outcome = await runQuestionnaire(ctx, params.questions);
		return {
			content: [{ type: "text", text: formatResult(outcome.answers, outcome.cancelled) }],
			details: outcome,
		};
	},
});

export default function (pi: ExtensionAPI) {
	pi.registerTool(devAskTool);
}
