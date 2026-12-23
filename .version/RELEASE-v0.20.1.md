# v0.20.1

> 核心变化：修复 `turn-reminders` 每轮改写 `systemPrompt` 破坏 Prompt Cache 的问题，改为隐藏消息（`display: false`）注入；完善全局规则中的现状/决策分离原则、任务清单工具优先级与最终报告格式。

## 🐛 Bug Fixes

- **修复 `turn-reminders.ts` 每轮改写 `systemPrompt` 破坏 Prompt Cache 的问题** (`6b37288`)
  - `before_agent_start` 改为返回 `{ message: { customType: "turn-reminders", content, display: false } }`，保持第 0 条系统提示词稳定，不破坏前缀缓存且界面静默。
  - 在澄清提醒与 `prompts/APPEND_SYSTEM.md` 中补充“查清现状与需求决策分开”原则：能自己查清的代码和运行现状先自己查清，但不能让既有代码现状或旧文档直接左右/替新 prompt 拍板，拿捏不准时主动向用户提问确认。

## 📝 Docs & Prompts

- **完善 `prompts/APPEND_SYSTEM.md` 全局规则** (`68e7584`, `18d9ac3`)
  - 明确任务清单纪律优先使用 `dev_todo`（其次 `todo`）。
  - 调整最终报告结构顺序（结果 → 前后对比 → 自我 Review → 重述与预测），并补充 recap 重述与下一步建议要求。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `extensions/turn-reminders.ts`、`prompts/APPEND_SYSTEM.md`、`tests/test-dev-todo.mjs`、`README.md` |

## 🔗 Commit History

```text
18d9ac3 docs(prompts): 调整最终报告顺序并补充重述与预测要求
68e7584 docs(prompts): 明确任务清单纪律优先使用 dev_todo
558153f docs(version): 记录未发布变更
6b37288 fix(reminders): 改用隐藏消息注入避免破坏 Prompt Cache，并强化现状与决策分离原则
```
