---
name: ql:ddd
description: DDD 结构审阅与改造讨论会——四维度诊断限界上下文边界、分层依赖方向（含跨模块绕过 public/ 直连私有实现的确定性护栏）、战术建模要素与通用语言一致性；随后进入七主题 DDD 改造讨论会（子域分类→目标结构→领域契约→通用语言→聚合边界→目录与依赖铁律→端到端走查+路线图），反复收敛后冻结《DDD 改造蓝图》，按蓝图分步路由改造并复检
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
**DDD 结构审阅与改造讨论会**——DDD 是整个设计结构的变更，必须反复探讨才能完成：

1. **前置**：确认 `.qiling/scan/manifest.json` 存在（缺失 → 提示先跑 `/ql-scan`）
2. **确定性审阅**：运行 `node <插件路径>/scripts/ddd-review.mjs`，四维度体检并评分
3. **产出双报告**：`.qiling/scan/ddd-report.json`（机读）+ `.qiling/docs/chapters/chapter-NN-ddd-audit.md`（人读，可进文档面板）
4. **重构方案**：基于报告由 AI 生成 `.qiling/scan/ddd-refactor-plan.md`（分步任务清单，**不改任何代码**）
5. **DDD 改造讨论会（D26/D28，价值核心）**：报告解读（findings 翻译成业务语言 + 概念教学）→ 经用户确认进入讨论会 → 逐主题反复收敛（T1 子域分类 / T2 限界上下文与目标结构（含"不负责"栏，Mermaid 推面板）/ T3 领域契约（六节：职责/边界/内部组成/Query+Command+Event/依赖/不变量）/ T4 通用语言表 / T5 聚合边界（三问判据）/ T6 目录结构与依赖铁律 / T7 端到端走查 + 改造路线图）→ **冻结前自检清单全绿后**冻结 `.qiling/planning/context/ddd-blueprint.md`（唯一拍板点，冻结时才写 `config.json` 的 ddd 偏好）→ 按路线图分步路由 `/ql-replace`，每步落地后复检对照蓝图验收；蓝图支持跨会话续作
   - 存量改动成本高时可选"仅新增按 DDD"（assess 判定写 config，经确认）；只想了解现状可留档不落地

**四个审阅维度：**

| 维度 | 检查内容 |
|------|----------|
| `boundaries` 限界上下文边界 | 技术层命名分包、上帝模块、伪共享内核、模块职责文本重叠 |
| `layering` 分层与依赖方向 | domain → application → infrastructure 单向、反向依赖、循环依赖、**跨模块绕过 `public/` 直连私有实现**（`cross-module-private-import`） |
| `tactical` 战术建模要素 | 聚合根 / 值对象 / 领域服务 / 仓储 / 领域事件落地情况 |
| `ubiquitous` 通用语言一致性 | 同义词组术语漂移、命名风格混用 |

**纪律：**
- **DDD 是架构级变更，一次拍板定终身被禁止**——每个讨论主题必须经用户确认收敛，用户有异议就回去重谈；讨论可跨会话（蓝图 draft 落盘续作）
- **冻结前自检**：九章内容 + 七主题收敛 + 自检清单全绿才允许冻结，不得带病冻结
- 讨论会只写蓝图与 config（冻结时），不改业务代码；落地永远路由到 `/ql-add` / `/ql-replace`
- config 写入只发生在蓝图冻结时刻；冻结后的蓝图只能经附录 B 追加修订，不静默改写已达成的决策
- 业务语义问题（核心域、上下文划分、契约暴露什么）由用户主导，AI 提供选项与结构化建议
- 所有发现必须带 `file:line` 或模块路径证据；无法判定的项显式写入 `unverified`

**标志：**
- `--dimensions <逗号分隔>` —— 只检测指定维度（缺省全查）
- `--no-plan` —— 只产出审阅报告，跳过重构方案文档（讨论会仍可进行，基于报告本身）

**产出：**
- `.qiling/scan/ddd-report.json`
- `.qiling/docs/chapters/chapter-NN-ddd-audit.md`
- `.qiling/scan/ddd-refactor-plan.md`（除非 `--no-plan`）
- `.qiling/planning/context/ddd-blueprint.md`（讨论会产出，九章冻结制）
- `config.json` 的 `ddd` 偏好段（蓝图冻结时）

**下一步：** 按蓝图路线图分步执行——每步跑 `/ql-replace`（任务卡 = 蓝图对应步骤），落地后重跑 `/ql-ddd` 对照蓝图验收并记录复检
</objective>

<execution_context>
@../workflows/ddd.md
@../scripts/ddd-review.mjs
</execution_context>

<process>
端到端执行。
保留所有门控（前置 manifest 检查、确定性四维度审阅、证据要求、unverified 诚实标注、不改代码）。
</process>
