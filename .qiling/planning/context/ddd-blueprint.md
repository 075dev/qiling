---
title: "DDD 改造蓝图"
status: "frozen"
created: "2026-12-06"
updated: "2026-12-06"
baseline_score: "90"
baseline_grade: "A"
mode: "full"
blueprint_of: "qiling(器灵插件自身仓库)"
---

# DDD 改造蓝图

> **定位:** 本蓝图是 DDD 改造的**设计文档与施工总纲**——限界上下文怎么划、通用语言怎么定、聚合边界在哪、按什么路线分步改造，全部在此冻结。改造是**架构级变更**,必须经过多轮讨论收敛后才冻结;冻结后按路线图分步落地,每步落地后回 `/ql-ddd` 复检并在此记录(附录 A,append-only)。
>
> **状态机:** `draft`(讨论中,随讨论持续修订) → `frozen`(冻结,路线图可执行) → 路线图步骤全部 `done` 且复检达标 → 归档。
> **纪律:** 手写区/冻结后的章节修订须追加修订记录(附录 B),不静默改写已达成的决策。

## 一、现状与病灶(体检快照)

- 审阅报告:`.qiling/scan/ddd-report.json`(基线得分:<baseline_score>/100,等级 <baseline_grade>)
- 主要病灶(按严重度,引用 finding 的 rule/where):
  - [严重] <what> —— <where>
  - [警告] <what> —— <where>

## 二、子域分类(核心域 / 支撑域 / 通用域)

> 判据:业务差异化程度(Khononov)。**核心域只投入全套战术模式;支撑域简单模型;通用域买现成,不自己造。**

| 子域 | 分类 | 判定理由 | 投入档位 |
|------|------|----------|----------|
| 讨论驱动流程引擎(skills+workflows 编排 + build-prep/review-pack/blast-radius/change-delta/ddd-review 确定性引擎) | **核心** | 器灵区别于 GSD/Spec-Kit 的本质:讨论驱动 + 契约冻结 + 确定性脚本兜底,值得全套 DDD 投入 | full |
| 文档树生成(ql-scan/ql-doc/docsmap/chapter-render) | 支撑 | 重要但不构成差异化 | light |
| 双面板可视化(mcp/server + ui/ + build-panel) | 支撑 | 工件的只读投影 | light |
| 升级迁移与投放(migrate/install-workflows/agents 管控块) | 支撑 | 环境维护能力 | light |
| 工程基建(jsonschema-check/convert*/validate/rename/flow-verify/ui-smoke) | 通用 | 任何项目都有的基建,保持现成方案不自研 | buy(不改造) |

(T1 收敛:2026-12-06,用户确认)

## 三、目标限界上下文与上下文映射

```mermaid
flowchart LR
  subgraph Skills["交互入口 skills/ + commands/"]
    S1["12 个命令入口"]
  end
  subgraph WF["流程编排 workflows/"]
    W1["14 个 loop-host"]
  end
  subgraph Engine["上下文① 流程引擎(核心,full)"]
    E1["build-prep · review-pack<br/>blast-radius · change-delta · ddd-review"]
  end
  subgraph Docs["上下文② 文档树(light)"]
    D1["docsmap · docsmap-manifest · chapter-render"]
  end
  subgraph Panel["上下文③ 面板投影(light)"]
    P1["mcp/server · ui/ · build-panel"]
  end
  subgraph Maint["上下文④ 环境维护(light)"]
    M1["migrate · install-workflows · agents"]
  end
  subgraph Infra["上下文⑤ 工程基建(buy)"]
    I1["rename · convert* · jsonschema-check"]
  end
  subgraph Verify["观测者 verify/(独立)"]
    V1["validate · flow-verify · ui-smoke · docsmap-test"]
  end
  S1 --> W1
  W1 --> Engine & Docs & Maint
  Panel -.只读工件投影.-> Engine
  Verify -.验证器可读一切(全知观测者).-> Skills & WF & Engine
```

**落地方式(用户拍板:物理拆目录):** `scripts/` 从 20 个脚本的扁平混合体物理拆为六个子目录,**目录即上下文**:

| 新目录 | 上下文 | 脚本(20 个全数归位) |
|--------|--------|----------------------|
| `scripts/engine/` | ① 流程引擎(核心) | build-prep, review-pack, blast-radius, change-delta, ddd-review |
| `scripts/docs/` | ② 文档树 | docsmap, docsmap-manifest, chapter-render |
| `scripts/panel/` | ③ 面板投影 | build-panel |
| `scripts/maintenance/` | ④ 环境维护 | migrate, install-workflows, agents |
| `scripts/infra/` | ⑤ 工程基建 | rename, convertClaudeAgentToZcodeAgent, convertClaudeCommandToClaudeSkill, jsonschema-check |
| `scripts/verify/` | 观测者(独立) | validate, flow-verify, ui-smoke, docsmap-test |

**依赖规则(上下文映射法则):**
1. 生产依赖单向:skills → workflows → scripts/{engine,docs,maintenance} → infra
2. 验证器是**全知观测者**:`scripts/verify/` 可读一切模块,生产代码**禁止**依赖 verify/ ——反向依赖 `scripts → skills/workflows` 由此合法化收束
3. 面板是**只读投影**(CQRS 读模型视角):mcp/ui 只读 `.qiling/` 工件渲染,不反向驱动生产代码

**已知影响面(供 T5 路线图取用):** 全部 npm scripts 路径、脚本间 import、validate.mjs 的文件断言、install-workflows.mjs 的转发器定位(现按 basename 平铺转发,拆子目录后需携带子路径)、7 套 .dwf.ts 模板的脚本路径、契约 /scripts/ 端点、文档与章节中的路径引用。

(T2 收敛:2026-12-06,用户确认:物理拆目录 + 验证器独立)

| 上下文 | 包含模块 | 与其他上下文的关系(事件/防腐层/共享内核) |
|--------|----------|--------------------------------------------|
| <名> | <模块路径> | <关系> |

## 四、通用语言表

> 同一概念在整个改造范围内只允许一个名字;与现有代码命名冲突时,以本表为准逐步收敛。

