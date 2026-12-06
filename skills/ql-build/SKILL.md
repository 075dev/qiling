---
name: ql-build
description: "AI 波次并行构建——确定性预编译(plan.json + briefs/)、按基线走骨架或单阶段直填、单次新鲜验证、预打包独立评审(quick/standard/deep)"
---

<runtime_note>
**Zcode:**
- 开工前先执行确定性预编译 `node <插件路径>/scripts/build-prep.mjs`，产出 `plan.json` 与单任务切片 `briefs/<task-id>.md`
- `Agent(subagent_type="ql-builder-coordinator", ...)` 派发协调器（消费 `plan.json`，不再让协调器通读大契约推导依赖）
- 协调器内并行派发 `Agent(subagent_type="ql-builder-worker", ...)` 派发 worker（每个 worker 只读自己的 `briefs/<task-id>.md`，禁止全量 `cat openapi.yaml`）
- 验证完成后先执行 `node <插件路径>/scripts/review-pack.mjs` 生成预打包 `review-package.md`，再由主会话直接派发 `Agent(subagent_type="ql-reviewer", ...)` 独立评审
- 同波次的 Agent 调用必须**在单次消息中并行发起**，不要串行 await
- **思考深度分层（D14）**：本技能不再全局钉死 `effort: max`。探索/脚本调用/机械任务保持轻量快执行，只有复杂集成、安全路径与 `deep` 档评审才投入深度推理
- **ZCode Dynamic Workflow 联动（默认启用）**：用户调用本技能即视为授权启动动态工作流——**优先按名调用** `CreateWorkflow({ saved: { name: "ql-build", args: { testCmd, reviewDepth, singlePass } } })`（saved 免加载 dynamic-workflows 技能、免占位符渲染，最稳）；仅当按名调用失败时回退 `CreateWorkflow({ path: "<插件路径>/templates/workflows/ql-build.dwf.ts", args: { testCmd, reviewDepth, singlePass } })`（path 方式须先加载 dynamic-workflows 技能）。启用确定性预编译（孤儿 worktree 清扫 + Safe Resume Gate）、波次看板、绿基线硬门控与预打包独立评审。
</runtime_note>

<objective>
**AI 波次并行构建（极速预编译版）** —— 确定性前置 + 按需单阶段 + 单次验证 + 预打包评审：

### 阶段 0: 确定性预编译 + 派发决策门

**先用确定性脚本替代 LLM 冷启动探索（D14）：**

```bash
node <插件路径>/scripts/build-prep.mjs --root <项目根> [--single-pass]
```

一条命令百毫秒级产出：
- `.qiling/planning/build/plan.json`：任务清单、覆盖矩阵、共享接口、Kahn 波次划分、同形批处理建议、`package.json` 验证命令与实现基线判定（`greenfield` / `brownfield`）；
- `.qiling/planning/build/briefs/<task-id>.md`：每个任务的自包含极简切片（含本端点 YAML + Schema 闭包 + 相关 D-N 决策 + `.qiling/scan/manifest.json` 存量源码锚点 + 验证命令）。

**派发前三问（先决定"要不要走编排"）：**
1. **产物体积** —— 这步会产生大量中间细节（几百行代码、多文件 diff）吗？会 → 派发
2. **独立性** —— 这步需要与实现者零共享记忆吗（独立评审）？需要 → 必须派发
3. **交互性** —— 这步需要用户输入或人工决策吗？需要 → 留在主对话

**内联阈值：** 从 `plan.json`（读自 `config.json` `parallelization.inline_threshold`，默认 `3`）判定。活跃任务数 ≤ 阈值时，**整个构建与验证由主会话内联执行，不派协调器**（设 `0` = 总是派发）。

**单阶段直填（`single_pass`）：** 传入 `--single-pass`、或 `config.build.skeleton_first=false`、或 `baseline=brownfield` 且 `config.build.brownfield_single_pass=true`（默认）时，**跳过独立骨架阶段，直接进入阶段 2 单阶段增量实现**，省去一整轮探索、worktree 与合并往返。

**反触发（不要走本工作流）：** 单文件小修用 `/ql-fix`；单个功能追加用 `/ql-add`；替换既有功能用 `/ql-replace`。

### 阶段 1: Walking Skeleton（绿地并行骨架，棕地/单阶段自动跳过）

仅绿地且未指定 `--single-pass` / `--fill-only` 时执行：
- 协调器直接读取 `plan.json` 按波次并行派发 worker（同形 LIGHT 任务可按 `batch_candidates` 合批）
- worker 只读对应 `briefs/<task-id>.md`，产出最小 mock 骨架，不写业务逻辑
- 合并 + 连通性验证 + 绿基线门 → 写 `skeleton-report.md`

