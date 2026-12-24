# v0.21.1

> 核心变化：`dev_ask` 单选模式的「✎ 自己输入…」改为与多选一致的原地行内输入，留在原问题展示区直接键入并提交，不再跳转到独立输入框。

## 🚀 Features

- **`dev_ask` 单选模式支持原地行内自定义输入** (`0b3f270`)
  - 将单选 `askQuestion` 改为原地行内 `Input` 交互：光标移至「✎ 自己输入…」时在问题展示区底部直接展开行内输入框，支持直接输入、空输入提示拦截、`↑↓` 切回预设选项、`Enter` 提交与 `Esc` 取消。
  - 移除单选选中自定义项后二次跳转 `uiInput` 弹窗的逻辑，并在「返回上一题」时自动保留已输入的单选自定义答案。
  - 抽取 `renderInlineCustomInput` 供单选/多选复用，补充单选行内输入、回退保留与窄屏渲染测试，并同步更新工具说明与 `README.md`。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `extensions/dev-ask.ts`、`tests/test-dev-ask.mjs`、`README.md` |

## 🔗 Commit History

```text
0b3f270 feat(dev-ask): 单选模式支持原地行内自定义输入
```
