# v0.19.1

> 核心变化：修复 `/perf-deep-optimize` 选项匹配未兼容去除「（推荐）」后缀的返回值，确保前置决策在阶段 1 与阶段 2 提示词中稳定附带完整详情说明。

## 🐛 Bug Fixes

- 修复 `extensions/perf-deep-optimize.ts` 中 `formatPreference` 仅做精确字符串比对的问题，新增 `normalizeOptionLabel` 兼容剥离末尾 `（推荐）` / `(recommended)` 后缀的选项值，避免漏拼选项详情说明。
- 更新 `tests/test-perf-deep-optimize.mjs` 补充剥离「（推荐）」后缀后的双阶段详情断言。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `extensions/perf-deep-optimize.ts`、`tests/test-perf-deep-optimize.mjs` |

## 🔗 Commit History

```text
43abb90 fix(perf): 兼容剥离推荐后缀的选项匹配，确保前置决策附带完整详情
```
