# Unreleased

> 核心变化：`/dev-pre-check` 在确认阶段前新增「普通版 / 激励版」执行模式选择，并内置 `commander-pua-booster` 技能；激励版确认开工后原地开启全新空会话并自动载入激励版执行提示词。

## 🚀 Features

- 内置 `skills/commander-pua-booster/SKILL.md`，随包分发且由 `readBundledSkill("commander-pua-booster")` 读取（缺失时显式抛错，不依赖本机全局目录）。
- `/dev-pre-check` 在进入太阳议会意图确认前弹出模式选择器：
  - **1. 普通版**：沿用原有行为，确认开工后在当前会话发送执行提示词。
  - **2. 激励版**：确认开工后组装原始 prompt、已确认意图、`commander-pua-booster` 技能、todo 纪律与 `task-report-generator` 技能，调用 `ctx.newSession({ parentSession, withSession })` 原地开启全新空会话，并在 `withSession(newCtx)` 中通过 `newCtx.sendUserMessage(...)` 触发开工，不触碰已失效的旧 runtime。
  - 取消模式选择、仅保存方案（`[SOL-COUNCIL:SAVED]`）或取消（`[SOL-COUNCIL:CANCELLED]`）时均不开启新会话、不发送开工提示词；`ctx.newSession` 不可用或返回 `{ cancelled: true }` 时显式提示。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 新增 | `skills/commander-pua-booster/SKILL.md` |
| 修改 | `extensions/pre-check.ts`、`README.md`、`tests/test-dev-ask.mjs`、`tests/test-dev-todo.mjs`、`tests/test-no-subagents.mjs` |

## 🔗 Commit History

```
e3b08cc feat(pre-check): 增加激励版执行模式并内置 commander-pua-booster 技能
```