### 阶段 2: 填充真实逻辑 / 单阶段增量实现（并行）

- 协调器**直接复用 `plan.json`**（不再重推依赖图与波次）
- worker 在骨架上增量替换 mock 为真实实现（或单阶段直接按契约实现/对齐存量），补充错误处理与测试
- 每波合并前实测 `Files` 边界，合并后过绿基线门 → 写 `fill-report.md`

### 阶段 3: 单次新鲜验证（取消第三次协调器冷启动）

**同一 HEAD 提交下，完整验证套件只跑一次，不再“协调器跑一遍 + 主会话再重跑一遍”：**
- 由主会话直接执行 `plan.json` 中探测到的全部验证命令（`test` / `typecheck` / `lint` / `build` / `validate`，存在即必须跑——宪法 C5）+ 对照契约/流程图核对
- 将真实命令输出、退出码与 **`verified_at_commit: <HEAD>`** 写入 `.qiling/planning/build/verification.md`
- 已知基线失败标 `PRE-EXISTING` + 短标识；验证完成前不做任何"完成"声明

### 阶段 4: 预打包独立评审（quick / standard / deep）

验证通过后，主会话**先跑确定性预打包脚本**，再直接派发 `ql-reviewer`（全新上下文，不经协调器）：

```bash
node <插件路径>/scripts/review-pack.mjs --root <项目根> [--depth quick|standard|deep] [--round 1]
```

- 评审者 **1 次 `Read` 读完 `review-package.md`**（含过滤噪音后的 `diff -U8`、已扫完的静态 S3/S7/密钥/类型逃逸清单、带 `HEAD` 锚点的 `FRESH` 验证快照）
- **硬性提速纪律**：禁止全仓爬虫、禁止重复跑 `git diff`、对 `FRESH` 且 `passed` 的测试套件严禁重跑；仅**高置信度 `critical`** 阻断交付，低置信度疑虑记入「待人工确认」
- `criticals_found` → **单个 Fixer 批量修复全部 critical**（不按条拆多子代理）→ 只重跑受影响验证 → 用 `review-pack.mjs --base <FIX_BASE> --round 2` 生成**增量复审包** → 复审（最多 2 轮）
- 两轮不收敛 → 停止，报告僵局，交用户决定（人工修复 / WAIVED / 回滚）

**串行铁律：** 验证与评审严格串行——所有验证命令退出后才派发评审，评审期间不并行跑重型测试。

**DDD 实现约束（D22/D24，按 `config.json` 的 `ddd.mode` 档位生效）：** `full`（核心域）六条——分层单向、按聚合组织（行为不外泄）、一次事务只改一个聚合、默认值对象按需实体、收束入口唯一、沿用既有术语；`light`（支撑域）三条——分层单向、收束入口唯一、沿用既有术语。违反者在 fill-report 显式标注，交 `/ql-review` 的 DDD 一致性检查复核。

**产出：**
- 实际代码
- `.qiling/planning/build/plan.json` 与 `.qiling/planning/build/briefs/<task-id>.md`
- `.qiling/planning/build/skeleton-report.md`（仅双阶段时）
- `.qiling/planning/build/fill-report.md`
- `.qiling/planning/build/verification.md`（带 `verified_at_commit`）
- `.qiling/planning/build/review-package.md`（复审时 `review-package-rN.md`）
- `.qiling/planning/build/review.md`
- `.qiling/planning/build/waves/<wave-id>-<task>.md`

**下一步：** `/ql-deliver`
</objective>

<execution_context>
@../../workflows/build-skeleton.md
@../../workflows/build-fill.md
@../../workflows/review.md
@../docs/PARALLELIZATION.md
</execution_context>

<process>
**前置（主会话）**：确认契约已冻结（`context/openapi.yaml` 存在且状态 shipped/designed；未冻结 → 指回 `/ql-design`，不调起工作流）。
**优先走动态工作流（默认）**：按名调用 `CreateWorkflow({ saved: { name: "ql-build", args: { testCmd, reviewDepth, singlePass } } })`——工作流执行确定性预编译（波次划分 + 任务切片）、波次并行实现、绿基线门控、预打包独立评审与单修复员批修，基本全自动；工作流返回后主会话核对 fill-report 与 review 结论并向用户汇报，处理 Open Questions。
**回退（内联执行）**：按名调用失败或用户明确要求内联时，端到端执行，保留所有工作流门控（确定性预编译、按需骨架/单阶段波次并行、单次新鲜验证、预打包独立评审）。
</process>
