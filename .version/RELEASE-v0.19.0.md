# v0.19.0

> 核心变化：新增 `/perf-deep-optimize` 深度性能优化两阶段命令（本地直出前置问卷 + 只读源码探查与特殊业务约束确认 + `deep-optimize` / `task-report-generator` 执行与报告），补全顺序紧跟 `/dev-pre-check`；同步对齐仓库内全部已有技能至最新版本。

## 🚀 Features

- 新增 `extensions/perf-deep-optimize.ts`，注册 `/perf-deep-optimize` 命令：
  - 无参数时直接以当前项目整体为目标，不弹目标输入框。
  - 触发命令后先由扩展本地复用 `dev-ask.ts` 的 `runQuestionnaire`（零模型 Token）询问「优化取向」（性能与内存平衡 / 速度优先 / 内存优先）与「改动深度」（仅优化内部实现 / 可改 Public API / 允许彻底重构），并将选项标签与详情说明一并写入提示词。
  - 阶段 1 只读通读源码，排查非性能算法类的特殊业务约束，按需对 0~N 处特殊位置发起「遵守原逻辑 / 允许突破限制」确认，再汇总边界由 `dev_ask` 确认开工（支持「确认开工 / 调整边界 / 取消优化」）。
  - 阶段 2 确认开工后加载 `deep-optimize` 与 `task-report-generator` 技能执行优化并输出结构化交付报告，用户已确认的边界优先级高于技能默认红线。
- 调整 `extensions/pre-check.ts`：
  - 将补全优先列表更新为 `["dev-pre-check", "perf-deep-optimize"]`，使 `/perf-deep-optimize` 在命令补全中紧排 `/dev-pre-check` 之后。
  - 导出 `waitForRestatement` 供复用，并在提示词中显式约束优先使用自带 `dev_ask`（不可用时允许降级使用外部 `ask` 类工具）。
- 导出 `extensions/dev-ask.ts` 的 `runQuestionnaire` 及其类型供扩展本地复用。
- 同步对齐仓库内已有的 9 个技能文件（`blackbox-test`、`deep-optimize`、`issue-to-pr`、`pr-review-merge`、`project-audit-review`、`project-feature-discovery`、`prompt-check`、`sol-decision-council`、`task-report-generator`）至最新版本。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 新增 | `extensions/perf-deep-optimize.ts`、`tests/test-perf-deep-optimize.mjs` |
| 修改 | `extensions/dev-ask.ts`、`extensions/pre-check.ts`、`README.md`、`tests/test-no-subagents.mjs`、`skills/*/SKILL.md` |

## 🔗 Commit History

```text
bb73b15 feat(perf): 新增 /perf-deep-optimize 深度性能优化命令
0413b2b chore(skills): 对齐仓库已有技能至最新规范
```
