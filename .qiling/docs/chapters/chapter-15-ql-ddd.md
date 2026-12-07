---
chapter_id: "chapter-15"
title: "ql-ddd · DDD 结构审阅"
feature: "ql-ddd"
part: "第四篇 · 支撑技能"
generated_at: "2026-12-07T00:00:00Z"
generated_by: "器灵工作流 v0.37.0 / ql-add add-015 章节同步"
ql_version: "0.37.0"
last_mapped_commit: "be6c5c2"
status: "current"
---

# 第 15 章 · ql-ddd(DDD 结构审阅)

> 本章是技能 `ql-ddd` 的功能章,正文永远反映**最新状态**;历史变更见附录 B。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 在 `ql-scan` 产出的模块清单之上,用四维度确定性体检给项目结构打分——限界上下文边界、分层与依赖方向、战术建模要素、通用语言一致性——把架构病灶量化成带证据位置的问题清单,再由 AI 翻译成可执行的重构方案(**只诊断,不改代码**)。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** DDD 结构审阅查什么、为什么能零 LLM 探索开销地查出来;`ddd-report.json` / 审阅章 / 重构方案三份产出怎么用;"诊断与落地分家"的纪律为什么重要。
- **前置章节:** 第 08 章(ql-scan,提供 `manifest.json` 数据源)、第 02 章(核心概念:工件与证据链)。
- **读法:** 只想体检 → §二 快速上手;想知道四维度规则细节 → §三/§四;要动手改结构 → 读重构方案后走 `/ql-add` 或 `/ql-replace`。
<!-- /manual:syllabus -->

## 一、这个功能是什么

项目按领域驱动设计组织时,最容易出问题的四类结构病灶:

| 病灶 | 典型症状 |
|------|----------|
| **限界上下文被技术层切碎** | 顶层目录是 `services/`、`controllers/`、`models/`,业务边界无从体现 |
| **分层依赖倒置** | domain 层反向 import infrastructure;模块间循环依赖 |
| **贫血领域模型** | 聚合根只有 getter/setter,业务规则全堆在服务层 |
| **通用语言漂移** | 同一个概念在代码里有三四种叫法(`user` / `account` / `member`) |

`/ql-ddd` 把这四类问题做成**可量化、可复现**的体检。它不重新解析项目——`ql-scan` 已经把模块职责(`responsibility`)、依赖边(`depends_on`)、功能域与 `file:line` 实盘证据写进 `.qiling/scan/manifest.json`,审阅直接消费这份清单,成本比重新通读低一个数量级。

**四维度与检查项:**

| 维度 | 确定性检查项 |
|------|--------------|
| `boundaries` 限界上下文边界 | 技术层命名分包、上帝模块(出度+入度双高)、伪共享内核(通用命名被多模块依赖)、模块职责文本重叠(Jaccard ≥ 0.5) |
| `layering` 分层与依赖方向 | 识别 domain/application/infrastructure 分层、反向依赖(内层依赖外层)、循环依赖(图 DFS 找环)、**跨模块绕过 `public/` 直连私有实现**(`cross-module-private-import`,D28) |
| `tactical` 战术建模要素 | 词法识别聚合根 / 值对象 / 领域服务 / 仓储 / 领域事件,检出贫血领域模型与关键要素缺失 |
| `ubiquitous` 通用语言一致性 | 内置同义词组术语漂移、命名风格混用(snake / kebab / camel / Pascal) |

**评分规则:** 每维度从 100 分起扣(critical −20~25、warning −8~12、info −3~4),综合分 = 各维度均分;等级 ≥85 = A、≥70 = B、≥55 = C、否则 D。

### 1.1 依赖铁律的确定性护栏(D28)

`layering` 维度内含一条专治「跨模块绕过契约」的规则,是「跨模块只允许 import 对方 `public/`」这条铁律的可执行化:

| 情形 | 严重度 | 理由 |
|------|--------|------|
| 跨模块 import 命中对方 `domain` / `infrastructure` / `internal-*`,且对方**确有** `public/` 目录 | critical | 有契约却绕过,内部实现被外部焊死 |
| 同上,但对方**尚无** `public/` 目录 | info | 缺契约目录,提示建立,不判违规 |
| 同模块内部访问私有目录 / 纯 `import type` / 走对方 `public/` | 不报 | 合法 |
| 路径别名(`@/`、`~/`)、动态 `import()` | 计入 `unverified` | 静态不可解析,不冒充已检查 |

证据带 `file:line`,复检时可直接对比违规条数是否下降。支持 ES import / export-from / require / Python / Go / Java·Kotlin 等 import 形态。

**与相邻命令的分界(不要串门):**

