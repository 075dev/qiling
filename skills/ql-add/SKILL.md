---
name: ql-add
description: "加功能——把新功能补进现有项目:定位到章节体系中的位置(可指定,或自动判断),更新契约,增量构建,更新对应章节文档。适合在已用器灵工作流的项目上追加功能。"
---

<runtime_note>
**Zcode:**
- 增量构建复用 `Agent(subagent_type="ql-builder-coordinator", ...)`,任务范围限定为新端点/事件
- 定位有歧义时用 `AskUserQuestion`;不可用时按 Never-Ask 降级(证据最强的单一匹配;全新领域默认新建章节)
- **ZCode Dynamic Workflow 联动（默认启用）**：用户调用本技能即视为授权启动动态工作流——**优先按名调用** `CreateWorkflow({ saved: { name: "ql-add", args: { feature, changeId, testCmd, reviewDepth } } })`（saved 免加载 dynamic-workflows 技能、免占位符渲染，最稳）；仅当按名调用失败时回退 `CreateWorkflow({ path: "<插件路径>/templates/workflows/ql-add.dwf.ts", args: { feature, changeId, testCmd, reviewDepth } })`（path 方式须先加载 dynamic-workflows 技能）。获得增量草案预览、聚焦实现、全量验证门控与预打包评审闭环。
</runtime_note>

<context>
**定位:** 功能补充是章节循环的**旁路入口**——在已初始化的器灵项目上追加功能,不重开讨论循环。

**前置:**
- `.qiling/planning/context/openapi.yaml` 已存在(不存在 → 提示先 `/ql-design` 或 `/ql-scan`)

**标志:**
- `--at <章节|资源>` —— 定向指定落点(如 `--at chapter-02` 或 `--at orders`);留空则自动判断
</context>

<objective>
**把新功能加进现有章节体系**,防范"加功能不走契约"和"文档与代码脱节":

1. **定位** —— 判断新功能落在哪个章节/资源域:用户 `--at` 指定优先;留空则按契约与章节证据自动判断,歧义时询问
2. **补契约（支持 `changes/` 增量草案隔离或就地修订，D17）** —— 多任务并行或需 2 分钟先审再合时，用 `node <插件路径>/scripts/change-delta.mjs create <slug> --type add` 在 `.qiling/planning/changes/<id>/` 隔离编写增量草案并用 `preview` 查冲突（可用 `ql_design_panel({ tab: "changes" })` 可视化复核），交付时随 `/ql-deliver` 归并进主 `openapi.yaml`；单任务也可直接就地写入 `openapi.yaml` + `event-flow.md`；新决策追加 `decisions.md`（冲突走“取代 D-N”，不静默推翻）
3. **增量构建** —— 派发协调器,任务范围限定为新端点/事件,波次并行实现(骨架 → 填充)
4. **验证 + 评审** —— 与 `/ql-build` 同标准:契约符合性 + fresh evidence + `ql-reviewer` 三结论
5. **更新章节** —— 对应章节文档同步更新;新建章节时按 `/ql-doc` 结构生成

**产出:**
- 新功能代码 + 测试
- 更新后的 openapi.yaml / event-flow.md / 章节文档 / 索引
- `.qiling/planning/build/`(增量报告)与 `.qiling/planning/add/NNN-<slug>.md`(定位记录 + 验收清单)

**下一步:** `/ql-deliver`(交付本批功能)
</objective>

<execution_context>
@../../workflows/add.md
@../templates/openapi-spec.yaml
@../templates/event-flow.md
@../templates/decisions.md
</execution_context>

<process>
**前置（主会话，按 `workflows/add.md` 步骤 1-3）**：①定位落点（章节定位 + D22 DDD 适配判定，含 AskUserQuestion）；②补契约（增量草案或就地修订，含决策追加与版本递增）；这些是设计动作，不走工作流。
**优先走动态工作流（默认）**：契约就绪后按名调用 `CreateWorkflow({ saved: { name: "ql-add", args: { feature, changeId, testCmd, reviewDepth } } })`——工作流执行增量草案预览、聚焦实现、全量验证门控与预打包评审；工作流返回后主会话核对报告。
**主会话接收尾**：章节同步（`/ql-doc` 逻辑）与 STATE 更新。
**回退（内联执行）**：按名调用失败或用户明确要求内联时，端到端执行，保留所有工作流门控（定位、契约先行、增量波次并行、验证、独立评审）。
</process>
