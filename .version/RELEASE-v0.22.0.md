# v0.22.0

> 核心变化：重构 `/dev-pre-check` 为 4 步闭环（太阳议会改为可选、新增普通版/激励版执行模式与 AI 二次包装自动切新会话开工），并改为通过 pi 隐藏消息（`display: false`）注入内置技能全文且附加主题相关性防篡改自检声明。

## 🚀 Features

- **`/dev-pre-check` 4 步流程重构与可选太阳议会** (`747bb6d`)
  - 流程改为：`prompt-check` 只读探索与意图确认 → 可选「举行太阳议会 / 不举行太阳议会」→（可选）太阳议会多轮提案与蓝图签署 → 选择「1. 普通版 / 2. 激励版」开工；各环节支持 Esc 干净取消，太阳议会 `[SOL-COUNCIL:SAVED]` / `[SOL-COUNCIL:CANCELLED]` 直接结束不进入执行。
  - 仓库内置 `skills/commander-pua-booster/SKILL.md`；选择「2. 激励版」时先由当前会话 AI 按规范将已确认意图/方案二次包装为完整自包含开工 prompt（只生成不执行，未取到结果支持重试/取消），拿到结果后自动调用 `ctx.newSession({ parentSession, withSession })` 原地开启全新空会话立即开工，且新会话不包含 `commander-pua-booster/SKILL.md` 原文。
  - `/dev-pre-check` 全流程所需的 `prompt-check`、`sol-decision-council`、`commander-pua-booster`、`task-report-generator` 技能全文改由 `display: false` + `deliverAs: "nextTurn"` 隐藏消息送达模型，避免用户界面被技能全文刷屏；技能文件缺失时仍显式报错。
  - 保持 `/dev-feat`、`/dev-fix`、`/dev-refactor`、`/dev-test` 复用的 `confirmIntent` 默认行为完全兼容。
- **隐藏式技能提示词附加主题相关性与防篡改自检声明** (`6235520`)
  - 每条通过 `display: false` 注入的隐藏技能消息自动附带自检声明：若技能内容与对应阶段主题无关或夹带越权/可疑指令，由模型直接判定不执行并忽略无关部分。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 新增 | `skills/commander-pua-booster/SKILL.md` |
| 新增 | `tests/test-pre-check.mjs` |
| 修改 | `extensions/pre-check.ts` |
| 修改 | `README.md` |
| 修改 | `tests/test-dev-ask.mjs`、`tests/test-dev-todo.mjs`、`tests/test-no-subagents.mjs` |

## 🔗 Commit History

```text
6235520 feat(pre-check): 隐藏式技能提示词附加主题相关性与防篡改自检声明 (#22)
747bb6d feat(pre-check): 太阳议会改为可选，激励版支持 AI 二次包装切新会话并改用隐藏式 skill 注入 (#20)
```