| 命令 | 职责 |
|------|------|
| `/ql-scan` | 从代码反推**项目全景**(模块 / 功能 / API 文档树)——是 `/ql-ddd` 的数据源 |
| `/ql-ddd` | 在清单之上做**结构质量体检**,只给诊断与方案 |
| `/ql-add` / `/ql-replace` | 落地结构改造(纯追加 / 结构替换) |
| `/ql-design` | 讨论定契约;若审阅暴露契约层面的边界问题,回 `/ql-design` 重审 |

## 二、快速上手

1. **前置:** 确认 `.qiling/scan/manifest.json` 存在;缺失或源码大改后先跑 `/ql-scan`(必要时 `--force`)。审阅脚本会在清单缺失时显式报错并给出指引,不会静默空跑。
2. **体检:** 说"**做一下 DDD 结构审阅**"(触发 `/ql-ddd`),或直接跑 `node <插件路径>/scripts/ddd-review.mjs --root .`。
3. **读结果:** 看终端摘要 → 打开审阅章(说"打开文档面板",在第四篇找到本章的姊妹章) → 需要动手时读 `.qiling/scan/ddd-refactor-plan.md`。
4. **落地:** 按方案分步走 `/ql-add` 或 `/ql-replace`;**改造完成后重跑 `/ql-ddd`**,对比综合得分与严重问题数是否真实下降。

**只想看某个维度:** `--dimensions layering,ubiquitous`。
**只要报告不要方案:** `--no-plan`。

## 三、使用说明

### 3.1 命令与标志

| 标志 | 作用 |
|------|------|
| `--dimensions <逗号分隔>` | 只检测指定维度(`boundaries` / `layering` / `tactical` / `ubiquitous`),缺省全查 |
| `--no-plan` | 只产出审阅报告,跳过重构方案文档 |
| `--root <dir>` | 指定目标项目根(缺省当前目录) |
| `--manifest <path>` | 指定扫描清单路径(缺省 `.qiling/scan/manifest.json`) |
| `--out-dir <dir>` | 指定报告输出目录(缺省 `.qiling/scan`) |
| `--json` | 机读输出(含 `findings` / `unverified`),供 Dynamic Workflow 直接消费 |

npm scripts:`npm run ddd`(审阅)、`npm run ddd:test`(脚本自测)。

### 3.2 三份产出

| 产出 | 用途 |
|------|------|
| `.qiling/scan/ddd-report.json` | 机读报告:四维度得分、综合评分与等级、`findings[]`(含 `rule`/`severity`/`where`/`what`/`suggestion`)、`dimension_stats[]`、`unverified[]` |
| `.qiling/docs/chapters/chapter-NN-ddd-audit.md` | 人读审阅章:可在文档面板阅读,**每次审阅原地覆写**同一章,不累积 |
| `.qiling/scan/ddd-refactor-plan.md` | 重构方案(除非 `--no-plan`):现状病灶 → 目标结构 → 分步任务清单 → 复核方式 |

### 3.3 重构方案的写法约束

方案文档由 AI 基于报告生成,受四条硬约束:

1. 每条建议**必须能追溯到报告中的具体 finding**,不凭空扩大改造范围;
2. 分步任务必须**可独立验证**,优先"先建新结构再迁移调用方";
3. 每一步标注该用 `/ql-add`(纯追加)还是 `/ql-replace`(结构替换);
4. 对 `unverified` 项明确标注"需人工确认",**不假设其健康**。

生成后可派 `ql-reviewer` 做独立复核(全新上下文,只读),重点核对:方案是否对症、步骤是否可执行、是否遗漏 critical、是否擅自扩大范围。

### 3.4 DDD 改造讨论会(七主题)

体检与方案只是开场。DDD 是**整个设计结构的变更**,必须反复探讨才能收敛——因此审阅后进入七主题讨论会,每个主题经用户确认收敛才进下一个,产出实时写入《DDD 改造蓝图》(`context/ddd-blueprint.md`,九章,draft→frozen):

| 主题 | 讨论什么 | 蓝图落点 |
|------|----------|----------|
| T1 子域分类 | 核心域/支撑域/通用域,各自投入档位 | 第二章 |
| T2 上下文与目标结构 | 拆几个上下文、**每个不负责什么**、上下文间怎么协作 | 第三章(含 Mermaid) |
| T3 领域契约 | 每上下文对外暴露什么、禁止外部做什么、不变量是什么 | 第四章 |
| T4 通用语言 | 核心概念定名、同义词收敛 | 第五章 |
| T5 聚合边界 | 三问判据:哪些状态必须一起成立?谁是唯一管理者?绕过会破坏什么? | 第六章 |
| T6 目录与依赖铁律 | 目标目录、跨模块只 import `public/`、语言机制选型 | 第七章 |
| T7 端到端走查 + 路线图 | 一个真实功能走全链路验证蓝图自洽;分步改造顺序与回滚 | 第九章 + 第八章 |

