---
name: ql:update
description: 升级迁移——器灵插件更新后使用:一键完成三处升级收尾(项目工件 .qiling/planning/ 迁移、AGENTS.md 管理块重渲染、ZCode 动态工作流刷新);先 dry-run 预览、自动备份、幂等可重复;契约与决策内容永不触碰
argument-hint: "[--dry-run] [--skip-workflows] [--skip-agents]"
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - TodoWrite
  - AskUserQuestion
requires: []
---

<objective>
**插件升级后的全量收尾**,让已有项目与已投放产物安全跟上新版器灵。

**升级影响三处产物,漏一处就是静默漂移:**

| 受影响面 | 载体 | 不同步的后果 |
|----------|------|--------------|
| 项目工件 | `.qiling/planning/` | 旧格式字段被新脚本误读或忽略 |
| AGENTS.md 管理块 | 项目根 `AGENTS.md` 的 `ql:managed` 块 | 宿主每轮注入过时的触发表/铁律/契约版本 |
| ZCode 动态工作流 | `~/.zcode/workflows/` + `~/.zcode/qiling/` | 工作流调用旧版脚本签名,升级后静默失效 |

**核心纪律:**
1. **确定性优先** —— 三处刷新都是幂等脚本调用(`migrate.mjs` / `agents.mjs` / `install-workflows.mjs`),不由 AI 即兴改文件
2. **先看后改** —— 迁移先 dry-run 预览;AGENTS.md 与工作流先 `--check` 测漂移
3. **用户内容不可触碰** —— openapi.yaml、event-flow.md、decisions.md 永不修改;AGENTS.md 手写区永不修改
4. **提示不代改** —— 历史报告结构差异、章节文档滞后,只转述建议
5. **不存在的不创建** —— 未初始化项目不该被塞进 AGENTS.md 与全局工作流
6. **留锚点** —— 迁移后 STATE.md 写入 ql_version,后续升级精确比较

**产出:**
- 迁移后的 `.qiling/planning/` 工件 + STATE.md 版本锚点
- 重渲染的 `AGENTS.md` 管理块(手写区原样保留)
- 刷新后的动态工作流与稳定入口
- 备份 `.qiling/planning-backups/.backup-<旧版本>/`
- 升级报告(会话输出:三处各自结果 + 提示项 + 备份路径)

**下一步:** 完成;建议跑 `/ql-next` 从磁盘重新推导当前位置
</objective>

<execution_context>
@../workflows/update.md
</execution_context>

<process>
端到端执行,按「工件 → AGENTS.md → 动态工作流」三步推进,互不阻断(某步失败不阻止其余步骤,报告中如实标注)。
保留所有工作流门控(dry-run 预览、自动备份、用户内容不可触碰、手写区不动、提示不代改)。
</process>
