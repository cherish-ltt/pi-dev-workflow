# Unreleased

> 核心变化：重写 9 个技能的 `description`，聚焦精确触发路由、常见说法与负向边界。

## 🚀 Features

- 批量更新 `prompt-check`、`project-audit-review`、`issue-to-pr`、`blackbox-test`、`pr-review-merge`、`project-feature-discovery`、`task-report-generator`、`deep-optimize`、`sol-decision-council` 9 个技能的 YAML frontmatter `description` 字段：统一为触发意图、常见触发说法与不要触发场景三段式路由描述，各技能描述彼此独立、不引用其他技能名称，并改用 YAML 块标量避免 `#` 被误判为注释。

## 📦 Files Changed

| 类别 | 文件 |
|---|---|
| 修改 | `skills/prompt-check/SKILL.md`、`skills/project-audit-review/SKILL.md`、`skills/issue-to-pr/SKILL.md`、`skills/blackbox-test/SKILL.md`、`skills/pr-review-merge/SKILL.md`、`skills/project-feature-discovery/SKILL.md`、`skills/task-report-generator/SKILL.md`、`skills/deep-optimize/SKILL.md`、`skills/sol-decision-council/SKILL.md` |

## 🔗 Commit History

```text
8492fe1 feat(skills): 更新 9 个技能的 description 触发路由描述
```
