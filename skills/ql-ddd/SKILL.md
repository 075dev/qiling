---
name: ql-ddd
description: "DDD 结构审阅与改造讨论会——四维度诊断限界上下文边界、分层与依赖方向(含跨模块绕过 public/ 直连私有实现的确定性护栏)、战术建模要素、通用语言一致性,产出机读报告、审阅章节与重构方案;随后进入**多主题 DDD 改造讨论会**(D26/D28):子域分类→限界上下文与目标结构→**领域契约(职责/边界/内部组成/Query+Command+Event/依赖/不变量)**→通用语言表→聚合边界(三问判据)→**目录结构与依赖铁律**→**端到端走查**+改造路线图,逐主题反复讨论收敛,冻结《DDD 改造蓝图》(context/ddd-blueprint.md 九章,支持跨会话续作);蓝图冻结时才写 config.json 的 ddd 偏好并按路线图分步路由 /ql-replace,每步落地后复检对照蓝图。DDD 是架构级变更,必须反复探讨才能完成——一次拍板定终身是被禁止的。不改业务代码。"
---

<runtime_note>
**Zcode:**
- **确定性优先**：四维度中边界/分层/术语三项由 `scripts/engine/ddd-review.mjs` 纯确定性判定，零 LLM 探索开销；只有重构方案的撰写需要 AI
- **ZCode Dynamic Workflow 联动（默认启用）**：用户调用本技能即视为授权启动动态工作流——**优先按名调用** `CreateWorkflow({ saved: { name: "ql-ddd", args: { dimensions, noPlan } } })`（saved 路径免加载 dynamic-workflows 技能、免占位符渲染，最稳）。工作流跑**确定性体检段 + 重构方案撰写**；完成后**必须由主会话接手** D26 讨论会（报告解读 → AskUserQuestion 逐主题收敛 → 蓝图冻结）——AskUserQuestion 仅主会话可用，工作流无法替代。仅当按名调用失败时回退 `CreateWorkflow({ path: "<插件路径>/templates/workflows/ql-ddd.dwf.ts", args: { dimensions, noPlan } })`（path 方式须先加载 dynamic-workflows 技能）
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
帮助用户按 **领域驱动设计（DDD）** 管理项目结构：四维度确定性审阅 + AI 重构方案 + **DDD 改造讨论会（D26/D28）**：

1. **前置检查** —— `.qiling/scan/manifest.json` 必须存在（否则提示 `/ql-scan`）
2. **确定性审阅** —— `node <插件路径>/scripts/ddd-review.mjs --root . [--dimensions ...]`，产出：
   - `.qiling/scan/ddd-report.json`：结构化报告（四维度得分、综合评分与等级 A/B/C/D、问题清单含 `rule`/`severity`/`where`/`what`/`suggestion`、`unverified` 诚实边界）
   - `.qiling/docs/chapters/chapter-NN-ddd-audit.md`：人读审阅章（可进文档面板）
3. **重构方案（除非 `--no-plan`）** —— AI 基于报告生成 `.qiling/scan/ddd-refactor-plan.md`：
   - 按严重度排序的分步改造任务（每步：目标、涉及文件、验收标准、风险与回滚）
   - **只写方案，不改代码**；落地走 `/ql-add` / `/ql-replace`
