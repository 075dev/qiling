<!-- ql:loop-host
step: update
points: update:pre, update:post
agent-roles: orchestrator
produces: 迁移后的 .qiling/planning/ 工件 + STATE.md 版本锚点(ql_version)+ 重渲染的 AGENTS.md 管理块 + 刷新后的 ZCode 动态工作流(~/.zcode/qiling 稳定入口)+ 升级报告(会话输出)
consumes: .qiling/planning/ 全部工件, 插件自身版本, scripts/migrate.mjs, scripts/agents.mjs, scripts/install-workflows.mjs
-->

<purpose>
**ql-update —— 插件升级后的全量收尾动作。**

回答一个问题:**"插件升级了,我这个项目/这台机器上哪些东西需要跟着更新?"**

**升级不是只迁移 `.qiling/planning/` 工件。** 器灵升级会同时影响三处产物,漏掉任何一处都会产生静默漂移:

| 受影响面 | 载体 | 不同步的后果 |
|----------|------|--------------|
| **项目工件** | `.qiling/planning/`(config/STATE/工件结构) | 旧格式字段被新脚本误读或忽略 |
| **AGENTS.md 管理块** | 项目根 `AGENTS.md` 的 `ql:managed` 块 | 宿主每轮注入的触发表/铁律/契约版本停在旧版,会话按过时纪律行事 |
| **ZCode 动态工作流** | `~/.zcode/workflows/` + `~/.zcode/qiling/` 稳定入口 | 工作流仍调用旧版脚本签名,升级后静默失效或行为不一致 |

**核心原则:确定性动作交给脚本,判断与转述交给会话。** 三处刷新都是幂等脚本调用;契约/决策内容永不触碰;脚本覆盖不了的部分(历史报告结构差异、章节文档)只提示不代改。
</purpose>

<process>

## 步骤 1: 环境确认(先看清楚再动手)

```bash
# 项目是否已用器灵初始化
test -d .qiling/planning && echo "已初始化" || echo "未初始化"

# 项目版本锚点(0.15.0 起存在;缺失 = 旧版项目)
grep "^ql_version:" .qiling/planning/STATE.md 2>/dev/null || echo "无锚点(旧版项目)"

# AGENTS.md 是否存在管理块
grep -c "ql:managed" AGENTS.md 2>/dev/null || echo "无 AGENTS.md 或无管理块"

# 动态工作流是否已投放(全局)
test -f ~/.zcode/qiling/root.json && echo "已投放" || echo "未投放"
```

三处产物的状态分别记录,后续按需执行对应步骤——**不存在的一律跳过,不要凭空创建**(未初始化项目不该被塞进 AGENTS.md 与全局工作流)。

- **`.qiling/planning/` 未初始化** → 工件迁移无可做;但仍要问是否需要投放全局工作流(本机其他项目可能在用),以及是否需要为当前项目生成 AGENTS.md。用户都不需要则结束
- **已初始化** → 进步骤 2

## 步骤 2: 工件迁移 —— dry-run 预览

```bash
node <插件目录>/scripts/migrate.mjs --dry-run
```

向用户展示:目标版本、项目当前版本、每条迁移规则([since] id + 计划一句话)、提示项。

- 输出"项目已是最新" → 跳到步骤 4(仍要刷新 AGENTS.md 与工作流)
- 有规则待执行 → 进步骤 3

## 步骤 3: 执行工件迁移

用户确认后实跑(去 `--dry-run`);`AskUserQuestion` 不可用时按 Never-Ask 降级:**迁移有自动备份且幂等,属可回退操作,直接执行并在结果中给出备份路径**。

```bash
node <插件目录>/scripts/migrate.mjs
```

引擎保证:
- 修改前自动备份 `.qiling/planning/` → `.qiling/planning-backups/.backup-<旧版本>/`
- 幂等:重复执行报"无需迁移"
- 执行后 STATE.md 写入 `ql_version: '<新版本>'` 锚点,后续升级走精确比较

## 步骤 4: 重渲染 AGENTS.md 管理块(升级必做)

**为什么必做:** 管理块里的触发表、宪法铁律速览、契约版本与端点数是**插件升级时最容易变的东西**。不重渲染,宿主下一轮会话注入的还是旧版纪律——用户看到的是"升级了但行为没变"。

