

# @ghyper9023/pi-dev-workflow

> Developer workflow toolkit for [pi coding agent](https://pi.dev/): git commands, code review, dev commands, skills, themes

## 核心理念

依靠可控的输入需求确认 + 必须的输出字段确认来维持 LLM 在多次相同/不同任务工作稳定且不偏离。

## 快速安装

```bash
# 通过 npm 安装（推荐）
pi install npm:@ghyper9023/pi-dev-workflow

# 或通过 git 安装
pi install git:github.com/cherish-ltt/pi-dev-workflow
```

然后 `/reload` 热加载即可使用所有功能。
> [!NOTE]
> - 本 pi-package 已移除子代理，不会与其他 pi-package 的子代理功能冲突。
> - 本 pi-package 添加了 `APPEND_SYSTEM.md`，存在默认使用中文等特色设定，可自行修改 `prompts/APPEND_SYSTEM.md`。其中「思考过程」（审题→思考→汇总→验证→讨教→最终）与「工作过程」（阅读→编写→审查→自审→检验→验证→最终）是两套强制流程，最终总结要求先给自我 review 结论，再用表格对比修改前后的可观察表现。

## 目录结构

```
pi-package/
├── package.json                     # 包元数据 & pi 配置
├── README.md                        # 本文件
├── .gitignore
├── prompts/
│   ├── APPEND_SYSTEM.md             # 全局追加提示：默认使用简体中文+英文专业名词
│   ├── review-commit.md             # 审查 commit 的提示模板
│   └── review-diff.md              # 审查 diff 的提示模板
├── skills/
│   ├── blackbox-test/
│   │   └── SKILL.md                 # 全面黑盒测试并提交已确认的问题
│   ├── commander-pua-booster/
│   │   └── SKILL.md                 # 任务执行激励规范（供 /dev-pre-check 激励版内置读取）
│   ├── deep-optimize/
│   │   └── SKILL.md                 # 极限性能优化与代码库精简
│   ├── issue-to-pr/
│   │   └── SKILL.md                 # 从 Issue 修复到 PR 交付
│   ├── pr-review-merge/
│   │   └── SKILL.md                 # PR 审查、验证与合并
│   ├── project-audit-review/
│   │   └── SKILL.md                 # 全面审查并提交已确认的问题
│   ├── project-feature-discovery/
│   │   └── SKILL.md                 # 新功能探索与需求规划
│   ├── prompt-check/
│   │   └── SKILL.md                 # 只读需求理解与确认
│   ├── review-html/
│   │   └── SKILL.md                 # 代码审查 → 输出交互式 HTML 报告
│   ├── sol-decision-council/
│   │   └── SKILL.md                 # 太阳议会：多轮提案与终版蓝图签署
│   └── task-report-generator/
│       └── SKILL.md                 # 任务交付报告格式
├── extensions/
│   ├── append-system.ts             # 追加 APPEND_SYSTEM.md 提示词
│   ├── dev-ask.ts                   # 默认可用的结构化提问工具（澄清、取舍、分轮追问）
│   ├── dev-todo.ts                  # 内置待办清单工具（dev_todo）、/dev-todos 与实时悬浮面板
│   ├── dev-prompts.ts               # dev 命令（/dev-feat、/dev-fix、/dev-refactor、/dev-test）
│   ├── git-commands.ts              # git 命令（直接执行）
│   ├── grill-me-agent.ts            # /grill、/grill-resume 与 /prd 命令 + 运行时
│   ├── perf-deep-optimize.ts        # 深度性能优化（/perf-deep-optimize：三步边界确认 + deep-optimize 技能）
│   ├── pre-check.ts                 # 意图校验（/dev-pre-check + 共享的 confirmIntent / 只读探查规则）
│   ├── session-utils.ts             # 项目探测、验收标准、轮询等待
│   ├── turn-reminders.ts            # 每轮动态上下文提醒（Todo 状态快照 + 模糊内容 dev_ask 澄清）
│   └── ui-helpers.ts                # TUI 组件构建器（Select/Confirm/Input）
└── themes/
    └── claude-code-theme.json       # Claude Code CLI 风格主题
```

## Themes

| Theme | 说明 |
|---|---|
| **claude-code-theme** | 仿 Claude Code CLI 配色：深色底 + 琥珀金主色 + 紫罗兰辅色 |
| **oh-my-pi-titanium** | 钛金属风格主题 |

## 推荐扩展（第三方）

以下为社区推荐的第三方 Pi 扩展，可按需安装：

| 扩展 | 作用 | 安装 |
|---|---|---|
| **pi-web-access** | 网页搜索、URL 抓取、GitHub 仓库克隆、PDF 提取、YouTube 视频理解与本地视频分析，支持多家搜索/内容服务提供商 | `pi install npm:pi-web-access` |
| **rpiv-todo** | 模型待办清单：实时悬浮面板展示，`/reload` 与会话压缩后依然保留 | `pi install npm:@juicesharp/rpiv-todo` |
| **@plannotator/pi-extension** | 交互式方案评审扩展：带注释的方案审查，可标注 Agent 消息，审查代码/PR | `pi install npm:@plannotator/pi-extension` |
| **pi-permission-system** | 权限管理系统 | `pi install npm:@gotgenes/pi-permission-system` |
| **pi-web** |  pi-web 界面(更直观便捷) | `npm install -g @agegr/pi-web@latest` 使用`pi-web`启动 |



## Git 命令

五个命令直接通过 pi 的内置执行器运行 git，结果写入当前会话上下文，不需要隔离的子代理进程。

| 命令 | 说明 |
|---|---|
| `/git-commit [message]` | 暂存所有变更并提交（空信息会让 AI 根据 diff 自动生成 Conventional Commits message） |
| `/git-push` | 推送到远程 |
| `/git-commit-push [message]` | 暂存 + 提交 + 推送一键完成 |
| `/git-commit-staged [message]` | 仅提交已暂存内容，message 必填；未传参数时弹出输入框 |
| `/git-commit-staged-push [message]` | 仅提交已暂存内容，成功后推送；message 必填 |

先在 Git/IDE 中选定文件或代码块，再执行 `/git-commit-staged feat: 增加登录校验`。这两个新命令不会自动暂存其他修改；暂存区为空、消息为空或取消输入时，不提交、不推送，也不转入 AI 分批提交。消息原文按单个参数传给 Git，旧命令仍把 `--staged` 等文本视为普通提交信息。

提交失败会显示 Git 的错误且不继续推送；推送失败会明确说明提交仍保留，可用 `/git-push` 重试。仅暂存限制的是本次新提交，`git push` 仍可能推送分支上其他未推送的提交。Git hooks 照常运行，钩子或其他进程并发修改 index/文件不在内容隔离保证内。

## 结构化提问（dev_ask）

本包已内置类似 [rpiv-ask-user-question](https://github.com/juicesharp/rpiv-ask-user-question) 的交互式问卷功能，因此不再推荐额外安装该插件。感谢其提供的交互与预览设计参考。

`dev_ask` 加载后默认供模型直接调用，适用于普通对话中的需求澄清、方案取舍、用户偏好和分轮追问，不依赖 `/dev-pre-check`；意图校验结束或取消也不会移除它。它是工具而非斜杠命令，保持 `model-only`，不能通过 codemode 等其他工具间接调用。

- 每题 2-4 个选项，均附说明；默认单选互斥，设 `multiSelect: true` 时支持多选（`Space` 勾选/取消、`Enter` 确认提交，至少选择一项）。推荐项在第一位，自动提供行内自由输入（单选与多选均在原界面直接输入，多选可与已勾选预设项合并提交）、返回上一题和 Esc 放弃。
- 只展示当前高亮项的说明和可选 Markdown `preview`；支持说明换行、ASCII 代码块对齐、宽屏分栏、窄屏上下排列和 PgUp/PgDn 翻阅详情。
- 每轮一次问完前置条件已明确的问题，收到答案后再问依赖这些答案的下一轮；查得到的事实先自己查，已回答的决策不重复询问。
- 没有交互界面时不会弹出问卷；模型应把待决问题写入文字说明。未作答不代表同意推荐项，作答也不等于授权执行未被要求的操作。

## 待办清单（dev_todo / /dev-todos）

本包内置多步骤待办清单工具 `dev_todo` 与 `/dev-todos` 命令，并与第三方 `rpiv-todo`（`todo` / `/todos`）命名隔离、和平共存。

- **实时悬浮面板**：在输入框上方实时展示进行中、待办与已完成任务进度，支持点击标题行或按 `Alt+T` 折叠/展开；列表清空后自动隐藏。
- **会话持久化**：状态写入会话分支（`dev-todo-state` 与工具结果），`/reload`、会话压缩（`session_compact`）与切换分支（`session_tree`）后自动恢复。
- **反注意力漂移强化**：通过 `promptGuidelines`、`prompts/APPEND_SYSTEM.md`、工作流执行提示词（`/dev-pre-check`、`/dev-feat|fix|refactor|test`、`/perf-deep-optimize`）以及独立的 `extensions/turn-reminders.ts` 每轮动态上下文提醒，重点防范三类遗忘：
  1. 只在首个 prompt 创建/更新 todos，后续轮次不再维护；
  2. 中途通过新 prompt 调整任务方向后，未同步删除/修改旧项而是沿用旧清单走过场；
  3. 首个任务全部完成后，新 prompt 提出新功能时未 `clear` 并重建新清单。

## 每轮动态上下文提醒（turn-reminders）

`extensions/turn-reminders.ts` 通过独立的 `before_agent_start` 钩子，在每轮用户发新 prompt 前以隐藏消息（`message` + `display: false`）注入两项提醒（不修改第 0 条 `systemPrompt`，避免破坏 Prompt Cache，后续可按需扩展更多条目）：

1. **Todo 清单状态提醒**：实时读取当前会话分支的 `dev_todo` 状态（空 / 未完成 / 全部完成），提醒 AI 持续维护、转向重排或新任务先 `clear` 再建单。
2. **模糊内容澄清提醒**：区分“查清代码/运行现状”与“替新需求做决策”（禁止让既有代码或旧文档直接左右新 prompt 决策），遇到任意模糊或拿捏不准之处，优先调用 `dev_ask` 向用户确认（不可用时降级到其他 ask 类工具或纯文本提问）。

## 意图预检（/dev-pre-check）

在真正动手前插入一道「意图校验」闸门：先让 AI 用自己的话复述它理解的任务意图，**只有你确认正确后才开始执行**。适合需求描述含糊、或希望先对齐理解再让 AI 动代码的场景。

```text
/dev-pre-check 帮我加个邮箱密码登录功能
```

不带参数时弹出输入框补填需求原文。

### 流程

1. **选择执行模式** — 在进入确认阶段前，弹出模式选择器（支持 Esc 取消，取消时干净退出不发送任何消息）：
   - **1. 普通版**：确认开工后在当前会话直接发送组装后的执行提示词。
   - **2. 激励版**：确认开工后将原始 prompt、已确认的终版蓝图、内置 `skills/commander-pua-booster/SKILL.md`、todo 纪律与 `task-report-generator` 组装为激励版执行提示词，原地开启全新空会话并自动载入该提示词立即开工。
2. **组合提示词** — 复述阶段拼 `用户原始 prompt` + 每次从包内读取的 `skills/prompt-check/SKILL.md` 与 `skills/sol-decision-council/SKILL.md`（太阳议会无条件强制启用，不依赖触发词）；终版蓝图签署「确认开工」后，普通版执行提示词再拼上 `skills/task-report-generator/SKILL.md`，激励版额外拼上 `skills/commander-pua-booster/SKILL.md`。任一文件缺失或无法读取时停止，不会进入执行
3. **先探索再复述** — 复述前要求用 read / grep / glob 等只读工具确认真实代码（入口文件、现有实现、相关测试、项目约定）；不臆测路径、接口签名与既有行为，未发现的概念要说明检索范围，且不做与需求无关的全库通读
4. **只分析不执行** — 签署确认前禁止修改/创建/删除文件，禁止运行有副作用的命令（安装、构建、测试、git 写操作），禁止调用写入类工具（write、edit、bash 写操作），禁止输出代码/补丁；但允许输出太阳议会要求的提案、选项与终版蓝图
5. **太阳议会多轮提案** — 使用默认可用的 `dev_ask` 工具（`exposure: model-only`），模型按依赖分层的多轮提案问答把关键决策交给用户拍板：每题 2~5 个可行选项、推荐项置顶、附自由输入；每题都带说明，并白送一个「✎ 自己输入…」可自由作答，后续题目可选「← 返回上一步」重答，Esc 放弃（未作答的问题仍是开放问题，不代表同意推荐项）。从代码里查得到的自己查，不拿琐事打扰你
   选项详情只展示当前高亮项的说明和可选 `preview`，说明自动换行；宽界面左右分栏，窄界面上下排列。`preview` 支持 Markdown，ASCII 结构图、代码和配置可用代码块保留缩进与对齐。详情过长时用 PgUp/PgDn 翻页阅读。

6. **输出复述与终版蓝图** — 代理先按 `prompt-check` 格式给出已核实的现状（相关文件）、重新复述的需求、目标与验收、不确定之处及一句话概括，再按 `sol-decision-council` 完成多轮提案并汇总《终版执行蓝图》
7. **终版蓝图签署** — 通过 `dev_ask` 提供以下入口：

   | 选择 | 行为 |
   |---|---|
   | 确认开工 | 代理输出确认标记并停止 → 普通版在当前会话直接发送执行提示词；激励版调用 `ctx.newSession()` 原地开启全新空会话并通过 `withSession(newCtx)` 载入激励版执行提示词开工 |
   | 微调决策 | 指出需要调整的条目，仅针对修改点及受影响的下游项重新确认 |
   | 仅保存方案 | 不改项目代码，询问保存路径并归档完整蓝图后结束，不进入执行、不开启新会话 |
   | 自定义输入 | 取消任务、暂缓执行或补充额外约束等，不进入执行、不开启新会话 |

8. **开始工作** — 已签署的终版蓝图作为权威前提一并发给代理，与其理解冲突时以该蓝图为准

### 最终报告

执行提示词附带每次读取的 `skills/task-report-generator/SKILL.md`，要求代理完成并验证后按「结果与验证 / 前后行为对比 / 自我 Review / 重述与预测」输出报告；未实测的环节必须标为预期。复述阶段不读取该技能。

### 补全优先排序

命令名补全时，优先列表顺序为 `/dev-pre-check` → `/perf-deep-optimize` → 其余命令。

命令名补全由模糊匹配打分，同分时排序回落到扩展加载顺序（也就是扩展文件名顺序），而 pi 没有提供扩展可用的命令优先级接口。因此本扩展在 `session_start` 时用 `ctx.ui.addAutocompleteProvider()` 包一层补全 provider，仅在命令名补全（prefix 形如 `/dev`、`/`）时按 `PRIORITY_COMMANDS` 提权，参数与路径补全不受影响。

### 与其他 dev 命令的关系

`/dev-pre-check` 只做「执行前对齐意图」这一件事，可独立用于任意任务。

`/dev-feat` 等 dev 命令内部复用 `confirmIntent`，每轮读取包内的 `prompt-check` 技能作为意图识别指导，并由命令界面完成意图确认（不加载太阳议会）；提示词组装、默认验收标准填充由它们自己完成，不依赖 `/dev-pre-check` 命令本身。用户确认后的执行提示词同样附带 `task-report-generator` 技能，交付格式与 `/dev-pre-check` 保持一致。

## 深度性能优化（/perf-deep-optimize）

将 `deep-optimize` 技能包装为与 `/dev-pre-check` 类似的「先只读确认边界，再按实测基线攻坚」两阶段命令；在补全列表中紧跟 `/dev-pre-check` 之后。

```text
/perf-deep-optimize 优化 src/parser 解析性能
```

不带参数时直接以当前项目整体为目标，立即进入第 1 步问答。

### 流程

1. **本地前置问卷（`dev_ask` 问卷组件，零模型 Token）** — 触发命令后由扩展本地直接弹出 2 题问卷（支持自由输入、返回上一题、Esc 取消）：
   - **优化取向**：性能与内存平衡（推荐） / 速度优先（空间换时间） / 内存优先（省空间为主）
   - **改动深度**：仅优化内部实现（推荐，兼容 Public API 与输入/输出数据格式） / 可改 Public API（兼容输入/输出数据格式） / 允许彻底重构（功能目标不变）
2. **只读通读源码** — 将上述已确认决策直接注入提示词，代理不再重复询问，先只读通读源码排查与性能算法无关的特殊业务逻辑或硬性约束（如刻意 `sleep`、节流/退避、固定顺序/校验/限流护栏等）。
3. **特殊业务约束确认（`dev_ask`，0 ~ N 题）** — 若发现上述特殊位置，逐项点明文件路径与当前行为，询问「遵守原逻辑（推荐）」或「允许突破限制」；无此类位置则直接跳过。
4. **开工确认与执行** — 汇总全部边界并经 `dev_ask` 确认（「确认开工 / 调整边界 / 取消优化」）；确认开工后加载包内 `skills/deep-optimize/SKILL.md` 与 `skills/task-report-generator/SKILL.md`（准备阶段不加载），且用户已确认的边界优先级高于技能默认红线，完成后按 `task-report-generator` 输出最终交付报告并纳入 `deep-optimize` 阶段 6 的量化对比与分支结论；中途取消则不做任何改动。

## Dev 命令

四个命令对应四类高频任务。**命令参数就是任务原文**，不带参数时才弹一次输入框；其余信息（项目语言、测试命令、lint 命令、pre-commit/CI）由项目探测自动补齐。

| 命令 | 用途 | 提示词中的身份 |
|------|------|---------------|
| `/dev-feat` | 新功能实现 | 资深 <项目语言> 工程师 |
| `/dev-fix` | 问题修复 | 资深 <项目语言> 调试工程师 |
| `/dev-refactor` | 重构 | 资深 <项目语言> 工程师 |
| `/dev-test` | 测试补充 | 资深测试工程师 |

### 流程

```text
/dev-feat 实现邮箱密码登录接口
   │
   ├─ 1. 任务原文：取命令参数，或弹一次必填输入框
   ├─ 2. 意图确认：代理先只读探查代码库，把关键不确定项用 dev_ask 问成「题目 + 选项」，再复述「已核实现状 / 需求 / 目标与验收 / 不确定之处」，你确认
   │      选「是 + 补充」→ 补充说明并入意图 → 直接开工（不重新复述）
   │      选「否」→ 输入补充说明 → 重新复述（可循环）
   │      取消 / Esc → 不产生任何改动
   ├─ 3. 组装提示词（见下）
   └─ 4. 发送给当前代理执行
```

### 提示词结构

组装出的提示词补充 AI 的身份与职责、未说明验收标准时的默认收尾验收标准。任务目标直接取第 2 步已确认的意图，这里不再重新解释需求。

```markdown
[dev-feat] 实现邮箱密码登录接口

## 任务（原始描述）
实现邮箱密码登录接口

## 已确认的任务意图
（第 2 步你确认过的复述原文，含「已核实的现状」）

## 身份与职责
你是资深 TypeScript 工程师。
- 动手前根据已核实的代码确定实施范围
- 只实现任务要求的功能，不顺手重构无关代码
- 保持现有公共 API 兼容，不为假设性需求添加抽象层

## 验收标准
以下为默认收尾验收基线；任务描述中另有明确验收标准时，以任务描述为准。
- 运行 pnpm test 确认全部测试通过、无回归
- 运行 pnpm lint 符合代码规范
- 通过本地 pre-commit 钩子检查
- 通过 CI 检查
```

### 示例

```text
/dev-fix 登录接口在密码正确时返回 401
   ↓ 代理复述目标与问题
   ↓ 你确认
   ↓ 发送：任务 + 已确认意图 + 调试工程师职责 + 默认验收标准
```

```text
/dev-refactor
任务描述？ 把 src/auth/login.ts 拆成参数校验和会话创建两部分
   ↓ 同上（不带参数时弹一次输入框）
```

> 早期版本的 `dev-doc`、`dev-perf`、`dev-style`、`dev-security`、`dev-chore`、`dev-explain`、`dev-compare` 已删除：它们的模板与 `/dev-feat`、`/dev-fix` 差异很小，维护成本高于收益；同类任务直接用 `/dev-feat` 或 `/dev-refactor` 描述清楚即可。
> 需要先打磨方案再动手用独立的 `/grill`，需要先出 PRD 用独立的 `/prd`。

## 方案追问完善（/grill）

Grill（"追问式打磨"）是提交方案前由 AI 从多个维度追问完善设计的交互流程，现在是一个独立命令，不再挂在 `/dev-*` 后面。

```text
/grill 实现邮箱密码登录：注册、登录、会话保持
```

不带参数时弹一次输入框。

流程：
1. **确认** — 弹出对话框，选择"是"进入追问完善
2. **生成问题** — 当前代理根据方案上下文，一次生成全部追问问题（JSON 数组）
3. **逐题回答** — TUI 逐题展示，每道题带选项列表 + 自定义输入入口
4. **保存完整方案** — 所有最终 Q&A 追加到原方案末尾，保存到 `.pi-dev-output/pi-grill/answers/`，显示实际文件路径
5. **选择收尾方式** — 默认「仅保存」；选择「保存并发送」才将同一份完整方案投递给当前代理，Esc 保留归档并结束

若在第 1 步选"否"、问卷中途取消、选择仅保存或在完成菜单按 Esc，都不会发送执行方案的请求；生成问题阶段已向当前代理发送的生成任务不受影响。问题生成失败后重试成功，也使用相同的问卷与收尾流程。

归档失败会提示错误并停止发送。归档成功后即使发送失败，文件仍然保留；Pi 的发送 API 不返回投递回执，命令只提示已请求发送，异步错误由 Pi 显示，不代表任务已执行成功。

### 暂停与恢复

题目选项末尾的「暂停并保存草稿」会保存原方案、整批问题及选项、已提交的回答和当前题位置。只有写入成功才退出；保存失败仍停留在原题，之前有效的草稿保留。后退到已答题再暂停时，也按实际位置恢复，不用已答数量推算位置。

草稿固定保存在当前项目的 `.pi-dev-output/pi-grill/draft.json`。同一项目关闭并重新打开 Pi 后运行：

```text
/grill-resume
```

恢复前会显示原方案摘要、保存时间、当前题位置及已答数量，确认后继续同一份问卷，不重新让模型出题。草稿存在但不属于当前问卷时，暂停会先让你明确选择保留或替换；默认保留，可取消当前问卷后用 `/grill-resume` 恢复旧稿。

Esc 仍是取消，不隐式保存本轮新增进度；自定义输入框内 Esc 仍返回选项。已恢复的草稿在取消后保留上次明确保存的版本。全部答完并成功归档后会清理本次恢复的草稿；归档失败保留草稿，清理失败明确报错。即使草稿已经包含全部答案，恢复后也必须在本轮选择「保存并发送」才发送执行请求。

这是单项目、单份主动保存的历史问卷，不保存尚未提交的输入，不保证突然崩溃前的进度，也不恢复模型执行。损坏、格式版本不支持或所属项目不匹配的草稿会明确拒绝恢复。项目代码可能已变化，旧答案需要重新判断。草稿包含需求与答案；本功能不自动修改 Git 配置，请按项目需要忽略 `.pi-dev-output/`，不要假设它已被所有使用本包的仓库忽略。

由于当前主流模型普遍具备 >=1M 上下文窗口，Grill 不再创建隔离的子代理进程，而是由**当前代理**执行追问任务，所有追问记录直接追加到当前会话上下文中。

### 交互形式

每道问题在 TUI 中以 SelectList 呈现：
- 选项列表：`(a) ...` `(b) ...` `(c) ...`（完整显示，不截断）
- 自定义输入：`✏️ 自定义输入` — 可输入自己的回答
- 最末选项：`暂停并保存草稿` — 保存已提交答案与当前题位置，稍后用 `/grill-resume` 继续
- 导航：↑↓ 选择，Enter 确认
- 返回：`Ctrl+Shift+←` 返回上一题（输入框中也可用 `Ctrl+Shift+←` 返回上一步）
- 跳过：`Ctrl+Shift+→` 在输入框中跳过当前输入并继续
- 取消：Esc 取消全部追问
- 进度：标题栏显示 `问题 3/18`

### 输入框特性

追问的自定义输入框与 dev 命令的任务描述输入框支持：
- **实时换行预览**：输入超长文本时，输入框上方会显示完整的换行预览（灰色文字），实时跟随输入变化
- **光标操作**：`←` 和 `→` 键可正常移动光标编辑已有内容（不触发返回）
- **返回上一题**：`Ctrl+Shift+←` 在输入框中返回上一题
- **跳过输入**：`Ctrl+Shift+→` 提交当前内容（可为空）并继续

## PRD 文档生成（/prd）

```text
/prd 支持邮箱密码注册登录，含密码重置
```

不带参数时弹一次输入框。PRD 由当前代理生成：

1. **确认** — 弹出对话框询问是否创建 PRD
2. **生成** — 当前代理读取需求描述 + 代码库理解，按模板生成 Markdown PRD
3. **保存** — 写入 `.pi-dev-output/pi-prd/<module>-<date>.md`
4. **后续操作** — 询问是否立即开始开发：
   - "是" — 将 PRD 作为开发指令发送给当前代理
   - "否" — 仅保存文件，稍后手动引用
   - "✏️ 自定义开发指令" — 输入自定义指令，与 PRD 一起发送

PRD 模板包含：Problem Statement、Solution、User Stories、Implementation Decisions、Testing Decisions、Out of Scope、Further Notes。

## Skills

| Skill | 来源 | 说明 |
|---|---|---|
| **blackbox-test** | 自制 | 全面黑盒测试，补充功能测试、冒烟测试及性能压力测试，确认缺陷并提交 Issue |
| **commander-pua-booster** | 自制 | AI 任务执行激励规范，供 `/dev-pre-check` 激励版在开启新会话开工时内置加载 |
| **deep-optimize** | 自制 | 深度性能优化与代码库精简，在独立分支按实测基线推进渐进式重构 |
| **issue-to-pr** | 自制 | 从 Git 平台 Issue 出发修复缺陷并创建 Pull Request |
| **pr-review-merge** | 自制 | 按风险审查 PR、最小复现、验证修复、检查 CI 并合并 |
| **project-audit-review** | 自制 | 全面审查项目，验证问题并逐项提交 Issue |
| **project-feature-discovery** | 自制 | 不修改源代码，探索并评估高价值新功能，提交需求 Issue |
| **prompt-check** | 自制 | 只读探索需求、形成验收口径并确认；dev 命令也使用该技能 |
| **review-html** | 自制 | git diff / commit / 显式基准引用审查，输出自包含的交互式 HTML 报告 |
| **sol-decision-council** | 自制 | 太阳议会：先查证再按依赖分层多轮提案，用户拍板全部细节并签署终版蓝图后才开工或归档保存 |
| **task-report-generator** | 自制 | 结束开发/排错/操作任务时输出标准化交付报告：结果与验证、前后对比、自我 Review、重述与预测 |

### 致谢

- 感谢 [rpiv-ask-user-question](https://github.com/juicesharp/rpiv-ask-user-question) 提供结构化问卷和选项预览的设计参考；本包内置 `dev_ask`，无需为类似功能额外安装该插件。

## 代码审查（review-html）

输入 `/skill:review-html`（或 `/review-diff`、`/review-commit` 模板）即可在当前代理中运行代码审查；审查结果以交互式 HTML 报告形式写入 `.pi-dev-output/pi-review/html/` 目录。

需要审查完整功能分支或版本累计改动时，输入 `/skill:review-html 基准引用：v0.12.0`。基准可为一个本地 branch、tag 或 commit，目标固定为当前 HEAD。技能使用唯一 merge-base 到固定 HEAD 的净 diff，报告记录输入引用、实际 SHA、文件清单以及未纳入的未提交改动；不会自动 fetch、切换分支或按最近提交数猜测范围。无净变更时明确报告空结果，无效引用或不唯一的共同祖先则停止并提示；原有未提交改动、最近 N 个 commit 和显式全库审查仍可使用。

详细报告中，每条已有问题提供“复制为 Markdown”按钮，可用鼠标或键盘操作，保留该条的路径、分类/重要程度、描述及已有位置、证据和建议。浏览器允许剪贴板写入时才提示成功；不支持或拒绝写入时显示同一份可选中文本，供手工复制。简洁摘要或没有独立问题的报告不增加复制按钮；复制不会补全缺失信息或自动创建 Issue。

## 使用方式

### 安装

```bash
# 通过 npm 安装（推荐）
pi install npm:@ghyper9023/pi-dev-workflow

# 或通过 git 安装
pi install git:github.com/cherish-ltt/pi-dev-workflow

# 或从本地目录安装
pi install /path/to/pi-dev-workflow
```

pi 会自动加载包内的 `skills/`、`prompts/`、`extensions/`、`themes/` 内容。
安装后执行 `/reload` 热加载所有变更。

### 包更新

```bash
pi install git:github.com/cherish-ltt/pi-dev-workflow
/reload
```

## 常见问题

**Q: dev 命令问几个问题？**
A: 0 个。任务原文就是命令参数（如 `/dev-feat 实现邮箱密码登录接口`），不带参数时才弹一次必填输入框；语言、测试命令、lint 命令等由项目探测自动补齐。

**Q: dev 命令与 `/dev-pre-check` 是什么关系？**
A: 两者通过 `extensions/pre-check.ts` 的 `confirmIntent` 共用 `prompt-check` 技能，但 dev 命令自行组装提示词（身份职责 + 默认验收标准）并由命令界面确认意图；`/dev-pre-check` 走太阳议会模式（无条件加载 `sol-decision-council`，多轮提案 + 终版蓝图签署确认开工后才执行）。可单独用 `/dev-pre-check` 校验任意任务，也可直接用 `/dev-feat` 等命令一步到位。

**Q: 验收标准会覆盖我自己写的吗？**
A: 不会。提示词里的验收标准段明确写明「任务描述中另有明确验收标准时，以任务描述为准」，默认条目只是收尾基线。

**Q: `/grill` 和 `/prd` 要在 `/dev-*` 之后运行吗？**
A: 不需要。两者都是独立命令，任何时候都能用：`/grill <方案描述>` 做提交前追问打磨，`/prd <需求描述>` 先生成 PRD。dev 命令不再触发它们。

**Q: `/grill` 中跳过或取消会怎样？**
A: 确认进入前选"否"或按 Esc，不生成问题。问卷中途取消不保存完整答案，也不发送执行请求；全部答完后先归档，再选「仅保存」或「保存并发送」，完成菜单 Esc 等同仅保存。生成问题阶段的消息不等于执行方案的请求。

**Q: 如何自定义 Grill 的问题数量和方向？**
A: 在 `extensions/grill-me-agent.ts` 中修改追问提示词即可控制问题方向和数量。问题数量由 LLM 自主决定（典型 15-40 题）。

**Q: 追问问答是否影响原方案？**
A: 追问问答以「方案追问记录」区块追加到原方案末尾，原方案内容不变。当前代理执行时会同时参考原方案 + 追问中确认的决策。

**Q: Grill 中如何返回上一题？**
A: 使用 `Ctrl+Shift+←` 返回上一题（在选项列表和自定义输入框中均适用）。裸 `←` 键在选项列表中无效果，在输入框中用于光标左移编辑文本。

**Q: 自定义输入框中的键位有哪些？**
A: `Enter` 确认提交，`Esc` 取消返回选项列表，`Ctrl+Shift+←` 返回上一题，`Ctrl+Shift+→` 跳过输入并继续，方向键 `←`/`→` 用于移动光标编辑已有文本。

**Q: Git 命令需要子代理吗？**
A: 不需要。Git 命令均直接通过 pi 的内置执行器运行 git，包括仅暂存的 `/git-commit-staged` 与 `/git-commit-staged-push`，结果会出现在当前会话中。

**Q: `/dev-pre-check` 会顺手改代码吗？**
A: 不会。意图校验阶段的提示词明确禁止修改/创建/删除文件、禁止运行有副作用的命令、禁止调用写入类工具、禁止输出代码与实施方案；只允许只读探查，并要求先探查代码库、在「已核实的现状」里交代真实文件与检索范围。只有你选择「是 — 意图正确，开始执行」后，才会把原始 prompt 作为真正的工作下发。

**Q: `/dev-pre-check` 等不到复述怎么办？**
A: 信号为「代理空闲且本轮产生了新的 assistant 文本」，以 500ms 间隔轮询、空闲阶段等待上限 20 分钟。代理忙碌（执行工具、或在 `dev_ask` 上等你作答）时不计超时，但整个复述环节最多等 30 分钟。超时后弹出「重试 / 取消」供你决定。

**Q: 不通过 `/dev-pre-check` 能使用 `dev_ask` 吗？**
A: 能。`dev_ask` 默认激活并供模型直接调用，普通对话和各类任务都可以使用；`/dev-pre-check` 不再管理它的激活状态，也不会在结束后移除。它保持 `model-only`，不能通过 codemode 间接调用，也没有独立的 `/dev-ask` 命令。

**Q: `/dev-pre-check` 会触发 Grill 或 PRD 吗？**
A: 不会。它与 `/grill`、`/prd` 完全独立；dev 命令也只是复用它的意图复述指令，不进入任何额外流程。

**Q: 生成的提示词保存到哪个目录？**
A: dev 命令组装出的提示词会作为用户消息出现在当前会话中（可直接回看）；`/grill` 会把追问记录保存到 `.pi-dev-output/pi-grill/answers/`，生成的问题文件放在 `.pi-dev-output/pi-grill/questions/`。

## License

双协议并行，任选其一：

- [MIT](./LICENSE-MIT)
- [Apache-2.0](./LICENSE-APACHE)

SPDX 标识：`MIT OR Apache-2.0`
