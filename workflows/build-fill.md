<!-- ql:loop-host
step: build-fill
points: build:fill:pre, build:fill:post
agent-roles: ql-builder-coordinator, ql-builder-worker
produces: filled code, fill-report.md, verification.md, 波次报告
consumes: plan.json, briefs/, skeleton code(双阶段时), skeleton-report.md(双阶段时)
-->

<purpose>
**填充真实逻辑 / 单阶段增量实现 + 单次新鲜验证**

直接复用阶段 0 生成的 `plan.json` 与 `briefs/`（零重复依赖推导），按波次并行实现业务与测试；完成后**取消第三次协调器冷启动**，由主会话单次跑完完整验证并写入带 `verified_at_commit` 的 `verification.md`，随后进入预打包独立评审。
</purpose>

<available_agent_types>
- **ql-builder-coordinator** —— 协调器（复用 `plan.json`，不重推依赖）
- **ql-builder-worker** —— Worker（只读单任务 `briefs/<task-id>.md`，全新上下文）
</available_agent_types>

<process>

## 步骤 1: 确认预编译计划与模式就绪

1. 检查 `.qiling/planning/build/plan.json` 是否存在；若缺失（例如用户直接运行 `/ql-build --fill-only`），立刻补跑一次：
   ```bash
   node <插件路径>/scripts/build-prep.mjs --root .
   ```
2. 判定执行模式：
   - **双阶段填充模式**（`single_pass: false` 或显式传 `--fill-only`）：确认 `.qiling/planning/build/skeleton-report.md` 存在；缺失则报错提示先跑骨架或改用 `--single-pass`。
   - **单阶段直填模式**（`single_pass: true`，含棕地默认或 `--single-pass`）：**不要求 `skeleton-report.md`**，直接在存量代码/空仓库上按契约一步实现真实逻辑与测试（棕地严禁 mock 化/重写存量能力，只做增量对齐与缺口补齐）。

## 步骤 2: 派发协调器或内联实现（复用 `plan.json`）

**先过派发决策门（读 `plan.json` 的 `dispatch_mode`）：**
- **`dispatch_mode === "inline"`（活跃任务数 ≤ `inline_threshold`，默认 3）→ 内联模式：** 主会话直接按 `plan.json` 的波次与 `briefs/*.md` 逐项实现真实逻辑 + 错误处理 + 单元测试 + 原子提交，写 `.qiling/planning/build/fill-report.md`，跳到步骤 4。
- **`dispatch_mode === "orchestrated"` → 编排模式：** 派发 `ql-builder-coordinator`（全新上下文）：

```
你的任务:协调实现阶段(波次并行,复用预编译 plan.json)

输入(严禁重新推导依赖图或通读全量 openapi.yaml):
- .qiling/planning/build/plan.json —— 复用已划分好的 waves、shared_interfaces、batch_candidates 与 detected_scripts
- .qiling/planning/build/briefs/<task-id>.md —— 每项任务的自包含切片
- .qiling/planning/build/skeleton-report.md(仅双阶段模式存在)
- .qiling/planning/STATE.md 中的 work_branch

模式:[双阶段填充(在骨架上增量替换 mock 为真实实现) | 单阶段直填(按基线直接增量实现,棕地禁止 mock 化存量)]

派发通道:你的 Agent 工具应包含 ql-builder-worker 子代理类型;若不可用,立即返回 DISPATCH_CHANNEL_UNAVAILABLE 并停止——禁止降级外部 CLI/子进程

工作方式:
1. 直接按 plan.json.waves 推进(同波次同分组 LIGHT 小任务可按 batch_candidates 合批派发)
2. 对每个波次:
   a. 为每个任务/批次创建 git worktree 与分支(基于 work_branch)
   b. 并行派发 ql-builder-worker(任务卡只传对应 briefs/<task-id>.md 路径 + Files 边界 + 上一波次备注;同波次共享前缀置顶命中 prompt cache)
   c. 合并前用 git 实测 Files 边界与 commit 格式,合并后清理 worktree 并追加 progress.md 台账
   d. 跑波次绿基线门(plan.json.detected_scripts 存在即跑;红灯续接原 worker 修复至绿再派下一波)
3. 写 .qiling/planning/build/fill-report.md(附清理回执三查输出)

worker 必须满足:
- 不通读整份 openapi.yaml,以 briefs/<task-id>.md 为唯一需求源
- 添加错误处理(对照契约错误模型与决策)与单元测试(测真实行为,不只测 mock)
- 双阶段模式下在骨架基础上增量替换,不留 mock 残留

**DDD 实现约束(决策 D22/D24,按 `config.json` 的 `ddd.mode` 档位生效;`avoid` 或未开启时跳过本节)**

当本次功能判定为按 DDD 实现时,把对应约束写进每张 worker 任务卡(与 Files 边界同级):

**`mode: full`(核心域,六条):**
1. **分层单向依赖** —— `domain` 层不得 import `application`/`infrastructure`;领域逻辑不得直接触碰数据库、HTTP、框架 API(通过仓储接口反转依赖)
2. **按聚合组织** —— 新实体归入契约里已定的聚合,字段与行为放在聚合根内;禁止把领域规则外泄到 service/controller(贫血模型)
3. **一次事务只改一个聚合**(Vernon) —— 跨聚合协作只经 ID 引用 + 领域事件最终一致,不得在同一事务里修改两个聚合
4. **默认值对象,按需实体** —— 只是属性组合的概念(金额/地址/日期范围)建模为不可变值对象;只有需要跨时间跟踪身份的才升级为实体
5. **收束入口唯一** —— 修改聚合内对象必须经聚合根,不得绕过根直改子实体
6. **沿用既有通用语言** —— 复用契约里已定的术语与命名,**不得为同一概念新造同义词**

**`mode: light`(支撑域,三条):**
1. 分层单向依赖(同上)
2. **收束入口唯一** —— 该领域写操作收敛到单一入口,简单模型即可,不强制聚合根/领域事件
3. 沿用既有通用语言(同上)

违反上述任一条的 worker 产出在波次绿基线门之外,还需在 fill-report 中显式标注,交 `/ql-review` 的 DDD 一致性检查复核。
```

