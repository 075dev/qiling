<!-- ql:loop-host
step: build-skeleton
points: build:skeleton:pre, build:skeleton:post
agent-roles: ql-builder-coordinator, ql-builder-worker
produces: plan.json, briefs/, skeleton code(双阶段时), skeleton-report.md, 波次报告
consumes: openapi.yaml, event-flow.md, decisions.md(若存在), manifest.json(若存在)
-->

<purpose>
**构建前置预编译 + Walking Skeleton 骨架构建 —— 确定性前置、按需单阶段、波次并行**

先运行 `scripts/build-prep.mjs` 一次产出 `plan.json` 与单任务切片 `briefs/`；棕地或 `--single-pass` 直接跳过骨架进入 `build-fill.md`；绿地双阶段则消费 `plan.json` 按波次并行派发 worker 产出骨架。
</purpose>

<available_agent_types>
- **ql-builder-coordinator** —— 协调器，消费 `plan.json`，只做派发、合并与波次门控
- **ql-builder-worker** —— Worker，只读单任务 `briefs/<task-id>.md`，Git Worktree 隔离
</available_agent_types>

<runtime_compatibility>
**子智能体派发（宿主上下文可用性矩阵）：**

| 派发者上下文 | 可派发 | 说明 |
|--------------|--------|------|
| 主会话 | ql-builder-coordinator、ql-reviewer | 编排模式入口；独立评审直接从主会话派 |
| 协调器（子代理） | ql-builder-worker | **当且仅当宿主把该类型暴露给子代理上下文** |
| worker / reviewer | （无） | 叶子角色，不再派发 |

- **Zcode:** 主会话用 `Agent(subagent_type="ql-builder-coordinator", ...)` 派发协调器；协调器内用 `Agent(subagent_type="ql-builder-worker", ...)` 并行派发 worker
- **派发通道门控:** 协调器启动时先探测 worker 类型是否真实可用；不可用立即返回 `DISPATCH_CHANNEL_UNAVAILABLE` 并停止（见 `agents/ql-builder-coordinator.md` 步骤 0）。主会话收到该信号 → 改内联模式或换宿主，**绝不默许协调器降级到外部 CLI/子进程**（`--yolo` 类无人值守通道尤其禁止）
- **并行派发:** 同波次的所有 Agent 调用必须**在单次消息中并行发起**，不要串行 await
</runtime_compatibility>

<process>

## 步骤 0: 工作区门控 + 确定性预编译（替代 LLM 反复探索）

**绝不直接在 main/master 上构建。** 开工前一条命令段完成分支切换、`base_sha` 落盘与预编译：

```bash
CURRENT=$(git branch --show-current)

# 已在特性分支 → 直接用
# 在 main/master 上 → 创建特性分支(命名 ql/phase-N-<slug>),不询问
# HEAD 游离或检测到 linked worktree → 用当前工作区,不再嵌套创建
git rev-parse --git-dir
git rev-parse --git-common-dir
# 两者不同 = 已在 linked worktree 中,沿用当前工作区

# 记录 base SHA(独立评审的 diff 锚点)
git rev-parse HEAD

# 确定性预编译:一次生成 plan.json(依赖图/共享接口/Kahn 波次/覆盖矩阵/验证命令/基线判定)
# 与 briefs/<task-id>.md(单任务自包含切片,自动注入相关 D-N 决策与 manifest.json 存量锚点);
# 同时执行 Safe Resume Gate(防崩溃后重复派发)与孤儿 worktree 自动清扫(--reap-orphans,D16)
node <插件路径>/scripts/build-prep.mjs --root . --reap-orphans [--single-pass]
```

将 `work_branch` 与 `base_sha` 写入 `.qiling/planning/STATE.md`：

```yaml
---
work_branch: <branch>
base_sha: <sha>
---
```

**轻量环境自检（由 `build-prep.mjs` 顺带完成，不再手工试建试删临时 worktree）：**
- [ ] `build-prep.mjs` 退出码为 0（已校验 `openapi.yaml` 可解析、`.qiling/planning/build/` 可写、覆盖矩阵无遗漏、孤儿 worktree 已清扫）
- [ ] **Safe Resume Gate 检查（D16）** —— 核对 `plan.json.resume_anomalies`：若非空（检测到已有 git 提交但缺少单端点报告/台账 PASS），**先核实是否已完成并补齐台账，禁止直接重复派发**
- [ ] **限流/配额失败保护（D16）** —— 若波次执行中报错包含 `429 / rate limit / usage_limit_reached / RESOURCE_EXHAUSTED`（可用 `build-prep.mjs --classify-error "<错误>"` 判定为 `quota_exceeded`），**禁止消耗重试次数**，落盘当前进度等待重置后断点续跑
- [ ] 当前分支非 main/master（或已建特性分支）
- [ ] **上下文压力自检** —— 本会话上下文已很重时，先把状态落盘并提示用户开新会话续跑 `/ql-build`