4. **DDD 改造讨论会（D26/D28，本命令的价值核心）** —— DDD 是架构级变更，必须反复探讨才能完成：
   - **报告解读**：把 findings 翻译成业务语言逐条讲清（意味着什么 / 为什么是问题 / 属于哪类改造），涉及聚合根、限界上下文、贫血、核心域等概念时给一句话教学
   - **进入讨论会**（先问意图）：病灶含结构性问题 → 初始化 `context/ddd-blueprint.md`（蓝图，status=draft）；只想渐进 → 仅新增按 DDD（assess 后写 config，经确认）；只想了解现状 → 留档
   - **逐主题讨论**（多轮收敛，每个主题确认后才进下一个，用户有异议就回去重谈）：T1 子域分类（核心/支撑/通用）→ T2 限界上下文与目标结构（含"不负责"栏，Mermaid 推 `ql_design_panel` 看图拍板）→ **T3 领域契约**（每上下文按 `references/domain-contract-template.md` 填六节：职责/边界/内部组成/Query+Command+Event/依赖/不变量；公开入口 3~8 个，接口名表达业务意图）→ T4 通用语言表 → T5 聚合边界（三问判据 + 明确标注"无聚合"的上下文）→ **T6 目录结构与依赖铁律**（`references/module-structure-template.md`：跨模块只 import 对方 `public/`，落地机制选型）→ **T7 端到端走查 + 改造路线图**（真实功能走一遍，至少一条严禁跨越的边界在时序图中体现）；产出实时写入蓝图九章
   - **蓝图冻结**（唯一拍板点）：**七主题全部收敛 + 冻结前自检清单全绿**后才写 `config.json`（`ddd.enabled`/`mode`/`scope="ddd-blueprint"`），并给出路线图第 1 步派发指令；讨论中不写 config，避免半成品决策泄漏
   - **落地与复检循环**：每步落地后重跑 `/ql-ddd` 对照蓝图验收，复检记录追加蓝图附录 A；复检须核对①该步涉及的上下文契约是否仍成立、②`cross-module-private-import` 违规数是否下降；不达标则回讨论会修订蓝图（附录 B 追加）；蓝图跨会话续作（draft 落盘，下次自动从最后一个未收敛主题继续）
   - **纪律**：config 写入只在蓝图冻结时刻；蓝图冻结后只能经附录 B 追加修订；本命令不改业务代码
5. **复核闭环** —— 每步改造后重跑 `/ql-ddd` 对照蓝图验收并记录（见第 4 条循环）

**四维度：**

| 维度 | 确定性检查项 |
|------|--------------|
| `boundaries` | 技术层命名分包（`services/`、`controllers/`）、上帝模块（出度+入度双高）、伪共享内核（通用命名被多模块依赖）、模块职责文本重叠（Jaccard ≥ 0.5） |
| `layering` | 识别 domain/application/infrastructure 分层、反向依赖（内层依赖外层）、循环依赖（图 DFS 找环）、**跨模块绕过 `public/` 直连私有实现**（`cross-module-private-import`，D28） |
| `tactical` | 词法识别聚合根/值对象/领域服务/仓储/领域事件，检出贫血领域模型与关键要素缺失 |
| `ubiquitous` | 内置同义词组（user/account/member…）术语漂移、命名风格混用（snake/kebab/camel/Pascal） |

**评分规则：** 每维度从 100 分起扣（critical −20~25、warning −8~12、info −3~4），综合分 = 各维度均分；等级 ≥85=A、≥70=B、≥55=C、否则 D。

**产出：**
- `.qiling/scan/ddd-report.json`
- `.qiling/docs/chapters/chapter-NN-ddd-audit.md`
- `.qiling/scan/ddd-refactor-plan.md`（`--no-plan` 时跳过）
- `.qiling/planning/context/ddd-blueprint.md`（讨论会产出，九章冻结制）
- `config.json` 的 `ddd` 偏好段（蓝图冻结时）

**下一步：** 按蓝图路线图分步走 `/ql-add` 或 `/ql-replace` 落地；每步落地后重跑 `/ql-ddd` 对照蓝图复核
</objective>

<execution_context>
@../../workflows/ddd.md
@../../scripts/engine/ddd-review.mjs
@references/domain-contract-template.md
@references/module-structure-template.md
@references/ddd-concepts.md
@../../templates/review.md
</execution_context>

<process>
**优先走动态工作流（默认）**：按名调用 `CreateWorkflow({ saved: { name: "ql-ddd", args: { dimensions, noPlan } } })`——工作流执行确定性体检 + 重构方案撰写；工作流返回后，**主会话立即接手 D26/D28 讨论会**（按 `workflows/ddd.md` 步骤 3.5：报告解读 → AskUserQuestion 确认进入讨论会 → T1-T7 逐主题收敛 → 冻结前自检清单 → 蓝图冻结时才写 config 偏好），不因工作流完成而跳过引导。
**回退（内联执行）**：按名调用失败或用户明确要求内联时，严格按 `workflows/ddd.md` 端到端执行：
1. 前置检查 manifest.json；
2. 运行确定性审阅脚本并读取报告；
3. （可选）生成重构方案文档；
4. 报告解读与 DDD 改造讨论会（步骤 3.5，T1-T7 逐主题收敛 + 冻结前自检 + 蓝图冻结）。
</process>
