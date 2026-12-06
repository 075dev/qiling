---
name: ql-update
description: "升级迁移——器灵插件更新后使用:一键完成三处升级收尾。(1) 项目工件 .qiling/planning/ 迁移(scripts/migrate.mjs,先 dry-run、自动备份到 .qiling/planning-backups/、幂等可重复);(2) AGENTS.md 管理块重渲染(scripts/agents.mjs,触发表/铁律/契约版本跟上新版,手写区永不触碰);(3) ZCode 动态工作流刷新(scripts/install-workflows.mjs --check,版本漂移用 --refresh 只重写 ~/.zcode/qiling 稳定入口,模板变更则重投放)。契约(openapi.yaml)与决策(decisions.md)永不触碰;脚本提示项只转述不代改。完成后建议 /ql-next 重新推导当前位置。"
argument-hint: "[--dry-run] [--skip-agents] [--skip-workflows]"
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - TodoWrite
  - AskUserQuestion
---

<runtime_note>
**Zcode:**
- 三处刷新在主会话内联执行,不派子代理(串行小活,产物是脚本输出)
- `AskUserQuestion` 不可用时按 Never-Ask 降级:迁移与重渲染都有自动备份且幂等,属可回退操作,直接执行并报告备份路径;但脚本提示项(如损坏工件)仍停下让用户决定
- **三处互不阻断**:某一步失败不阻止其余步骤,报告中如实标注哪一步失败
- 未初始化项目(`.qiling/planning/` 缺失)不要凭空创建 AGENTS.md 与全局工作流;仅当用户明确要求时才投放工作流(本机其他项目可能在用)
</runtime_note>

<context>
**定位:** 升级迁移是章节循环的**环境维护动作**——不推进 `current_phase`,不产生业务代码,只保证三处产物与插件版本一致。

**三处产物与对应脚本:**

| 受影响面 | 脚本 | 幂等 | 备份 |
|----------|------|------|------|
| 项目工件 `.qiling/planning/` | `scripts/migrate.mjs` | 是 | 是(`planning-backups/`) |
| `AGENTS.md` 管理块 | `scripts/agents.mjs` | 是(内容未变不落盘) | 否(手写区原样保留) |
| 动态工作流 + 稳定入口 | `scripts/install-workflows.mjs` | 是 | 否(只覆盖自己投放的) |

**标志:**
- `--dry-run` —— 只展示迁移计划,不落盘
- `--skip-agents` —— 跳过 AGENTS.md 重渲染
- `--skip-workflows` —— 跳过动态工作流刷新

**触发时机:**
- 插件升级后首次进入项目(典型:`/ql-next` 提示"无版本锚点",或用户发现 AGENTS.md 契约版本落后)
- 主动想确认项目工件 / AGENTS.md / 工作流三者是否与插件版本一致

**版本锚点:** 0.15.0 起 STATE.md frontmatter 记录 `ql_version`;更早的项目无锚点,由迁移规则按字段特征逐条判断,迁移完成后补写锚点。
</context>

<objective>
**插件升级后的全量收尾**,防范三处产物各自停留在旧版本造成的静默漂移:

1. **环境确认** —— 分别探测三处状态(工件是否初始化 / AGENTS.md 是否有管理块 / 工作流是否已投放);**不存在的一律跳过,不凭空创建**
2. **工件迁移 dry-run** —— `node <插件目录>/scripts/migrate.mjs --dry-run`,展示每条迁移规则;已最新则直接跳到第 4 步
3. **执行工件迁移** —— 确认后实跑:自动备份 → 幂等应用规则 → STATE.md 写入 `ql_version` 锚点
4. **重渲染 AGENTS.md 管理块(D21 升级必做)** —— `agents.mjs --check` 测漂移,有漂移则 `agents.mjs --root <项目根>` 重渲染;管理块里的触发表/铁律/契约版本必须跟上新版,否则宿主每轮注入旧纪律;**手写区一个字都不动**
5. **刷新动态工作流** —— `install-workflows.mjs --check` 三重漂移检测:仅版本变更用 `--refresh`(重写 `~/.zcode/qiling/root.json` 指向;**工作流文件零改动是设计使然**,且 D27 起 refresh 会顺带检测模板漂移并自动补投);模板内容变更则完整重投放;未投放则询问用户(`--skip-workflows` 可跳过)。**转述纪律:** 向用户报告"工作流文件未改动"时必须点明这是设计使然(引用稳定入口,天然免升级),真正更新的是 root.json 指向——避免被理解为"刷新未生效"
6. **提示转述** —— 脚本提示段逐条给建议(STALE 验证 → 重跑验证;章节索引滞后 → `/ql-scan --force`),不代改
7. **汇报收尾** —— 三处各自结果 + 提示项 + 备份路径 + 回退方式,建议 `/ql-next`

**产出:**
- 迁移后的 `.qiling/planning/` 工件 + STATE.md 版本锚点
- 重渲染的 `AGENTS.md` 管理块(手写区原样保留)
- 刷新后的动态工作流与 `~/.zcode/qiling` 稳定入口
- 备份 `.qiling/planning-backups/.backup-<旧版本>/`
- 升级报告(会话输出)

**下一步:** 完成即结束;建议 `/ql-next` 从磁盘重新推导当前位置。
</objective>

<execution_context>
@../../workflows/update.md
</execution_context>

<process>
端到端执行,按「工件 → AGENTS.md → 动态工作流」三步推进。
保留所有工作流门控(dry-run 预览、自动备份、用户内容不可触碰、手写区不动、提示不代改、不存在的不创建)。
</process>
