# v0.20.0

> 核心变化：为 `dev_ask` 新增多选与行内自定义输入支持；新增内置待办清单工具 `dev_todo`（含实时悬浮面板与已完成删除线）以及独立的每轮动态上下文提醒扩展 `turn-reminders`。

## 🚀 Features

- **`dev_ask` 新增多选支持** (`ecf449e`)
  - `questions[].multiSelect` 支持设为 `true`，选项前显示 `[ ]`/`[✔]`，按 `Space` 切换勾选状态，`Enter` 直接提交（未勾选任何项时阻止提交并给出提示）。
  - 末尾「✎ 自己输入…」在多选模式下支持当前界面直接行内输入（不弹二次对话框），非空内容自动打钩并与已勾选预设选项合并提交，清空内容则取消打钩。
  - 返回上一题时自动回填此前已勾选的选项与自定义内容；右侧详情区与 Markdown/ASCII 代码块预览、宽窄屏自适应和 `PgUp`/`PgDn` 翻页能力完整保留。
  - 返回结果 `details.answers[]` 在多选题附带 `selected: string[]`，并保持 `answer` 字符串格式兼容。

- **新增内置待办清单 `dev_todo` 与 `/dev-todos`** (`fda4608`)
  - 提供工具 `dev_todo`、命令 `/dev-todos` 与快捷键 `Alt+T`，与第三方 `rpiv-todo`（`todo` / `/todos`）命名隔离。
  - 输入框上方实时展示悬浮面板，已完成任务标题自动灰色加删除线（`#id` 不加删除线），支持鼠标点击标题行或 `Alt+T` 折叠/展开，空列表自动隐藏；状态随会话分支持久化，`/reload`、会话压缩与分支切换后自动恢复。
  - 在 `prompts/APPEND_SYSTEM.md` 及 `/dev-pre-check`、`/dev-feat|fix|refactor|test`、`/perf-deep-optimize` 执行提示词中强化三条防遗忘纪律（多轮持续维护、中途转向同步重排、新任务先 `clear` 再建单）。

- **新增独立每轮动态上下文提醒扩展 `turn-reminders.ts`** (`fda4608`)
  - 在每次用户发新 prompt 前通过 `before_agent_start` 动态注入两项提醒：① 当前会话 `dev_todo` 状态防遗忘提醒；② 遇到模糊或不明确内容时优先使用 `dev_ask`（不可用时降级其他 ask 类工具或纯文本）向用户确认。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 新增 | `extensions/dev-todo.ts`、`extensions/turn-reminders.ts`、`tests/test-dev-todo.mjs` |
| 修改 | `extensions/dev-ask.ts`、`extensions/pre-check.ts`、`extensions/dev-prompts.ts`、`extensions/perf-deep-optimize.ts`、`prompts/APPEND_SYSTEM.md`、`tests/test-dev-ask.mjs`、`README.md` |

## 🔗 Commit History

```text
580629e docs(version): 记录未发布变更
fda4608 feat(todo): 新增 dev_todo 实时面板与独立每轮动态上下文提醒扩展
41f72da docs(version): 记录未发布变更
ecf449e feat(dev-ask): 新增多选提问与行内自定义输入支持
```