## 步骤 3: 验证填充报告

主会话读 `.qiling/planning/build/fill-report.md`：
- [ ] 所有活跃契约任务已完成且无遗留 mock？
- [ ] worktree / 临时分支清理回执三查输出全部为空？
- [ ] 若有 `batch_candidates` 合批任务，每条子任务均已覆盖？

## 步骤 4: 单次新鲜验证（取消第三次协调器冷启动，单 SHA 只跑一次）

**原则（D14）：** 验证本身是串行过程，此前“派第 3 次协调器跑一遍 + 主会话再重跑一遍”既浪费冷启动又双倍耗时。**主会话现在亲自执行唯一一次完整验证，并把带 `HEAD` 锚点的新鲜证据写入 `verification.md`，下游 `ql-reviewer` 直接消费、不再重跑：**

1. 记录当前提交锚点：`HEAD_SHA=$(git rev-parse HEAD)`
2. 逐项执行 `plan.json` 中 `detected_scripts` 探测到的全部命令（`test` / `typecheck` / `lint` / `build` / `validate`，存在即必须跑——宪法 C5），如实记录每条命令的退出码与输出摘要（`PASS` / `FAIL` / `PRE-EXISTING`）
3. 对照 `plan.json.coverage_matrix` 核对每个活跃端点/事件均有对应实现与提交
4. 写出 `.qiling/planning/build/verification.md`（frontmatter **必须**包含 `status: passed | gaps_found` 与 `verified_at_commit: <HEAD_SHA>`）

- 任一新增失败 → `status: gaps_found`，先修复再重跑受影响命令并刷新 `verified_at_commit`；**验证未通过前不做任何"完成"声明**。

## 步骤 5: 独立评审（预打包提速）

验证通过后，执行 `@review.md`：
- 先跑 `scripts/review-pack.mjs` 生成过滤噪音 diff + 静态预检 + 验证新鲜度快照的 `review-package.md`
- 主会话直接派发 `ql-reviewer`（全新上下文，不经协调器），单次读取评审包出三结论
- `criticals_found` → 单 Fixer 批修 → 增量复审包复审（最多 2 轮），不收敛即交用户决定

**串行铁律：** 所有验证命令完全退出后才运行 `review-pack.mjs` 与派发 `ql-reviewer`，评审期间不并行跑重型测试。

## 步骤 6: 更新 STATE

```yaml
---
status: verified | verification_failed | reviewed
verified_at: [timestamp]
review_verdict: approved   # 评审通过后
review_rounds: N
waves_executed: K
last_activity: build + single-pass verification + packed review complete
---
```

## 步骤 7: 提示下一步

呈现任务覆盖率、测试/验证统计、评审裁定（verdict + 生效档位 + 轮次 + 遗留 non-critical 数）、下一步：`/ql-deliver`。

</process>
