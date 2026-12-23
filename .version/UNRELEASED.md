# Unreleased

> 核心变化：为 `dev_ask` 结构化提问工具新增多选模式（`multiSelect: true`），支持空格勾选、行内自定义输入并与预设选项合并提交，同时完整保留右侧详情与 ASCII 预览面板。

## 🚀 Features

- **`dev_ask` 新增多选支持** (`ecf449e`)
  - `questions[].multiSelect` 支持设为 `true`，选项前显示 `[ ]`/`[✔]`，按 `Space` 切换勾选状态，`Enter` 直接提交（未勾选任何项时阻止提交并给出提示）。
  - 末尾「✎ 自己输入…」在多选模式下支持当前界面直接行内输入（不弹二次对话框），非空内容自动打钩并与已勾选预设选项合并提交，清空内容则取消打钩。
  - 返回上一题时自动回填此前已勾选的选项与自定义内容；右侧详情区与 Markdown/ASCII 代码块预览、宽窄屏自适应和 `PgUp`/`PgDn` 翻页能力完整保留。
  - 返回结果 `details.answers[]` 在多选题附带 `selected: string[]`，并保持 `answer` 字符串格式兼容。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `extensions/dev-ask.ts`、`tests/test-dev-ask.mjs`、`README.md` |

## 🔗 Commit History

```
ecf449e feat(dev-ask): 新增多选提问与行内自定义输入支持
```
