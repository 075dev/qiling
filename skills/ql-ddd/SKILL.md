---
name: ql-ddd
description: "DDD 结构审阅——四维度诊断限界上下文边界、分层与依赖方向、战术建模要素、通用语言一致性，产出机读报告、审阅章节与重构方案文档（只诊断建议，不改代码）"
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

<runtime_note>
**Zcode:**
- **确定性优先**：四维度中边界/分层/术语三项由 `scripts/ddd-review.mjs` 纯确定性判定，零 LLM 探索开销；只有重构方案的撰写需要 AI
- **ZCode Dynamic Workflow 联动**：当用户显式要求使用工作流（如“用工作流跑 `/ql-ddd`”）时，调用 `CreateWorkflow({ path: "<插件路径>/templates/workflows/ql-ddd.dwf.ts", args: { dimensions, noPlan, dddScript: "<插件路径>/scripts/ddd-review.mjs" } })`，获得阶段图、评分看板与重构方案闭环
- 审阅章可直接在可视化文档面板中阅读（说“打开文档面板”）
- 前置依赖：`.qiling/scan/manifest.json`（缺失 → 先跑 `/ql-scan`）
</runtime_note>

<context>
**触发场景：**
- 项目采用或希望采用 DDD（领域驱动设计）组织代码结构，需要体检
- 接手存量项目，想评估其是否具备清晰的限界上下文与分层
- 重构前摸底：识别上帝模块、循环依赖、贫血模型、术语漂移
- 改造完成后复核结构健康度是否提升

**与相邻命令的关系：**
- `/ql-scan` = 从代码反推**项目全景**（模块/功能/API 文档树），是 `/ql-ddd` 的数据源
- `/ql-ddd` = 在扫描清单之上做**结构质量体检**，不产出文档树
- `/ql-add` / `/ql-replace` = 落地结构改造（`/ql-ddd` 只给方案，不动代码）
- `/ql-design` = 讨论定契约；若 DDD 审阅暴露契约层面的边界问题，可回 `/ql-design` 重审
</context>

<objective>
帮助用户按 **领域驱动设计（DDD）** 管理项目结构，四维度确定性审阅 + AI 重构方案：

1. **前置检查** —— `.qiling/scan/manifest.json` 必须存在（否则提示 `/ql-scan`）
2. **确定性审阅** —— `node <插件路径>/scripts/ddd-review.mjs --root . [--dimensions ...]`，产出：
   - `.qiling/scan/ddd-report.json`：结构化报告（四维度得分、综合评分与等级 A/B/C/D、问题清单含 `rule`/`severity`/`where`/`what`/`suggestion`、`unverified` 诚实边界）
   - `.qiling/docs/chapters/chapter-NN-ddd-audit.md`：人读审阅章（可进文档面板）
3. **重构方案（除非 `--no-plan`）** —— AI 基于报告生成 `.qiling/scan/ddd-refactor-plan.md`：
   - 按严重度排序的分步改造任务（每步：目标、涉及文件、验收标准、风险与回滚）
   - **只写方案，不改代码**；落地走 `/ql-add` / `/ql-replace`
4. **复核闭环** —— 改造后重跑 `/ql-ddd`，对比评分变化

**四维度：**

| 维度 | 确定性检查项 |
|------|--------------|
| `boundaries` | 技术层命名分包（`services/`、`controllers/`）、上帝模块（出度+入度双高）、伪共享内核（通用命名被多模块依赖）、模块职责文本重叠（Jaccard ≥ 0.5） |
| `layering` | 识别 domain/application/infrastructure 分层、反向依赖（内层依赖外层）、循环依赖（图 DFS 找环） |
| `tactical` | 词法识别聚合根/值对象/领域服务/仓储/领域事件，检出贫血领域模型与关键要素缺失 |
| `ubiquitous` | 内置同义词组（user/account/member…）术语漂移、命名风格混用（snake/kebab/camel/Pascal） |

**评分规则：** 每维度从 100 分起扣（critical −20~25、warning −8~12、info −3~4），综合分 = 各维度均分；等级 ≥85=A、≥70=B、≥55=C、否则 D。

**产出：**
- `.qiling/scan/ddd-report.json`
- `.qiling/docs/chapters/chapter-NN-ddd-audit.md`
- `.qiling/scan/ddd-refactor-plan.md`（`--no-plan` 时跳过）

**下一步：** 按方案走 `/ql-add` 或 `/ql-replace` 落地；改造后重跑 `/ql-ddd` 复核
</objective>

<execution_context>
@../../workflows/ddd.md
@../../scripts/ddd-review.mjs
@../templates/review.md
</execution_context>

<process>
严格按 `workflows/ddd.md` 端到端执行：
1. 前置检查 manifest.json；
2. 运行确定性审阅脚本并读取报告；
3. （可选）生成重构方案文档；
4. 呈现评分、问题清单与下一步建议。
</process>
