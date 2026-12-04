<!-- ql:loop-host
step: review
points: build:review:pre, build:review:post
agent-roles: ql-reviewer
produces: review-package.md, review.md, (修复时)修复提交 + 增量 review-package-rN.md + 更新的 verification.md
consumes: review-package.md, openapi.yaml(按需), decisions.md(按需), verification.md
-->

<purpose>
**独立评审（预打包极速版） —— 交付前的最后一道质量门。**

验证（`verification.md`）证明“命令全绿”；独立评审回答“实现是否正确、是否配得上合并”。通过 `scripts/review-pack.mjs` 提前打包过滤噪音 diff、静态 S3/S7 预检与 `FRESH` 验证快照，让全新上下文的 `ql-reviewer` **1 次 Read 拿齐视图**，把评审耗时从十几分钟压到分钟级。
</purpose>

<available_agent_types>
- **ql-reviewer** —— 独立评审者，全新上下文，只评审不修复
</available_agent_types>

<runtime_note>
**Zcode:** `Agent(subagent_type="ql-reviewer", ...)` 由主会话直接派发——**不经过协调器**，防止协调上下文被评审细节污染。
</runtime_note>

<process>

## 步骤 0: 前置检查

```bash
STATUS=$(grep "^status:" .qiling/planning/build/verification.md | awk '{print $2}')
test "$STATUS" = "passed" || {
  echo "错误: 验证未通过 (status=$STATUS),评审无意义。请先修复。"
  exit 1
}
```

**串行铁律：** 验证与评审严格串行。所有验证命令退出后才打包与派发评审；评审期间不并行跑重型测试或长驻进程。

## 步骤 1: 确定性预打包与静态预检（替代评审者现场摸索）

```bash
# 自动读 STATE.md base_sha..HEAD,过滤锁文件/构建产物/规划中间报告,
# 打包 git diff -U8,前置跑完 S3/S7/密钥/类型逃逸静态预检,校验 verification.md 新鲜度,
# 并按变更体量与安全路径自动定档(显式 --depth 覆盖非安全路径)
node <插件路径>/scripts/review-pack.mjs --root . [--depth quick|standard|deep] --round 1
```

产出：`.qiling/planning/build/review-package.md`。
如果脚本报告 `verification_freshness: STALE`，说明 `verification.md` 落后于当前 `HEAD`——先补跑受影响验证刷新 `verified_at_commit` 再打包，绝不带着过期验证进评审。

## 步骤 2: 派发 `ql-reviewer`（全新上下文，单次读包）

提供**自包含**任务描述（不含会话历史、不含实现者过程叙事）：

```
你的任务:独立评审完整变更(第 1 轮)

唯一主视图(请先 1 次 Read 完整读完):
- .qiling/planning/build/review-package.md
  (已内含:过滤噪音后的提交历史、--stat、git diff -U8、已扫完的 S3/S7/密钥/类型逃逸静态预检、
   带 HEAD 锚点的 verification.md 快照、生效档位 quick|standard|deep)

按需查阅(仅当包内 diff 无法单独裁定契约语义时查阅,禁止通读全仓):
- 契约与流程:.qiling/planning/context/openapi.yaml + .qiling/planning/context/event-flow.md
- 决策轨迹:.qiling/planning/context/decisions.md(仅在发现实现与契约看似不符时查 D-N 意图)
- 构建切片:.qiling/planning/build/plan.json(若存在)

产出:.qiling/planning/build/review.md(用 templates/review.md 格式)

铁律(D14):
1. 不要重跑 git diff / git log —— review-package.md 就是你的 diff 视图
2. 禁止全仓爬虫 —— 仅当某段 hunk 在函数中间被截断、或你能在报告中点名具体跨文件风险时,做一次定向 Read/Grep
3. 新鲜绿灯禁重跑 —— 当包头 verification_freshness=FRESH 且 status=passed 时,严禁重跑整套测试/构建;仅在读 diff 发现具体怀疑时跑单点检查
4. 置信度分级与批准偏置 —— 每条发现标明 severity(critical|non-critical) + confidence(HIGH|MEDIUM|LOW);仅 **HIGH 置信度的 critical** 阻断交付,低置信度疑虑记入「待人工确认(Open Questions)」不阻断
5. 三个独立结论:契约合规 / 正确性(结合包内静态预检补齐行为级 S1-S8)/ 代码库一致性;每个发现附 file:line 或命令证据
6. 你不修改任何业务代码

**DDD 一致性(决策 D22/D24,按 `config.json` 的 `ddd.mode` 档位启用;`avoid` 或未开启时完全跳过本节)**

`mode: full`(核心域)——「代码库一致性」结论下检查六项:

| 检查项 | 判定标准 | 对应审阅规则 |
|--------|----------|--------------|
| **分层方向** | domain 不得反向依赖 application/infrastructure;无新增循环依赖 | `inverted-dependency` / `circular-dependency` |
| **聚合完整性** | 每个聚合有明确聚合根;跨聚合只通过根引用;聚合内不变式由根守住 | `missing-aggregate-root` / `anemic-domain` |
| **事务边界** | 一次事务只修改一个聚合;跨聚合协作经 ID 引用 + 领域事件(Vernon) | 新增行为级检查 |
| **贫血检测** | 承载不变量的实体有领域行为,业务逻辑未外泄到 service/controller | `anemic-domain` |
| **上下文边界** | 新代码归入既有上下文而非新建技术层目录(`services/`、`utils/`、`helpers/`) | `tech-layer-module` / `pseudo-shared-kernel` |
| **通用语言** | 同一概念在本次变更中只用一种命名,不引入同义词漂移 | `synonym-drift` / `naming-style-mixed` |

`mode: light`(支撑域)——只查三项:**分层方向**、**收束入口唯一**(写操作收敛单一入口)、**通用语言**。

发现按既有 severity/confidence 规则记入:违反分层方向、聚合边界、事务边界记 critical(结构病灶后期修复成本高);术语漂移与贫血记 non-critical。
**低置信度不阻断**——若无法从 diff 判断是否真的破坏边界,记入 Open Questions,不阻断交付。
```

