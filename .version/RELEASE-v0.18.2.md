# v0.18.2

> 核心变化：更新全局规则提示词，新增轻量实测与零污染规范；README 推荐扩展表移除三个第三方扩展。

## 🚀 Features

- 更新 `prompts/APPEND_SYSTEM.md` 全局规则：强化思考与验证要求，新增「轻量实测与零污染规范」小节（实测优先、允许块级简化模拟、严格零污染执行、只读即用即清、诚实标注边界），并在执行约束、Debug 规范与最高优先级中同步补充相应要求。

## 🔧 Refactor

- README「推荐扩展（第三方）」表移除 `pi-mcp-adapter`、`billion-context`、`termdraw/pi` 三行条目。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `prompts/APPEND_SYSTEM.md`、`README.md` |

## 🔗 Commit History

```text
f89a717 feat(prompts): 更新全局规则并新增轻量实测与零污染规范
9629f33 docs(version): 记录未发布变更
0028151 docs(readme): 移除 pi-mcp-adapter、billion-context、termdraw/pi 推荐条目
```
