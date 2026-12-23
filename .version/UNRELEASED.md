# Unreleased

> 核心变化：`turn-reminders` 改为通过隐藏消息（`display: false`）注入，避免每轮改写 `systemPrompt` 导致 Prompt Cache 失效；同时在每轮提醒与 `APPEND_SYSTEM.md` 中明确“查清代码/运行现状与替新需求做决策分开”。

## 🐛 Bug Fixes

- **修复 `turn-reminders.ts` 每轮改写 `systemPrompt` 破坏 Prompt Cache 的问题** (`6b37288`)
  - `before_agent_start` 改为返回 `{ message: { customType: "turn-reminders", content, display: false } }`，保持第 0 条系统提示词稳定，不破坏前缀缓存且界面静默。
  - 在澄清提醒与 `prompts/APPEND_SYSTEM.md` 中补充“查清现状与需求决策分开”原则：能自己查清的代码和运行现状先自己查清，但不能让既有代码现状或旧文档直接左右/替新 prompt 拍板，拿捏不准时主动向用户提问确认。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `extensions/turn-reminders.ts`、`prompts/APPEND_SYSTEM.md`、`tests/test-dev-todo.mjs`、`README.md` |

## 🔗 Commit History

```text
6b37288 fix(reminders): 改用隐藏消息注入避免破坏 Prompt Cache，并强化现状与决策分离原则
```