## 步骤 3: 读 `review.md` 处理裁定

```bash
VERDICT=$(grep "^verdict:" .qiling/planning/build/review.md | awk '{print $2}')
```

- **若 `approved`：** 更新 STATE（见步骤 5），提示下一步 `/ql-deliver`。
- **若 `criticals_found`：** 进入修复循环（步骤 4）。

## 步骤 4: 单 Fixer 批修 + 增量复审循环（最多 2 轮复审）

先记录修复起点锚点：`FIX_BASE=$(git rev-parse HEAD)`。

1. **单 Fixer 批量修复（借鉴 SuperPowers 血泪教训：禁止按 finding 逐条派发多个 fixer）：**
   - 小修（< 3 文件）主会话直接一次修完全部 critical；
   - 大修派发**单个**修复 worker（优先 `SendMessage` 续接原实现 worker；不可续时新派一个），把**完整 critical 清单 + 修复指引**一次交给它批量修复并原子提交——避免多个 fixer 各自冷启动、各自重跑测试把总成本翻倍。
   - 若连续两轮修复同一条 critical 仍未收敛，才换全新 worker 冷启动重做该任务。
2. **只重跑受影响的验证：** 不盲目重跑无关套件；更新 `verification.md` 的结果行并将 `verified_at_commit` 刷新为修复后的 `HEAD`。
3. **生成增量复审包（仅 `FIX_BASE..HEAD`）：**
   ```bash
   node <插件路径>/scripts/review-pack.mjs --root . --base "$FIX_BASE" --round <N+1>
   ```
   产出 `.qiling/planning/build/review-package-r<N+1>.md`（自动带 `RE-REVIEW MODE` 边界与上轮待复审 critical 清单）。
4. **再派发 `ql-reviewer`（第 N+1 轮）：** 只读增量包 `review-package-r<N+1>.md`，逐条裁定上轮 critical 是否 `ADDRESSED` 并检查修复 diff 是否引入新破坏；区间外的额外观察只记入非阻断「范围外观察」，**禁止重新审查未改动的旧代码**。递增 `review.md` 的 `round:` 字段。

**处置账本纪律（append-only）：** 所有发现的处置记入 `review.md` 的“处置账本”（`FIXED / WAIVED / DEFERRED / REFUTED` + evidence + decided_by + round）；行引用写 `L42@abc1234`，后续轮次只追加或写“取代 F2”，不删改旧行。

**不收敛判定：** 连续两轮复审在同一区域出现同类 critical，或修复引入新的 critical → **停止循环**，呈现遗留 critical 清单、已尝试修复与失败原因，用 `AskUserQuestion` 交用户决策（人工介入修复 / 显式豁免 `WAIVED` / 回滚本阶段）。**评审者与实现者都无权自批 WAIVED。**

## 步骤 5: 更新 STATE

```yaml
---
status: reviewed
review_verdict: approved | waived
review_rounds: N
reviewed_range: <base>..<head>
last_activity: independent review passed
---
```

## 步骤 6: 提示下一步

呈现评审裁定、生效档位、轮次、已清零 critical 数、遗留 non-critical / Open Questions 清单，提示下一步 `/ql-deliver`。

</process>