**Worktree 隔离原则：** worker 的 worktree 基于当前特性分支（而非固定 main）；若已在 linked worktree 中工作，禁止嵌套 `git worktree add`。若创建 worktree 报 git 环境失败，再按 `fallback_to_sequential` 降级，避免开工前空跑试建试删。

## 步骤 0.5: 单阶段直通判定 + 派发决策门

直接读取 `.qiling/planning/build/plan.json` 的三个布尔/枚举字段：

1. **单阶段直通判定（`single_pass: true` 且未指定 `--skeleton-only`）：**
   - 触发条件：用户传入 `--single-pass`，或 `config.build.skeleton_first=false`，或 `baseline === "brownfield"` 且 `config.build.brownfield_single_pass !== false`（默认）。
   - **行为：** 直接跳过本文件步骤 1-4，**立即进入 `@build-fill.md` 单阶段增量实现**（省去一整轮探索、worktree 建删、合并与连通测试往返）。

2. **派发决策门（读 `plan.json` 的 `dispatch_mode` 与 `inline_threshold`，默认 `3`）：**
   - **`dispatch_mode === "inline"`（活跃任务数 ≤ `inline_threshold`）→ 内联模式：** 主会话**不派协调器**，直接按 `plan.json` 的波次与 `briefs/*.md` 逐项实现骨架、验证连通、写 `.qiling/planning/build/skeleton-report.md`，进入填充阶段。
   - **`dispatch_mode === "orchestrated"` → 编排模式：** 按步骤 1 派发协调器（波次并行）。

两个模式产出的 `skeleton-report.md` 格式完全一致——下游不感知模式差异。

## 步骤 1: 派发协调器（消费 `plan.json`，零重复探索）

派发 `ql-builder-coordinator` 子智能体（全新上下文），提供极简自包含指令：

```
你的任务:协调骨架阶段(波次并行)

预编译输入(已由 scripts/build-prep.mjs 确定性生成,严禁重推依赖或通读全量 openapi.yaml):
- .qiling/planning/build/plan.json —— 已含覆盖矩阵、共享接口、Kahn 波次、同形批处理建议、验证命令与实现基线
- .qiling/planning/build/briefs/<task-id>.md —— 每项任务的自包含切片
- .qiling/planning/STATE.md 中的 work_branch —— worker worktree 基于该分支

阶段:skeleton(仅绿地 mock 骨架:每个端点返回最小 mock、事件能传递,不写业务逻辑)

派发通道:你的 Agent 工具应包含 ql-builder-worker 子代理类型;若不可用,立即返回 DISPATCH_CHANNEL_UNAVAILABLE 并停止——禁止降级到外部 CLI/子进程派发,由主会话改内联模式或换宿主

工作方式:
1. 直接读 plan.json 获取 waves、shared_interfaces、batch_candidates 与 detected_scripts
2. 若 config.build.batch_same_shape=true 且 batch_candidates 非空,可将同波次同分组的 LIGHT 小任务合并为单张 batch 任务卡派发给一个 worker,减少冷启动
3. 对每个波次:
   a. 为每个任务/批次创建 git worktree 与分支(基于 work_branch)
   b. 并行派发 ql-builder-worker(任务卡指向对应 briefs/<task-id>.md + Files 边界 + 上一波次备注;同波次共享前缀置顶命中 prompt cache)
   c. 合并前用 git 实测 Files 边界,合并后清理 worktree 并追加 progress.md 台账
   d. 跑波次连通性检查 + 绿基线门(plan.json 的 detected_scripts 存在即跑;红灯续接原 worker 修复至绿再派下一波)
4. 写 .qiling/planning/build/skeleton-report.md(附清理回执三查输出)

返回:整体状态、波次统计、关键指标、任何阻塞。
```

## 步骤 2: 验证骨架报告

主会话读 `.qiling/planning/build/skeleton-report.md`：

- [ ] 所有活跃 OpenAPI 端点都已实现（返回 mock）且事件已连接？
- [ ] 所有波次验证与绿基线门通过？
- [ ] 没有写业务逻辑（检查提交 diff）？
- [ ] 工作目录已清理？（核对报告附带的 `git worktree list` / `ls .git/ql/worktrees/` / `git branch --list "ql/wave-*"` 三查输出）

## 步骤 3: 更新 STATE

```yaml
---
status: skeleton_complete
skeleton_endpoints: N
skeleton_events: M
waves_executed: K
last_activity: skeleton built (parallel)
---
```

## 步骤 4: 提示下一步

呈现端点数/事件数、波次统计、跑通证据，自动进入 `@build-fill.md`（若指定 `--skeleton-only` 则在此停下并提示下一步 `/ql-build --fill-only`）。

</process>