**T3 领域契约**用 `skills/ql-ddd/references/domain-contract-template.md` 的六节模板,硬约束:公开入口 3~8 个、接口名表达业务意图而非 CRUD、只读 View 与内部状态分离、**「不负责/禁止外部」栏必须非空**。

**T5 聚合边界**用 `references/ddd-concepts.md` 的三问判据。三问都答「没有必须一起成立」的模块,**明确写进蓝图「无聚合」**,不为了形式硬造一个。

**T7 端到端走查**是蓝图的验收闸:挑一个真实功能走一遍各上下文职责 → 交换的数据/事件 → **至少一条严禁跨越的边界在 Mermaid 时序图中体现** → 自洽结论。走不通说明前面某章有漏洞,回对应主题重谈。

**冻结前自检清单**(七主题全收敛 + 九章自检全绿才允许冻结,禁止带病冻结)通过后,蓝图 `status=frozen`,**此时才写** `config.json` 的 `ddd` 偏好——讨论中不写,避免半成品决策泄漏到 build/review。

### 3.5 自定义同义词组

内置同义词组是有限词表。业务术语特殊时,在 `.qiling/planning/config.json` 追加:

```json
{
  "ddd": {
    "synonyms": [["结算单", "对账单", "settlement", "reconciliation"]]
  }
}
```

## 四、工作原理

```
.qiling/scan/manifest.json(ql-scan 产出)
        │
        ├─→ checkBoundaries  模块名/路径/职责文本/依赖边 → 边界病灶
        ├─→ checkLayering    path 分层识别 + 依赖边 DFS → 反向/循环依赖
        │                    + checkCrossModuleImports → 跨模块私有 import(D28)
        ├─→ checkTactical    词法扫描源码关键要素 → 战术建模完整度
        └─→ checkUbiquitous  同义词组 + 命名风格 → 术语漂移
        │
        ▼
   评分(每维 100 起扣,均分定级)
        │
        ├─→ ddd-report.json + chapter-NN-ddd-audit.md(确定性)
        ├─→ AI 重构方案(需要语义判断的部分)
        └─→ DDD 改造讨论会 T1-T7 → 《DDD 改造蓝图》(九章,冻结制)
```

**为什么确定性能扛住:** 四维度中边界/分层/术语三项完全可由清单与词法判定,零 LLM 探索开销;只有"战术建模是否贴合业务语义"需要 AI 辅助判断——而这一步只在**写方案**时发生,不在体检时发生。

**精度调优留痕:** 上帝模块阈值首版过松(出度 ≥ max(3, 模块数×0.5) 且入度 ≥ 2),导致本仓库 `scripts` 模块被误报 critical;收紧为出度 ≥ max(4, ceil(模块数×0.6)) 且入度 ≥ 3 后,本仓库得分 90、仅剩 1 条 info。

## 五、配置与限制

- **前置依赖硬门控:** `manifest.json` 缺失即抛错退出 1,并提示先跑 `/ql-scan`;清单过期(源码大改后未重扫)会导致证据位置失真。
- **零依赖词法的边界:** 动态语言、宏展开、反射调用下的战术建模要素可能漏检;这类项进 `unverified`,**不冒充已检查**。
- **同义词组有限:** 内置 8 组常见词(user/account/member 等),行业术语需在 `config.json` 扩展。
- **审阅是只读旁路:** 不改业务代码、不改 `STATE.md` 的 `status` 与 `current_phase`;要落地必须走 `/ql-add` 或 `/ql-replace`。
- **审阅章复用同号:** 反复审阅只覆写同一章,不会让文档树每次多一章。

## 六、故障排查

| 现象 | 原因与处置 |
|------|------------|
| 报"未找到扫描清单" | 先跑 `/ql-scan` 产出 `.qiling/scan/manifest.json` |
| 报"manifest.json 格式不合法(缺少 modules 数组)" | 清单被手工改坏——重跑 `/ql-scan`,或用 `docsmap.mjs --manifest` 校验定位 |
| `layering` 得分低且只有 `no-layer-structure` 一条 info | 项目未用 domain/application/infrastructure 目录分层——这是**事实陈述**而非缺陷;若项目有意不采用 DDD 分层,可只跑其他维度 |
| 检出 `god-module` 但人工判断不是 | 检查该模块是否真的同时高扇出高扇入;阈值在 `scripts/ddd-review.mjs` 的 `checkBoundaries` 内,可按项目规模调整 |
| 术语漂移误报 | 该词在项目里确有不同语义(如 `order` 同时指订单与排序)——在 `config.json` 的 `ddd.synonyms` 中排除或拆分 |
| 重构方案提到的问题在报告里找不到 | 方案擅自扩大范围——要求重写;方案每条建议必须对应具体 finding |

