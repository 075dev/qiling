---
name: ql:ddd
description: DDD 结构审阅——四维度诊断限界上下文边界、分层依赖方向、战术建模要素与通用语言一致性，产出机读报告、审阅章节与重构方案文档
argument-hint: "[--dimensions boundaries,layering,tactical,ubiquitous] [--no-plan]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Agent
  - CreateWorkflow
  - AskUserQuestion
---

<objective>
**DDD 结构审阅**——帮助用户按领域驱动设计管理项目结构：

1. **前置**：确认 `.qiling/scan/manifest.json` 存在（缺失 → 提示先跑 `/ql-scan`）
2. **确定性审阅**：运行 `node <插件路径>/scripts/ddd-review.mjs`，四维度体检并评分
3. **产出双报告**：`.qiling/scan/ddd-report.json`（机读）+ `.qiling/docs/chapters/chapter-NN-ddd-audit.md`（人读，可进文档面板）
4. **重构方案**：基于报告由 AI 生成 `.qiling/scan/ddd-refactor-plan.md`（分步任务清单，**不改任何代码**）

**四个审阅维度：**

| 维度 | 检查内容 |
|------|----------|
| `boundaries` 限界上下文边界 | 技术层命名分包、上帝模块、伪共享内核、模块职责文本重叠 |
| `layering` 分层与依赖方向 | domain → application → infrastructure 单向、反向依赖、循环依赖 |
| `tactical` 战术建模要素 | 聚合根 / 值对象 / 领域服务 / 仓储 / 领域事件落地情况 |
| `ubiquitous` 通用语言一致性 | 同义词组术语漂移、命名风格混用 |

**纪律：**
- 审阅**只诊断与建议**，绝不修改业务代码；需要落地改造时走 `/ql-add` 或 `/ql-replace`
- 所有发现必须带 `file:line` 或模块路径证据，无证据的猜测不进报告
- 无法判定的项显式写入 `unverified`，不冒充已检查

**标志：**
- `--dimensions <逗号分隔>` —— 只检测指定维度（缺省全查）
- `--no-plan` —— 只产出审阅报告，跳过重构方案文档

**产出：**
- `.qiling/scan/ddd-report.json`
- `.qiling/docs/chapters/chapter-NN-ddd-audit.md`
- `.qiling/scan/ddd-refactor-plan.md`（除非 `--no-plan`）

**下一步：** 按重构方案走 `/ql-add`（纯追加）或 `/ql-replace`（结构替换）；改造后重跑 `/ql-ddd` 复核评分
</objective>

<execution_context>
@../workflows/ddd.md
@../scripts/ddd-review.mjs
</execution_context>

<process>
端到端执行。
保留所有门控（前置 manifest 检查、确定性四维度审阅、证据要求、unverified 诚实标注、不改代码）。
</process>
