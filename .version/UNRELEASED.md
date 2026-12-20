# Unreleased

> 核心变化：更新交付报告技能，新增太阳议会技能并内联到 `/dev-pre-check` 复述阶段。

## 🚀 Features

- 更新 `task-report-generator` 技能：新增「重述与预测 (Recap & Next Step)」部分与最终报告模板第 4 节，报告收尾需说明做了什么、没做什么与下一步建议。
- 新增 `sol-decision-council`（太阳议会）技能：先只读探索与查证，再按依赖分层进行多轮提案问答，用户签署终版蓝图后才开工或归档保存。
- `/dev-pre-check` 复述阶段无条件内联 `sol-decision-council` 与 `prompt-check` 技能全文：通过 `dev_ask` 完成多轮提案与终版蓝图签署；签署「确认开工」后跳过命令界面确认，直接发送带 `task-report-generator` 的执行提示词；「仅保存方案」或取消则结束且不执行。
- 4 个 dev 命令保持原行为（仅加载 `prompt-check` 与 `task-report-generator`，由命令界面确认意图）。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 新增 | `skills/sol-decision-council/SKILL.md` |
| 修改 | `skills/task-report-generator/SKILL.md`、`extensions/pre-check.ts`、`README.md`、`tests/test-dev-ask.mjs`、`tests/test-no-subagents.mjs` |

## 🔗 Commit History

```text
3c57c81 feat(skills): 更新交付报告技能并内联太阳议会到 pre-check
```
