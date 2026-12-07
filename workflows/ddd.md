<!-- ql:loop-host
step: ddd
points: ddd:pre, ddd:post
agent-roles: ql-reviewer(可选,方案复核)
produces: .qiling/scan/ddd-report.json, .qiling/docs/chapters/chapter-NN-ddd-audit.md, .qiling/scan/ddd-refactor-plan.md, .qiling/planning/context/ddd-blueprint.md(讨论会冻结,九章含领域契约/依赖铁律/端到端走查), config.json 的 ddd 段(蓝图冻结时)
consumes: .qiling/scan/manifest.json, 模块源码, .qiling/planning/config.json(可选), .qiling/planning/context/ddd-blueprint.md(存在时续会/复检), skills/ql-ddd/references/*(契约/结构/概念模板)
-->

<purpose>
**DDD 结构审阅 —— 四维度确定性体检 + AI 重构方案 + 七主题改造讨论会（不改代码）。**

项目按领域驱动设计组织时，最容易出问题的四类结构病灶：**限界上下文被技术层切碎**（`services/`、`controllers/`）、**分层依赖倒置**（domain 反向依赖 infrastructure、跨模块绕过 `public/` 直连私有实现）、**贫血领域模型**（业务逻辑全在服务层）、**通用语言漂移**（同一概念多种叫法）。本工作流用确定性脚本一次性量化这四类问题，再由 AI 把问题翻译成可执行的重构方案，最后通过七主题讨论会收敛成《DDD 改造蓝图》。

**铁律：只诊断与建议，绝不修改业务代码。** 落地改造走 `/ql-add` 或 `/ql-replace`。
</purpose>

<available_agent_types>
- **ql-reviewer** —— 可选：对生成的重构方案做独立复核（方案是否对症、步骤是否可执行、风险是否遗漏）
</available_agent_types>

<process>

## 步骤 0: 前置检查（数据源门控）

```bash
test -f .qiling/scan/manifest.json || {
  echo "错误: 未找到扫描清单。请先运行 /ql-scan（跨语言解析项目并产出 manifest.json），再执行 DDD 审阅。"
  exit 1
}
```

`manifest.json` 是审阅的唯一数据源，包含模块职责（`responsibility`）、模块依赖边（`depends_on`）、功能域（`features`）、API 清单（`apis`）与每条 `file:line` 实盘证据。若该文件缺失或过期（源码已大改），先跑 `/ql-scan`（必要时 `--force`）。

**可选配置扩展：** `.qiling/planning/config.json` 的 `ddd.synonyms` 可追加自定义同义词组（覆盖行业术语），格式：

```json
{
  "ddd": {
    "synonyms": [["结算单", "对账单", "settlement", "reconciliation"]]
  }
}
```

## 步骤 1: 确定性四维度审阅

```bash
node <插件路径>/scripts/ddd-review.mjs --root . [--dimensions boundaries,layering,tactical,ubiquitous] [--out-dir <dir>]
```

产出：

- **`.qiling/scan/ddd-report.json`** —— 机读报告：
  - `total_score` / `grade`（A/B/C/D）/ `scores`（四维度分项）
  - `findings[]`：每条含 `dimension` / `rule` / `severity`（critical/warning/info）/ `where`（`file:line` 或模块路径）/ `what` / `suggestion`
  - `dimension_stats[]`：各维度统计（如战术建模扫描文件数与要素计数；`layering.stats.crossModule` 含跨模块 import 扫描数与违规数）
  - `unverified[]`：**无法确定性判定的项必须显式列出**（如未识别分层目录时依赖方向未检查、路径别名/动态 import 无法静态解析）
- **`.qiling/docs/chapters/chapter-NN-ddd-audit.md`** —— 人读审阅章（frontmatter 带 `feature: "ddd-audit"`，可在文档面板阅读）

**`layering` 维度含依赖铁律的确定性护栏（D28）：**

| 规则 | 判定 | 严重度 |
|------|------|--------|
| `cross-module-private-import` | 跨模块 import 命中对方私有目录（`domain`/`infrastructure`/`internal-*`），且**对方确有 `public/` 契约目录** | critical |
| `cross-module-private-import` | 同上，但对方尚无 `public/` 目录（缺契约，非违规） | info（提示建契约） |

不报的情形：同模块内部访问私有目录、纯 `import type` 类型导入、走对方 `public/` 契约。路径别名（`@/`、`~/`）与动态 `import()` 无法静态解析，计入 `unverified` 不冒充已检查。

**主会话须亲自核对：**

- [ ] 脚本退出码为 0，两份产出文件均存在
- [ ] `report.findings` 中每条都带 `where` 与 `suggestion`（缺证据的条目应剔除或标 `unverified`）
- [ ] `report.unverified` 非空时，如实向用户说明哪些维度未真正验证（不得含糊成“全绿”）

## 步骤 2: 生成重构方案文档（除非 `--no-plan`）

派发一个全新的方案撰写子代理（或主会话直接撰写，视上下文压力而定），输入**只有** `ddd-report.json` 与必要的模块源码路径：

```
你的任务：基于 DDD 审阅报告撰写重构方案文档。

输入：
- .qiling/scan/ddd-report.json（问题清单与评分）
- 契约：.qiling/planning/context/openapi.yaml（若存在，用于确认业务能力边界）

产出：.qiling/scan/ddd-refactor-plan.md，结构如下：
1. 现状评分与主要病灶（按 severity 降序，每条附 where 证据）
2. 目标结构（限界上下文划分建议 + 分层示意，可用 mermaid）
3. 分步改造任务清单（每步：目标 / 涉及文件 / 验收标准 / 风险与回滚）
   - 步骤必须可独立验证，优先“先建新结构再迁移调用方”
   - 明确标注哪些步骤可用 /ql-add（纯追加），哪些必须 /ql-replace（结构替换）
4. 复核方式（改造后重跑 /ql-ddd，预期评分变化）

约束：
- 只写方案，不修改任何业务代码
- 每条建议必须能追溯到报告中的具体 finding，不凭空扩大范围
- 对 unverified 项明确标注“需人工确认”，不假设其健康
```

写完后可选派发 `ql-reviewer` 做方案复核（全新上下文，只读），重点核对：**方案是否对症、步骤是否可执行、是否遗漏 critical 项、是否擅自扩大改造范围**。

## 步骤 3: 呈现结果

向用户呈现：

```text
🔍 DDD 结构审阅完成

综合得分：<total_score>/100（等级 <grade>）
分项得分：边界 <n> · 分层 <n> · 战术建模 <n> · 通用语言 <n>
问题统计：严重 <n> / 警告 <n> / 提示 <n>

主要问题（按严重度）：
- [严重] <what> —— <where>
- [警告] <what> —— <where>

未验证项（诚实边界）：
- <unverified 条目，无则省略>

产出：
- 机读报告：.qiling/scan/ddd-report.json
- 审阅章节：.qiling/docs/chapters/chapter-NN-ddd-audit.md（可打开文档面板阅读）
- 重构方案：.qiling/scan/ddd-refactor-plan.md
```

## 步骤 3.5: DDD 改造讨论会(决策 D26/D28——DDD 是架构级变更,必须反复探讨才能收敛)

**这一步是 `/ql-ddd` 与"跑一个脚本"的区别所在。** DDD 改造是**整个设计结构的变更**——限界上下文怎么划、核心域是什么、聚合边界在哪、按什么路线迁移,每一个都是需要与用户反复讨论才能收敛的架构决策,**绝不允许一次拍板定终身**。因此本步骤是一个**多主题讨论会**(借鉴 `/ql-design` 的讨论驱动模式),讨论产出冻结为《DDD 改造蓝图》(`templates/ddd-blueprint.md`),蓝图再驱动分步落地。

### 3.5a 报告解读(讨论会的开场,把 findings 翻译成业务语言)

逐条向用户解读主要问题(按严重度取前 3-5 条),每条用三句话讲清:

1. **这意味着什么** —— 用 DDD 概念 + 项目语境解释(例:"订单逻辑写在 `OrderService` 而不是 `Order` 里,意味着改规则时你要翻两个文件,而且 `Order` 自己不知道自己的业务约束")
2. **为什么是问题** —— 不修的后果(变更散落、回归风险、新人上手成本)
3. **修的方向** —— 大致属于哪类改造(上下文重划 / 分层矫正 / 聚合收束 / 术语统一)

涉及核心概念时给一句话教学(聚合根=唯一收束出入口;限界上下文=同一概念只在该边界内有一个模型;贫血=实体只有数据没有行为;核心域=业务差异化所在)。

### 3.5b 进入讨论会(先问意图,不强推)

解读后用 `AskUserQuestion` 询问:

- **进入 DDD 改造讨论会**(推荐项,当病灶含 critical/结构性问题) → 初始化 `.qiling/planning/context/ddd-blueprint.md`(从 `templates/ddd-blueprint.md` 复制,填入体检基线,status=draft),逐主题讨论(见 3.5c)
- **仅新增按 DDD**(存量不动,改动成本低时的渐进选项) → 跑一次 `--assess` 判定写 `config.json`(经用户确认),后续 `/ql-add` 自动按偏好引导;不建蓝图
- **暂不落地** → 报告留档,不写 config,建议择期重跑对比

**Never-Ask 降级:** `AskUserQuestion` 不可用/被拒时,不建蓝图、不代写 config——报告与建议留档,待用户明确指示。

### 3.5c 逐主题讨论(多轮收敛,每主题至少一轮确认,允许反复)

按以下顺序逐主题讨论。**每个主题的产出实时写入蓝图对应章节(draft 状态),每个主题结束都必须用 `AskUserQuestion` 确认收敛后才进下一主题;用户对任一主题说"再想想/有异议"时,回到该主题重新讨论——讨论会没有时间表,只有收敛**。涉及结构方案对比时,把候选方案写入蓝图并用 Mermaid 画出来,调 `ql_design_panel({ tab: "draft" })` 推面板看图拍板(可视化讨论伴侣,D15)。

| 主题 | 讨论问题 | 蓝图落点 | 收敛判据 |
|------|----------|----------|----------|
| **T1 子域分类** | 哪些是核心域(业务差异化在哪)?哪些支撑?哪些可以直接买现成? | 第二章 | 每个子域都有分类与理由;通用域明确"买"的方案 |
| **T2 限界上下文与目标结构** | 目标结构长什么样?拆几个上下文?**每个上下文不负责什么?** 上下文之间靠什么协作(事件/防腐层)? | 第三章(含 Mermaid) | 用户看图确认上下文划分;每条协作关系有明确机制;**每个上下文的"不负责"栏已填满** |
| **T3 领域契约** | 每个上下文对外暴露什么?状态由谁管?外部禁止做什么? | 第四章(每上下文一节) | 每个上下文按 `references/domain-contract-template.md` 填齐六节;公开入口 3~8 个;接口名表达业务意图;Command/View 分离;**"不负责/禁止外部"栏非空** |
| **T4 通用语言** | 核心概念定什么名?现有同义词怎么收敛? | 第五章 | 术语表覆盖核心概念;每个概念只有一个名字 |
| **T5 聚合边界** | 每个上下文里,哪些对象独立生命周期?不变式是什么?聚合根是谁?**哪些模块明确不需要聚合?** | 第六章 | 每个聚合有根、有不变式清单;三问都答"无必须一起成立"的模块已明确标注"无聚合";跨聚合协作方式明确 |
| **T6 目录结构与依赖铁律** | 目标目录长什么样?跨模块 import 怎么约束?用什么语言机制落地? | 第七章 | 目录树含 `public/` 契约层;依赖铁律四条写明;落地机制(语言特性/CI 护栏)已选型 |
| **T7 端到端走查 + 改造路线图** | 挑一个真实功能走一遍,蓝图自洽吗?按什么顺序改?先建新结构再迁移还是绞杀者模式?每步怎么验收、怎么回滚? | 第九章 + 第八章 | 走查能跑通(各上下文职责清楚、交换数据明确、**至少一条严禁跨越的边界在时序图中体现**);每步可独立验证、可回滚;标注 /ql-add 或 /ql-replace |

**讨论纪律:**
- 业务语义问题(核心域是什么、上下文怎么分、契约暴露什么)由用户主导,AI 提供选项与结构化建议,**不替用户判断业务**
- 技术问题(防腐层选型、事件机制、依赖落地机制)AI 给方案与取舍,用户确认
- 讨论可以跨多个会话进行:蓝图 status=draft 落盘后,下次跑 `/ql-ddd` 检测到未冻结蓝图时**自动续会**(从最后一个未收敛主题继续),不从零开始
- `ql-reviewer` 可选:对蓝图做独立复核(上下文划分是否对症、契约入口是否泄漏内部、路线图是否可执行)
- **T3 与 T6 是本轮新增的两块硬骨头**:契约决定"外部能做什么",依赖铁律决定"外部不能碰什么"——两者必须互相印证。若某上下文契约里的 Command 需要对方私有数据才能实现,说明 T2/T3 的边界划分有误,回 T2 重谈

### 3.5d 蓝图冻结(收敛后的唯一拍板点)

**冻结前自检(七主题全部收敛才允许冻结):**

- [ ] 第二章:每个子域有分类与理由
- [ ] 第三章:每个上下文的"负责/不负责"两栏都填满
- [ ] 第四章:每个上下文按契约模板填齐六节,公开入口 3~8 个,接口名非 CRUD
- [ ] 第五章:每个概念只有一个名字
- [ ] 第六章:每个聚合有根与不变式清单;**无聚合的上下文已明确标注**
- [ ] 第七章:目录树含 `public/` 契约层,依赖铁律四条 + 落地机制已选型
- [ ] 第八章:每步可独立验证、可回滚,标注走法
- [ ] 第九章:端到端走查跑通,至少一条严禁跨越的边界在时序图中体现

任一项未满足 → 回对应主题继续讨论,不得带病冻结。

七主题全部收敛后,`AskUserQuestion` 最终确认冻结:

- 冻结 → 蓝图 `status=frozen`;**此时才写** `config.json`:`ddd.enabled=true` + `ddd.mode`(按蓝图子域投入档位) + `ddd.scope="ddd-blueprint"` + 蓝图路径;给出路线图第 1 步的**具体派发指令**(跑 `/ql-replace <目标>`,任务卡 = 蓝图第 1 步)
- 用户要求再改 → 回到对应主题继续讨论(回 3.5c)
- **config 写入只发生在冻结时刻**——讨论中不写,避免半成品决策泄漏到 build/review

### 3.5e 落地与复检循环(蓝图驱动,跨会话渐进)

- 每步落地(用户跑 `/ql-replace` / `/ql-add`)后重跑 `/ql-ddd`:脚本产出报告后,AI **对照蓝图**核对该步验收标准,把复检结果追加到蓝图附录 A(append-only)
- 复检必须显式核对两件事:①该步涉及的上下文契约是否仍成立(无外部绕过 Command 改状态);②`cross-module-private-import` 违规数是否下降(依赖铁律是否真正落地)
- 达标 → 路线图该步骤 `done`,自动给出下一步派发指令
- 不达标 → 分析原因;是实施问题则建议修复;是设计问题则**回到讨论会修订蓝图**(附录 B 追加修订记录),蓝图版本演进
- 全部步骤 `done` 且复检达标 → 归档蓝图;`config.json` 的 `ddd.scope` 更新为已完成的上下文范围

### 3.5f 边界纪律

- 讨论会**只写蓝图与 config(冻结时)**,不改业务代码;落地永远路由到 `/ql-add` / `/ql-replace` / `/ql-design`,本命令不亲自派发 worker
- 蓝图是**用户内容**:冻结后 AI 只能经附录 B 追加修订,不得静默改写已达成的决策
- 用户任何时候喊停,尊重并保存 draft,下次续会;不追问第二次

## 步骤 4: 更新 STATE（可选）

若 `.qiling/planning/STATE.md` 存在，可在备注追加一行审阅记录（**不改变 `status` 与 `current_phase`**——审阅是只读旁路）：

```text
- [YYYY-MM-DD] ddd-audit: 综合 <score>/100（等级 <grade>），问题 <n> 条（critical <n>）；蓝图 <路径/status>
```

## 复核闭环

每步改造落地后重跑本工作流：报告产出后**对照蓝图**核对验收标准，复检记录追加到蓝图附录 A；分数不升反降时必须写明原因与蓝图修订意向——确认结构健康度真实提升而非仅移动了问题位置。

</process>
