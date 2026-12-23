# v0.21.0

> 核心变化：彻底移除基于 prompt 关键词拦截的自动审查触发扩展 `extensions/review-detect.ts`，消除普通对话中误弹窗干扰；保留 `skills/review-html/` 与手动审查模板（`/review-diff`、`/review-commit`）。

## 🚀 Features

- **移除自动审查意图拦截扩展 `review-detect.ts`** (`a23df46`)
  - 删除 `extensions/review-detect.ts`，不再通过 `pi.on("input")` 按关键词拦截用户输入并弹出「检测到审查意图」选择框。
  - 保留 `skills/review-html/` 技能本体以及 `prompts/review-diff.md`、`prompts/review-commit.md`，支持通过 `/skill:review-html`、`/review-diff`、`/review-commit` 手动触发审查。
  - 同步更新 `tests/test-no-subagents.mjs`（改为断言 `extensions/review-detect.ts` 已删除）与 `README.md`。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 删除 | `extensions/review-detect.ts` |
| 修改 | `tests/test-no-subagents.mjs`、`README.md` |

## 🔗 Commit History

```text
a23df46 feat(review): 移除基于关键词拦截的自动审查触发扩展 review-detect.ts
```