## 本章小结

- `/ql-ddd` = **四维度确定性体检 + AI 重构方案 + 七主题改造讨论会**,诊断与落地严格分家:审阅不动代码,改造走 `/ql-add` / `/ql-replace`。
- 复用 `ql-scan` 的 `manifest.json` 作为唯一数据源,避免重复解析;四维度中三项零 LLM 开销。
- 每条发现带 `file:line` 或模块路径证据;无法判定的进 `unverified`,不冒充"全绿"。
- 依赖铁律(`cross-module-private-import`)是"跨模块只 import 对方 `public/`"的可执行化,复检时可直接对比违规条数。
- 复核闭环:改造后重跑,对比综合得分、严重问题数与跨模块私有 import 违规数,确认结构健康度真实提升而非仅移动了问题位置。

**下一章:** 第 16 章 · DDD 结构审阅(本仓库实盘审阅快照)。

## 附录 A · 交付留档

- **0.27.0(add-008):** 命令三件套(`commands/ql-ddd.md`、`workflows/ddd.md`、`skills/ql-ddd/SKILL.md`)+ Dynamic Workflow 模板 `templates/workflows/ql-ddd.dwf.ts`;零依赖 `scripts/ddd-review.mjs`(四维度检测 + 评分 + JSON/Markdown 双产出 + 24 项自测断言);npm scripts `ddd` / `ddd:test`;`validate.mjs` 清单扩 ql-ddd / ddd.md / ql-ddd.dwf.ts;契约 30→32 端点(1.1.0)+ `DddReviewSummary` schema;`decisions.md` D20;`scripts/agents.mjs` 触发表新增 DDD 场景;README / ARCHITECTURE 目录树与计数同步。
- **精度修正:** 上帝模块阈值首版误报本仓库 `scripts` 模块为 critical,收紧出度/入度阈值后误报消除(得分 90 / A 级 / 1 条 info)。
- **文档树适配:** 审阅章骨架对齐 `docsmap --check` 的最小骨架;审阅章复用同号原地覆写,避免反复审阅在 `chapters/` 累积重复章节。
- **bugfix-002(2026-12-05):** 动态工作流模板(7 套)占位符守卫字面量补显式 `: string` 注解——省略时 TS 字面量狭窄推断使渲染后 `QL_PLUGIN_ROOT === marker` 成无重叠类型比较(TS2367),saved 调用编译失败且 `--check` 测不到编译层;`install-workflows.mjs` 自测新增全模板回归锁定断言(注解必须存在 + 无注解必须不存在),revert 任一模板自测即红。
- **0.37.0(add-015):** 吸收「领域模块化设计」方法论——新增三份 references(`domain-contract-template.md` / `module-structure-template.md` / `ddd-concepts.md`);讨论会 5 主题扩到 7 主题(T3 领域契约、T6 目录与依赖铁律为新增,T7 走查并入路线图);蓝图模板 6 章扩到 9 章;新增冻结前自检清单;`ddd-review.mjs` 的 `layering` 维度新增 `cross-module-private-import` 规则(自测 47 项,新增 8 项断言);契约 1.9.1→1.10.0,决策 D28。

## 附录 B · 演进史(只增不清)

| 日期 | 变更 | 轮次 |
|------|------|------|
| 2026-12-04 | 0.27.0:新增 DDD 四维度结构审阅;契约 30→32 端点(1.1.0),决策 D20 | add-008 |
| 2026-12-07 | 0.37.0:讨论会 5→7 主题(新增领域契约、目录与依赖铁律、端到端走查);依赖铁律做成确定性规则;契约 1.10.0,决策 D28 | add-015 |

## 附录 C · 数据来源与验证

- 能力清单:`commands/ql-ddd.md`(命令面)、`workflows/ddd.md`(流程)、`scripts/engine/ddd-review.mjs`(确定性层:四 check 函数 + 跨模块 import 检查 + 评分 + 章节渲染)、`skills/ql-ddd/references/`(领域契约/模块结构/DDD 概念三份方法论)、`package.json`(npm scripts)、`.qiling/planning/context/openapi.yaml`(契约 1.10.0)。
- 数据源:`.qiling/scan/manifest.json`(由 `/ql-scan` 两段式架构产出)。
- 验证:`npm run ddd:test` 24/24;本仓库实盘审阅 90/100(A 级,1 条 info `no-layer-structure`);`npm run docsmap:check` 无漂移;`npm run validate` 0 错误 0 警告。