```bash
# 先检测漂移(只读,退出码 1 = 有漂移)
node <插件目录>/scripts/agents.mjs --check --root <项目根>

# 有漂移(或想强制对齐)时重渲染
node <插件目录>/scripts/agents.mjs --root <项目根>
```

- **AGENTS.md 不存在** → 脚本会首次生成(含手写区引导头);但**项目概述需 `/ql-init` 由 AI 勘察后补写**,本工作流不代写手写区
- **存在但无管理块**(用户旧格式)→ 脚本按"无管理块"末尾追加,不删用户旧内容;报告中提示可自行清理
- **手写区一个字都不动** —— 这是硬纪律,不是建议

## 步骤 5: 刷新 ZCode 动态工作流(已投放时才需要)

```bash
# 漂移检测:同时校验模板内容、插件版本、稳定入口健康度
node <插件目录>/scripts/install-workflows.mjs --check
```

按漂移类型分别处置:

| 漂移类型 | 命令 | 说明 |
|----------|------|------|
| 仅**插件版本**变更 | `node <插件目录>/scripts/install-workflows.mjs --refresh` | 重写 `~/.zcode/qiling/root.json` 指向;**工作流文件零改动是设计使然**——文件引用的是不含版本号的稳定入口,升级本就不该动它们(D27:refresh 会顺带检测模板漂移并自动补投,可放心一步到位) |
| **模板内容**变更(新增/修改工作流) | `node <插件目录>/scripts/install-workflows.mjs` | 完整重投放,幂等,只覆盖内容有变的 |
| 稳定入口缺失/损坏 | `node <插件目录>/scripts/install-workflows.mjs` | 重建 `~/.zcode/qiling/` 与转发器 |
| **未投放**(无 `~/.zcode/qiling/root.json`) | 询问用户 | 投放后工作流才出现在 ZCode 工作流列表;用户拒绝则跳过并在报告说明 |

**向用户转述时的语义澄清(D27):** refresh 报告"工作流文件未改动"**不是**"什么都没做"——真正更新的是 root.json 的插件根指向,工作流因引用稳定入口而天然免升级。转述时要点明这一层,避免用户误以为刷新未生效。另注:root.json 指向**本次运行命令所用**的插件副本;若机器上同时存在 marketplace 安装与开发仓库,请用实际在用的那份跑命令。

`--skip-workflows` 可整体跳过本步。

## 步骤 6: 处理脚本提示(需要人的部分)

读迁移输出的**提示段**,逐条向用户转述并给建议,不代改:

| 提示 | 建议动作 |
|------|----------|
| 旧格式 verification.md(STALE) | 交付前重跑 `/ql-build` 验证阶段;不手改历史报告 |
| 章节索引版本字段滞后 | `/ql-scan --force` 重新生成文档树;产物由渲染器维护 |
| `.qiling/planning-backups/` 未忽略 | git 项目建议加入 `.gitignore` |

## 步骤 7: 汇报与收尾

```text
🔄 升级完成(器灵 <旧版本或无锚点> → <新版本>):
- 工件迁移:N 项 [逐条列规则 id 与一句话] / 提示 M 项 [含建议动作]
- AGENTS.md 管理块:<已重渲染(管理块 N 行,契约 vX.Y.Z / K 端点) | 无漂移未改动 | 不存在,已首次生成(项目概述待 /ql-init 补写)>
- 动态工作流:<已刷新(版本漂移 → --refresh) | 已重投放(模板变更 N 套) | 无漂移 | 未投放,已跳过>
- 备份:<路径>(回退:直接覆盖回 .qiling/planning/)

✅ 下一步:/ql-next(从磁盘重新推导当前位置;旧验证结论已按提示处理)
```

**边界纪律:**
- `context/openapi.yaml`、`event-flow.md`、`decisions.md` 是用户内容,本工作流永不触碰
- 章节文档(`.qiling/docs/`)是渲染产物,只建议重扫,不手改
- AGENTS.md **手写区**(管理块之外)永不修改、不重排、不"优化"
- 迁移发现未知工件状态(如 config.json 损坏)→ 展示事实,停下让用户决定;不静默跳过
- 三处刷新互不依赖:某一步失败不阻断其余步骤,报告中如实标注哪一步失败

</process>
