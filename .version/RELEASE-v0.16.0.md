# v0.16.0

> 核心变化：新增 5 个工作流技能，移除 3 个旧技能，并同步更新文档与测试。

## 🚀 Features

- 新增 `blackbox-test` 技能：全面黑盒测试，补充功能测试、冒烟测试及性能压力测试，确认缺陷并提交 Issue。
- 新增 `deep-optimize` 技能：深度性能优化与代码库精简，在独立分支按实测基线推进渐进式重构。
- 新增 `issue-to-pr` 技能：从 Git 平台 Issue 出发修复缺陷并创建 Pull Request。
- 新增 `pr-review-merge` 技能：按风险审查 PR、最小复现、验证修复、检查 CI 并合并。
- 新增 `project-feature-discovery` 技能：不修改源代码，探索并评估高价值新功能，提交需求 Issue。
- `project-audit-review` 改为明确禁止子代理，所有审查由当前代理独立完成。
- 更新 `task-report-generator` 的表格对齐与空行格式。

## 🔧 Refactor

- 移除 `grilling`、`karpathy-guidelines`、`to-prd` 技能，并清理 README 与测试中的引用。
- 修正黑盒测试技能目录名为 `blackbox-test`，与 frontmatter `name` 一致。
- 更新 README 技能列表与目录结构，同步 package.json 描述。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 新增 | `skills/blackbox-test/SKILL.md`、`skills/deep-optimize/SKILL.md`、`skills/issue-to-pr/SKILL.md`、`skills/pr-review-merge/SKILL.md`、`skills/project-feature-discovery/SKILL.md` |
| 删除 | `skills/grilling/SKILL.md`、`skills/karpathy-guidelines/SKILL.md`、`skills/to-prd/SKILL.md` |
| 修改 | `skills/project-audit-review/SKILL.md`、`skills/task-report-generator/SKILL.md`、`README.md`、`tests/test-no-subagents.mjs`、`package.json`、`package-lock.json` |

## 🔗 Commit History

```text
1ab36ee feat(skills): 新增 5 个工作流技能并移除 3 个旧技能
```
