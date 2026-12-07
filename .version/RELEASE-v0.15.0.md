# v0.15.0

> 核心变化：更新 prompt-check 意图校验规范，新增 task-report-generator 交付报告技能，并在确认后的执行提示词中读取。

## 🚀 Features

- `/dev-pre-check` 与 4 个 dev 命令改用新版 prompt-check 技能：确认前只读探索、只分析不执行，用 `dev_ask` 一次性问清关键不确定项，并按固定格式复述（现状表 / 复述 / 目标与验收 / 不确定之处 / 一句话概括）。
- 新增 `task-report-generator` 技能：任务交付时按「结果与验证 / 前后行为对比 / 自我 Review」输出报告，未实测环节必须标注为预期。
- 确认后的执行提示词读取 `task-report-generator`：`/dev-pre-check`、`/dev-feat`、`/dev-fix`、`/dev-refactor`、`/dev-test` 交付时统一按报告模板输出；复述阶段不读取。
- prompt-check 第 6 步的确认由命令界面代管，避免与现有 4 选项确认循环重复询问。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `extensions/pre-check.ts`、`extensions/dev-prompts.ts`、`skills/prompt-check/SKILL.md`、`tests/test-no-subagents.mjs`、`tests/test-dev-ask.mjs`、`README.md`、`package.json`、`package-lock.json` |
| 新增 | `skills/task-report-generator/SKILL.md` |

## 🔗 Commit History

```text
dceaf23 feat(pre-check): 更新意图校验技能并注入交付报告格式
```