| 概念 | 定名 | 废弃同义词 | 归属上下文 |
|------|------|------------|------------|
| 器灵执行剧本(workflows/*.md,loop-host) | **流程编排** | ~~工作流~~(单独出现时) | 全局 |
| 宿主可发现脚本(templates/workflows/*.dwf.ts) | **动态工作流** | ~~工作流模板~~ | 全局 |
| 契约(.qiling/planning/context/openapi.yaml) | **契约** | 规范文档 | ①流程引擎 |
| 设计蓝图(context/ddd-blueprint.md) | **改造蓝图** | 重构方案 | ①流程引擎 |
| 波次构建产物(build/plan.json) | **波次计划** | 构建计划 | ①流程引擎 |
| 单任务切片(build/briefs/*.md) | **任务切片** | brief | ①流程引擎 |
| 预打包现场(build/review-package.md) | **评审包** | 评审材料 | ①流程引擎 |
| 两跳影响面(blast-radius 产出) | **爆炸半径** | 影响面分析 | ①流程引擎 |
| 隔离增量(changes/<id>/) | **增量草案** | 增量变更 | ①流程引擎 |
| 不含版本号入口(~/.zcode/qiling) | **稳定入口** | 安装目录 | ④环境维护 |
| AGENTS.md ql:managed 块 | **管控块** | 管理块 | ④环境维护 |
| 结构体检四维度产出(ddd-report.json) | **结构体检报告** | DDD 报告 | ①流程引擎 |

(T3 收敛:2026-12-06,用户确认:两词分离 + 核心域先行;支撑域术语随用随补)

## 五、聚合清单

> 成员判据 = 独立生命周期 + 事务不变量(Vernon:聚合要小,一次事务只改一个聚合)。
> 读写收束(用户拍板):**工件文件 = 聚合,各上下文的脚本 = 唯一读写入口(仓储角色)**;禁止跨上下文直读直写他方内部工件(面板只读投影除外)。不引入物理仓储层——短命 CLI 脚本按职责天然分仓。

| 聚合根 | 成员 | 独立生命周期 | 不变式(任何时刻必须成立) | 守护脚本(仓储) |
|--------|------|----------------|----------------------------|----------------|
| 波次计划 build/plan.json | briefs/*.md 任务切片 | 否(随构建生灭) | 每个 task 恰属一个 wave;切片与任务一一对应 | scripts/engine/build-prep.mjs |
| 评审包 build/review-package.md | 验证记录 + verified_at_commit | 否(每轮评审生灭) | 新鲜度:验证 commit 必须与当前 HEAD 绑定 | scripts/engine/review-pack.mjs |
| 增量草案 changes/&lt;id&gt;/ | meta.json + delta.yaml + proposal.md | **是**(在途状态跨交付) | 路径不与其他在途草案冲突;状态机 draft→building→verified→archived | scripts/engine/change-delta.mjs |
| 改造蓝图 context/ddd-blueprint.md | 附录 A(复检)/附录 B(修订) | **是**(跨会话) | 附录 append-only;冻结后禁止静默改写正文 | /ql-ddd 讨论会(AI 按纪律维护) |
| 契约 context/openapi.yaml | Clarifications + 决策引用 | **是**(项目级) | 改行为先改契约;版本语义化递增 | /ql-add(增量) + validate 断言 |
| 结构体检报告 scan/ddd-report.json | findings + unverified | 否(每次体检覆写) | 每条 finding 必带四要素;unverified 诚实标注 | scripts/engine/ddd-review.mjs |

跨聚合协作:**最终一致**——/ql-deliver 归档增量草案后归并主契约(工件事件 change.staged),无跨聚合强事务;STATE.md 与面板是只读投影。

(T4 收敛:2026-12-06,用户确认:脚本即仓储,零代码改动)

## 六、分步路线图(施工总纲)

> 每步必须**可独立验证、可回滚**;优先"先建新结构再迁移调用方";每步标注走 `/ql-add`(纯追加)还是 `/ql-replace`(结构替换)。
> 执行节奏(用户拍板):本会话连续推进 1→5,每步独立提交 + 自检,完成后统一 `/ql-ddd` 复检对照验收。

| 步骤 | 目标 | 涉及范围 | 走法 | 验收标准 | 风险与回滚 | 状态 |
|------|------|----------|------|----------|------------|------|
| 1 | 验证器归位:建 scripts/verify/,移入 validate/flow-verify/ui-smoke/docsmap-test | 4 脚本路径 + package.json npm scripts + validate 自身文件断言 | /ql-replace | 全套自检绿;反向依赖脚本已归位 verify/ | 低(只动路径);git revert 可回滚 | done |
| 2 | 核心域引擎归位:建 scripts/engine/,移 5 引擎脚本 | install-workflows.mjs 转发器子路径适配(basename→相对子路径) + 7 套 .dwf.ts 模板路径 + 自测断言 | /ql-replace | workflows:test 绿;ListSavedWorkflows 7 套可见且指向子目录;转发器跨目录实测可用 | 中(转发器定位逻辑变化);独立提交可 revert | done |
| 3 | 其余上下文归位:建 docs/panel/maintenance/infra/,移 11 脚本 | docsmap 等 3 + build-panel + migrate 等 3 + rename/convert*/jsonschema-check 4 + 全部引用 | /ql-replace | 全套自检绿;scripts/ 根只剩 6 个子目录 | 中(引用面广,逐脚本核对) | done |
| 4 | 契约与文档同步:契约 /scripts/ 端点路径、README/ARCHITECTURE 目录树、章节路径、通用语言表落地(流程编排/动态工作流两词分离进文档) | openapi.yaml + README + docs/ + .qiling/docs/ 章节 | /ql-add + /ql-doc | docsmap:check 绿;文档无旧路径残留 | 低(纯文档) | done |
| 5 | 审阅器回馈:ddd-review.mjs 分层词表扩展识别 engine/docs/panel/maintenance/infra/verify 六层——让结构体检认识自己项目的领域分层 | scripts/engine/ddd-review.mjs + 自测断言 | /ql-add | /ql-ddd 复检 layering 不再报 no-layer-structure,综合分较 90 提升 | 低;词表可迭代 | done |

(T5 收敛:2026-12-06,用户确认五步路线 + 本会话连续推进)

## 附录 A:复检记录(append-only)

> 每次落地后重跑 `/ql-ddd` 追加一行;分数不升反降时必须写明原因与蓝图修订意向。

| 日期 | 步骤 | 综合得分 | 等级 | 与基线对比 | 结论 |
|------|------|----------|------|------------|------|
| 2026-12-06 | 基线体检 | 90 | A | — | 唯一 finding: no-layer-structure(layering 60) |
| 2026-12-06 | 步骤 1-5 全部落地 | 100 | A | +10 | layering 60→100:六上下文子目录被兜底识别,三层齐备,5 个引擎文件无反向依赖;四维度满分,0 findings |

## 附录 B:蓝图修订记录(append-only)

> 冻结后的任何修订(如上下文重新划分)在此追加,说明原因;不静默改写正文已达成的决策。

| 日期 | 修订章节 | 原因 |
|------|----------|------|
| 2026-12-06 | 冻结 | 五主题(T1-T5)全部经用户确认收敛,冻结并开始施工 |
