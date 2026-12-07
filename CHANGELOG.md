# 器灵工作流 CHANGELOG

所有对插件的显著变更都记录在此文件。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.37.0] - 2026-12-07

### 吸收「领域模块化设计」方法论——`/ql-ddd` 讨论会 5 主题扩到 7 主题，依赖铁律做成确定性护栏

**背景:** 用户提供自制的「领域模块化设计」技能，要求吸收进 DDD。比对确认现有 `/ql-ddd` 在 D26 讨论会框架下已有子域分类/上下文结构/通用语言/聚合边界/路线图五主题，但缺三块实质内容：**领域契约**（每个上下文对外暴露什么、禁止外部做什么）、**目录与依赖铁律**（跨模块只 import 对方 `public/`）、**端到端走查**（用一个真实功能验证蓝图自洽）。三块恰是「模块边界可执行化」的关键。

### 新增三份方法论参考（`skills/ql-ddd/references/`）

- **`domain-contract-template.md`** —— 领域契约模板：职责 / 边界（不负责 + 禁止外部）/ 内部组成 / 对外接口（Query + Command + Event + View）/ 依赖 / 关键规则（不变量）六节；含正例、反例与契约规格表（公开入口 3~8 个、接口名表达业务意图、只读 View 与内部状态分离）
- **`module-structure-template.md`** —— 目录与依赖铁律：典型 `public/` + `domain/` + `infrastructure/` 结构、四条依赖铁律、TS/Java/Python/C#/Go/Rust/Unity 七语言落地机制对照、多人联机注意事项
- **`ddd-concepts.md`** —— 实体/值对象/聚合/聚合根/领域服务/仓储/应用服务/领域事件速查，含「判断一个模块该不该有聚合」三问判据与四种常见误用

### `/ql-ddd` 讨论会扩到七主题

| 主题 | 变化 |
|------|------|
| T1 子域分类 | 不变 |
| T2 上下文与目标结构 | **补「不负责」栏**，必须填满 |
| T3 领域契约 | ★新增，每上下文按模板填六节 |
| T4 通用语言 | 原 T3 |
| T5 聚合边界 | **补三问判据 + 明确标注「无聚合」的上下文** |
| T6 目录结构与依赖铁律 | ★新增，含落地机制选型 |
| T7 端到端走查 + 路线图 | ★新增走查，至少一条严禁跨越的边界在时序图中体现 |

同时新增**冻结前自检清单**：七主题全收敛 + 九章自检全绿才允许冻结，禁止带病冻结。蓝图模板从 6 章扩到 9 章。

### 依赖铁律做成确定性护栏（`layering` 维度新规则）

`scripts/engine/ddd-review.mjs` 新增 `cross-module-private-import`：

| 情形 | 严重度 |
|------|--------|
| 跨模块 import 命中对方 `domain`/`infrastructure`/`internal-*`，且对方**确有** `public/` 目录 | critical |
| 同上，但对方尚无 `public/` 目录（缺契约，非违规） | info（提示建契约） |
| 同模块内部访问私有目录 / 纯 `import type` / 走对方 `public/` | 不报 |

证据带 `file:line`；路径别名（`@/`、`~/`）与动态 `import()` 无法静态解析，计入 `unverified` 不冒充已检查。支持 ES import / export-from / require / Python / Go / Java·Kotlin 等 import 形态。

### 验证

- `npm run ddd:test` 47 项断言绿（新增 8 项：2 critical + 1 info 精确计数、行号证据、三类合法情形零误报、`modulesWithPublic` 统计）
- 本仓库实跑 100/100（A 级，`crossModule.filesScanned=20`，零误报）
- 契约 1.9.1 → **1.10.0**（描述增强，无端点变更）；决策 **D28**
- 版本五处同步 0.37.0；`validate` / `verify:flow` / `docsmap:check` 全绿

## [0.36.0] - 2026-12-06

### `/ql-*` 动态工作流默认调起修复——按名实跑三轮暴露四个运行层问题

**背景:** 用户使用 `/ql-ddd` 时工作流未被调起。独立调查确认根因：7 个 skill 的联动段写成"用户显式要求使用工作流才启动"，且只给了最难成功的 `path + <插件路径>` 方式（未渲染占位符 + 须先加载 dynamic-workflows 技能），最稳的按名调用只字未提；`<process>` 段与 `ql-ddd.dwf.ts` 模板停在 D26 讨论会升级之前。

### 变更

- **7 个 skill 联动段改为「默认启用」**：调用本技能即视为授权启动动态工作流，**优先按名调用** `CreateWorkflow({ saved: { name: "ql-*", args } })`（免加载 dynamic-workflows 技能、免占位符渲染）；path 方式降级为回退。工作流跑确定性段，**交互段（AskUserQuestion）由主会话接手**——ql-ddd 明确"工作流完成后主会话必须接 D26 讨论会"
- **`ql-ddd.dwf.ts` 对齐 D26**：description/whenToUse 反映讨论会分工；结论段带"主会话必做"指引
- **`skills/ql-ddd` 的 `<process>` 段**：补工作流分支（默认）与内联回退分支（含 3.5 讨论会步骤）；**其余 6 个 skill 的 `<process>` 段同步重写**——此前仅联动段改了措辞而执行指令仍是内联，现按各命令分工补齐：ql-scan 全自动工作流+主会话汇报；ql-build 前置确认契约冻结；ql-deliver 工作流跑双门、主会话接外发确认；ql-fix 前置收集 bug 描述、blocked 时升级讨论；ql-add/ql-replace 前置定位与契约处置为主会话设计动作，工作流只覆盖构建评审段
- **12 个 skill 清理 ZCode 不解析的 frontmatter 键**（`allowed-tools` / `argument-hint`——官方只认 name/description/when_to_use/license/metadata）
- **`ql-scan.dwf.ts` 漏网路径修复**：docsmapScript 指向 `scripts/docs/docsmap.mjs`（步骤 3 移位漏改，转发会 404）

### 按名实跑三轮暴露并修复的运行层问题（静态检查测不到）

| 轮次 | 暴露问题 | 修复 |
|------|----------|------|
| 1 | 稳定入口 shim 平铺，但模板 args default 渲染为「稳定入口 + 完整子路径」→ Cannot find module | 稳定入口**镜像源码子目录结构**（`scripts/engine/…`），清理旧平铺 shim |
| 2 | 镜像后 shim 用固定层数定位 root.json 失效 → 稳定入口损坏 | shim 改为**向上查找** root.json（最多 6 层，深度不定时稳健） |
| 3 | 链路全通，但审阅器自扫描命中自身源码里的检测规则示例字符串 → 3 条 inverted-dependency 误报 | **自扫描悖论处理**：审阅器不扫描自身文件（ddd-review.mjs），并在 unverified 诚实标注"依赖方向对该文件未验证" |

### 验证

- 第三次按名实跑全链路打通：`saved: { name: "ql-ddd" }` → 编译 → 镜像转发器 → 引擎脚本 → 报告 artifact，结论带 D26 主会话指引
- `/ql-ddd` 体检复检 100/100（自扫描误报清零）；ddd-review 自测 40 项断言绿；全套自检绿
- 版本五处 0.36.0；契约 1.9.1（无端点变更）

## [0.35.0] - 2026-12-06

### 本项目 DDD 化改造落地——讨论会（D26）首次完整闭环

**背景:** 用户要求"尝试使用 DDD 解析本项目，引导项目进行 DDD 化设计"。`/ql-ddd` 讨论会（D26）首次完整走通：体检（90/A）→ 报告解读 → T1-T5 五主题逐个收敛（每主题用户确认）→ 冻结《DDD 改造蓝图》→ 五步施工 → 复检 **100/100**。

### 讨论会收敛结论（蓝图 `.qiling/planning/context/ddd-blueprint.md`，已冻结）

- **T1 子域分类**：核心域 = 讨论驱动流程引擎（编排 + 确定性引擎一体，full）；支撑域 = 文档树 / 双面板 / 升级迁移与投放（light）；通用域 = 工程基建（buy，不改造）
- **T2 限界上下文**：`scripts/` 从 20 脚本扁平混合体**物理拆为六个上下文子目录**（用户拍板：目录即上下文），验证器独立 `verify/`——反向依赖 `scripts → skills/workflows` 由"全知观测者"规则合法化收束
- **T3 通用语言**：12 条定名——**「工作流」两词分离**：`workflows/*.md` 定名**流程编排**、`.dwf.ts` 保留**动态工作流**
- **T4 聚合边界**：6 个工件聚合（波次计划 / 评审包 / 增量草案 / 改造蓝图 / 契约 / 结构体检报告），**脚本即仓储**（各上下文脚本是所属工件的唯一读写入口，不引入物理仓储层）
- **T5 路线图**：五步路线（验证器→引擎→其余→契约文档→审阅器回馈），本会话连续推进

### 落地（路线图 1-5 全部 done）

| 步骤 | 落地内容 |
|------|----------|
| 1 | 验证器归位 `scripts/verify/`（validate / flow-verify / ui-smoke / docsmap-test），观测者与被观测者分离 |
| 2 | 引擎归位 `scripts/engine/`（5 脚本）；投放器转发器改为**内嵌相对子路径**（basename 推导退役）；7 套动态工作流模板路径同步 |
| 3 | docs / panel / maintenance / infra 四目录归位（11 脚本）；全部移位脚本 ROOT 上溯修正；validate 断言与 converter 断言同步 |
| 4 | 契约 1.8.0 → **1.9.0**（19 处脚本路径）；README / ARCHITECTURE 目录树改为六上下文结构 |
| 5 | `ddd-review.mjs` 分层词表扩展（engine/docs/panel/maintenance/infra/verify 六层）+ **上下文子目录兜底识别**：顶层模块无分层词时深入子目录识别三层并做文件级反向依赖扫描（自测 40 项断言） |

### 复检（蓝图附录 A）

`/ql-ddd` 复检：**100/100（A）**——layering 60 → 100（三层齐备、5 个引擎文件无反向依赖），四维度满分 0 findings。较基线 +10。

### 同步

- 五处版本 0.35.0；STATE 位置快照更新；AGENTS.md 管理块重渲染
- `config.json` 的 `ddd` 段冻结时写入（`mode=full` / `scope=ddd-blueprint`）

## [0.34.0] - 2026-12-06

### `--refresh` 语义增强：讲清"工作流文件未改动"，并消除半更新隐患（D27）

**背景:** 用户使用 `/ql-update` 时困惑于提示"工作流文件未改动"。诊断确认两层问题（决策 D27）：

1. **输出语义缺陷**——该提示是 D21 稳定入口的设计使然（工作流引用不含版本号的 `~/.zcode/qiling`，升级只重写 `root.json`），但 refresh 输出只说"无需改动"，没说 root.json 实际从什么改成了什么，听起来像"什么都没做"；
2. **真隐患**——诊断中发现本机 root.json 指向源码开发仓库而非用户 marketplace 安装的插件（开发者与使用者两个身份共用一套全局文件会互相覆盖指向）；且原 refresh 只重写 root.json 不检测模板内容，插件升级若改了模板会产生"root.json 新、模板旧"的**半更新**。

### 变更（`scripts/install-workflows.mjs`）

- **refresh 输出增强**：显示插件根与版本的 **before → after**；未发生任何变更时明确"均已一致"；有变更时点明"工作流文件未改动 = 设计使然（引用稳定入口，天然免升级），真正更新的是 root.json 指向"
- **refresh 内置模板漂移检测与自动补投**：篡改/过期的模板文件在 refresh 时被检出并直接补写——单独跑 refresh 也不会留下半更新状态（不再依赖先 `--check` 分流）
- **多副本提示**：root.json 指向本次运行命令所用的插件副本；机器上同时存在 marketplace 安装与开发仓库时，输出提示用户用实际在用的那份跑命令
- 自测新增 3 项断言（refresh 自动补投检出/补写内容/补后无漂移）

### 语义澄清（update.md / SKILL）

`/ql-update` 转述纪律新增：向用户报告"工作流文件未改动"时**必须点明这是设计使然**（引用稳定入口，天然免升级），真正更新的是 root.json 指向——避免被理解为"刷新未生效"。

### 同步

- 契约 1.7.0 → **1.8.0**：`/scripts/install-workflows` 描述同步 refresh 新行为；`decisions.md` 追加 D27（active 25 + superseded 2）；五处版本 0.34.0

## [0.33.0] - 2026-12-06

### `/ql-ddd` 升级为 **DDD 改造讨论会**——多主题反复收敛 + 蓝图冻结制（add-014）

**背景:** 用户批评"D DD 是整个设计结构的改变，你对它不够重视，这是一个需要反复探讨才能完成的设计"。实查确认 D25 的"四选一拍板"本质仍是**一次定终身**：限界上下文怎么划、核心域是什么、聚合边界在哪、改造走什么路线，每一个都是架构级决策，一个选择题不可能收敛（决策 D26 取代 D25）。

### 新增

- **逐主题讨论会**（`workflows/ddd.md` 步骤 3.5 重写）——体检报告解读后经用户确认进入，五个主题按序讨论，**每个主题必须经用户确认收敛才进下一个，用户有异议即回退重谈**：

  | 主题 | 讨论问题 | 蓝图落点 |
  |------|----------|----------|
  | T1 子域分类 | 哪些是核心域（业务差异化）？哪些支撑？哪些买现成？ | 第二章 |
  | T2 限界上下文与目标结构 | 拆几个上下文？靠什么协作？ | 第三章（Mermaid 推 `ql_design_panel` 看图拍板，接 D15 可视化讨论伴侣） |
  | T3 通用语言表 | 核心概念定什么名？同义词怎么收敛？ | 第四章 |
  | T4 聚合边界 | 独立生命周期？不变式？聚合根是谁？ | 第五章 |
  | T5 改造策略与路线图 | 顺序？先建新结构再迁移还是绞杀者？每步验收与回滚？ | 第六章 |

- **《DDD 改造蓝图》**（新模板 `templates/ddd-blueprint.md`，第 17 个工件）：`status: draft → frozen`；含子域分类 / 目标上下文（Mermaid）/ 通用语言表 / 聚合清单 / 分步路线图 / **复检记录（附录 A）与修订记录（附录 B）均 append-only**
- **蓝图冻结制**：五个主题收敛后冻结（唯一拍板点），**冻结时才写** `config.json` 的 `ddd` 偏好——讨论中不写，防半成品决策泄漏到 build/review；冻结后修订只能走附录 B 追加
- **跨会话续作**：蓝图 draft 落盘，下次跑 `/ql-ddd` 检测到未冻结蓝图自动从最后一个未收敛主题继续，不从零开始
- **落地与复检循环**：每步落地后重跑 `/ql-ddd` 对照蓝图验收，复检追加附录 A；不达标回讨论会修订蓝图；全部达标归档
- 讨论纪律：业务语义问题（核心域、上下文划分）由用户主导，AI 只提供选项与结构化建议；用户喊停即保存 draft，不追问第二次

### 同步

- `skills/ql-ddd/SKILL.md`、`commands/ql-ddd.md`：定位升级为"审阅与改造讨论会"
- 契约 1.6.0 → **1.7.0**：`/commands/ql-ddd` 描述重写；README / ARCHITECTURE 目录树补 `ddd-blueprint.md`
- `decisions.md`：D25 标 `superseded(取代者:D26)`，追加 D26（active 24 + superseded 2）；五处版本 0.33.0

## [0.32.0] - 2026-12-05

### `/ql-ddd` 升级为「审查 → 引导 → 落地路由」闭环（add-013）

**背景:** 用户指出"使用 /ql-ddd 时没有 DDD 的引导——审查应该是审查并引导用户对项目进行 DDD 管理"。实查确认设计缺口：D20 的"只诊断不改代码"铁律被执行成了"产出报告 + 方案文档就结束"，方案写完无任何后续动作——**查得出病，不治病，也不告诉患者该怎么治**（决策 D25）。

### 新增（workflows/ddd.md 步骤 3.5）

- **报告解读**：把 findings 翻译成业务语言逐条讲清——意味着什么 / 为什么是问题 / 修的方向；涉及聚合根（唯一收束出入口）、限界上下文（同一概念只在该边界内有一个模型）、贫血（实体只有数据没有行为）等概念时给一句话教学
- **拍板引导**：`AskUserQuestion` 四选一——
  | 选项 | 动作 |
  |------|------|
  | 核心域全套改造 | `config.json` 写入 `ddd.enabled=true` + `ddd.mode="full"`，引导分步走 `/ql-replace` |
  | 轻量改造 | `ddd.mode="light"`，只改分层方向 + 通用语言 + 收束入口 |
  | 仅新增按 DDD（存量不动） | 写入偏好后，后续 `/ql-add` 自动按 `ddd.mode` 引导 |
  | 暂不落地 | 不写 config，报告留档 |
- **落地路由**：从重构方案取第 N 步，给出第一条具体派发指令（"下一步跑 `/ql-replace <目标>`"）；改造完成重跑 `/ql-ddd` 对比评分

### 纪律（写入 workflow 边界段）

- **config 写入必须经用户拍板**，不静默开启——这是方向性决策；Never-Ask 降级时不代写 config，只留建议
- **本命令仍不改业务代码**——落地永远路由到 `/ql-add` / `/ql-replace`，职责分离
- 用户拒绝所有选项时尊重并留档，不追问第二次

### 同步

- `skills/ql-ddd/SKILL.md` 与 `commands/ql-ddd.md`：description 与 objective 升级为"审阅与引导"，allowed-tools 含 `AskUserQuestion`
- 契约 1.5.1 → **1.6.0**：`/commands/ql-ddd` 描述同步引导闭环
- `decisions.md` 追加 D25（active 24 + superseded 1）；五处版本 0.32.0

## [0.31.1] - 2026-12-05

### 修复

- **贫血行为检测漏识别最常见的 TS 方法形态**（0.31.0 引入）：`canCancel(): boolean {` 这种**无修饰符 + 返回类型注解**的方法（TS 项目里最普遍的写法）不被识别为行为，导致实体明明有行为仍被误报 `anemic-domain` warning。正则补齐：无修饰符方法（含返回类型注解、`constructor`、`get`/`set` 访问器）；参数与返回类型部分排除 `;`/`{` 防跨语句误匹配。同时构造场景验证了正向（有行为→降级 info 且 `where` 只点名数据袋文件）与反向（纯数据袋→warning）。
- 自测 34 → **37 项断言**（新增 3 项回归锁定）。

## [0.31.0] - 2026-12-05

### DDD 判定重构为「两轴三档」，全流程判据按权威调查重锚（add-012）

**背景:** 用户追问"DDD 的真正核心都有什么"，并要求先调查再改。调研 Evans 官方框架（[domain-driven-design.org](https://domain-driven-design.org/zh/ddd-concept-reference.html) / [ddd.academy](https://ddd.academy/blog/what-is-ddd-by-eric-evans)）、[Microsoft Azure 战术 DDD](https://learn.microsoft.com/en-us/azure/architecture/microservices/model/tactical-domain-driven-design)、Vernon《Effective Aggregate Design》与 Khononov 子域理论后确认三件事（决策 D24）：

1. 原判定器测的是**复杂度症状**而非**领域性本质**——"导出任务状态机"这类纯技术模块会因"状态机"词被误判
2. 聚合的权威定义恰是"生命周期强一致 + 修改规则强关联，外部修改经聚合根统一处理"——即用户直觉的"统一收束出入口"
3. 子域分类天然给出投入档位（核心域全套 / 支撑域简单模型 / 通用域买现成），二值开关丢失了这层信息

### 变更

- **`--assess` 判定器重构为两轴**：
  - **领域化（domain）**——业务专属概念（审批/结算/风控等业务行为词 +）vs 技术支撑/数据搬运/展示层（工具/报表/文案 −）
  - **收束需要（entry）**——多入口写同一批对象 + 跨入口不变量（不变式/状态流转 +，只读 −）
  - 输出新增 `scores: {domain, entry}`；`score` 语义变为两轴聚合值
- **verdict 三档**（对齐子域理论）：`full`（核心域：两轴均达标）/ `light`（支撑域：仅一轴达标）/ `avoid`（通用域/CRUD/技术模块）。替换旧 `recommended`/`optional`/`not-needed`
- **`config.json` 的 `ddd` 段新增 `mode` 字段**（`full`/`light`），六处流程按档位分级消费：
  - design：`full` 六问 / `light` 三问（聚合边界+收束入口+通用语言）；追问补**独立生命周期**聚合成员判据与**默认值对象按需实体**
  - build-fill worker 约束：`full` 六条（新增 Vernon 两条：一次事务只改一个聚合、默认值对象按需实体）/ `light` 三条
  - review + `ql-reviewer` 代理：`full` 六项（新增**事务边界**与**贫血检测**）/ `light` 三项
  - fix：第 3 条"不绕过聚合根"仅 `full` 生效；replace：事务边界检查仅 `full` 生效
  - doc：聚合清单与不变式仅 `full` 才写
- **审阅器贫血判定升级为行为封装视角**：新增对疑似实体文件（domain/model 目录或含 Entity 命名）的方法定义检测——≥3 个实体文件全部无方法 = 业务逻辑外泄（warning），过半无方法 = info。词表缺失检测保留
- **契约 1.4.0 → 1.5.0**：`DddFitAssessment` 新增 `scores` 两轴与三档 `verdict` 枚举，signals 增 `axis` 维度；`/scripts/ddd-review` 描述同步

### 验证

- 自测 34 项断言（新增 4 个调查锚定用例）：订单履约审批 → `full`；导出任务状态机 → `light`（不再被"状态机"词误判为 full）；只读订单报表 → `avoid`；纯 CRUD 单点 → `avoid`
- 全套 15 项自检全绿

## [0.30.0] - 2026-12-04

### 升级操作收进 ql-update（add-011）

**背景:** 用户要求"将插件升级所需要的操作,放置在 ql-update 中"。实查发现三件套不一致——`SKILL.md` 提了工作流刷新,但 `workflows/update.md` 与 `commands/ql-update.md` 完全没有;而**AGENTS.md 管理块重渲染**这条升级必做项三处全缺。后果是插件升级后,宿主每轮会话注入的触发表、宪法铁律、契约版本仍停在旧版。

### 变更

`/ql-update` 从"工件迁移"扩展为**三处产物收尾**,并明确三者互不阻断:

| 受影响面 | 载体 | 脚本 | 不同步的后果 |
|----------|------|------|--------------|
| 项目工件 | `.qiling/planning/` | `migrate.mjs` | 旧格式字段被新脚本误读或忽略 |
| AGENTS.md 管理块 | 项目根 `AGENTS.md` | `agents.mjs` | 宿主每轮注入过时的触发表/铁律/契约版本 |
| ZCode 动态工作流 | `~/.zcode/workflows/` + `~/.zcode/qiling/` | `install-workflows.mjs` | 工作流调用旧版脚本签名,静默失效 |

- **`workflows/update.md` 重写**:步骤从 5 步扩为 7 步,新增"步骤 4 重渲染 AGENTS.md 管理块(升级必做)"与"步骤 5 刷新动态工作流",环境确认覆盖三处状态
- **`commands/ql-update.md`**:objective 改为三处收尾表,新增 `--skip-agents` 标志
- **`skills/ql-update/SKILL.md`**:同步三处产物表与七步流程
- **`workflows/next.md`**:新增决策表第 8b 行——锚点已存在但落后当前插件版本、或 AGENTS.md/工作流漂移时也指向 `/ql-update`(原表只覆盖"无锚点",升级后若锚点已在就永远发现不了)
- **契约 1.3.0 → 1.4.0**:`/commands/ql-update` 描述与参数面(`dry-run`/`skip-agents`/`skip-workflows`)同步;`/commands/ql-next` 决策表行数 17 → 18

### 纪律（写入 update.md 边界段）

- **不存在的不创建** —— 未初始化项目不凭空塞 AGENTS.md 与全局工作流
- **手写区一个字都不动** —— AGENTS.md 管理块之外永不修改
- **三处互不阻断** —— 某步失败不阻止其余步骤,报告中如实标注哪一步失败
- **按漂移类型分流** —— 仅版本变更用 `--refresh`(工作流文件零改动);模板变更才完整重投放

### 验证

- 端到端实测(临时项目,`ql_version: 0.20.0`):工件迁移正确备份并补 `inline_threshold` → AGENTS.md `--check` 报漂移(退出码 1)、重渲染后退出码 0 → 工作流 `--check` 无漂移
- 全套 15 项自检全绿

## [0.29.0] - 2026-12-04

### DDD 偏好前置到全流程(add-010)

**背景:** 用户指出"我们添加了 DDD 验证,但是在其他流程中,是不是没有 DDD 偏好了"。实查确认 DDD 是**孤岛**:`ddd-review.mjs` 检测 13 条规则,但 `build-fill` / `review` / `fix` / `replace` / `doc` / `deliver` 六份工作流与 4 个子代理的 DDD 提及数**全为 0**,唯一的 `/ql-ddd` 只是事后体检——结构病灶只能靠重构方案追着修(决策 D22)。

### 新增

- **`ddd-review.mjs --assess` 功能级适配判定**:
  ```bash
  node scripts/ddd-review.mjs --assess --json --feature "<功能描述>" \
    --endpoints "a,b" --entities "Order,Payment"
  ```
  输出三类**确定性信号**——文本(状态机/不变式/聚合/限界上下文/权限租户 vs CRUD/展示层)、规模(端点+实体数量)、结构(既有代码是否已分层)——给出 `recommended` / `optional` / `not-needed` 建议与置信度。**只出信号不替用户拍板业务语义**,最终 verdict 由 AI 结合讨论判定。
- **`config.json` 新增 `ddd` 段**(`config-schema.json` 同步):`enabled`(当前在途功能是否按 DDD 实现)、`scope`、`verdict`、`assessed_at`、`synonyms`。**按功能判定,不是项目级开关**——同一项目里不同功能可各自决定;未开启时后续流程完全不变。
- **契约 1.2.0 → 1.3.0**:`/scripts/ddd-review` 新增 `assess`/`feature`/`endpoints`/`entities` 参数面,新增 `DddFitAssessment` schema;`decisions.md` 追加 D22。

### 变更(五处 DDD 偏好注入)

| 流程 | 注入内容 | 生效条件 |
|------|----------|----------|
| **ql-design** 主题3 数据模型 | 必做 `--assess` 判定;判定需要时追问**聚合边界 / 不变式 / 跨聚合协作方式 / 通用语言**四问,结论写入 `config.json` | 始终做判定 |
| **ql-build** worker 任务卡 | 四条实现约束:分层单向依赖、按聚合组织、跨聚合用事件或 ID、沿用既有通用语言 | `ddd.enabled=true` |
| **ql-review** 代码库一致性 | 四项检查:分层方向、聚合完整性、上下文边界、通用语言;违反分层/聚合记 critical,术语漂移记 non-critical,低置信度不阻断 | `ddd.enabled=true` |
| **ql-fix** 最小修复 | 三条结构约束:不破坏分层方向、不绕过聚合根、不新增同义词;违反者标"结构债" | `ddd.enabled=true` |
| **ql-replace** 独立评审 | 聚合边界防拆散专项——"两套模型并存"记 critical,不因测试全绿放行 | `ddd.enabled=true` |
| **ql-add** 定位步骤 | 定位后做 `--assess`;既有已分层则新功能默认沿用 DDD;定位结论须写明归属上下文/聚合 | 始终做判定 |
| **ql-doc** 章节渲染 | §三 数据模型后追加"领域模型"小节(上下文归属/聚合清单/不变式/跨聚合协作),只写实际存在结构 | `ddd.enabled=true` |

- **`ql-reviewer` 代理**:新增第 6 条纪律(DDD 一致性四项),明确"低置信度不阻断优先于结构洁癖"。
- **`ql-design` / `ql-build` SKILL**:同步判定流程与实现约束。

### 验证

- `ddd-review.mjs --self-test`:**33 项断言**(原 24 + 新增 9),覆盖判定正例(领域复杂 → recommended)、反例(纯 CRUD 单点 → not-needed)、空输入(低置信度不抛错)、缺 manifest 提示。
- 实测判定:状态机+不变式+聚合+多租户+5端点 → `recommended`(100/100);纯 CRUD 单点 → `not-needed`(0/100)。

## [0.28.0] - 2026-12-04

### 动态工作流真正接入 ZCode 工作流发现机制(add-009)

**背景:** 用户实测指出"用了工作流,但并没有真正与 ZCode 的工作流技能对接"。查证确认:ZCode 的动态工作流只扫描 `<project>/.zcode/workflows/` 与 `~/.zcode/workflows/`(官方 `dynamic-workflows` §16.5),**不扫描插件包 `templates/workflows/`**;`ListSavedWorkflows` 实测 `count=0`;官方 `diagnosing-plugins` 的清单字段只有 `commands/skills/hooks/mcpServers`,此前 `plugin.json` 里的 `workflows` 字段是记录但不执行的无效键(决策 D21)。

### 新增

- **`scripts/install-workflows.mjs` 重写为「全局 + 稳定入口」投放器**:
  - 默认投放 `~/.zcode/workflows/`(本机所有项目可见,项目仓库零污染),`--scope project` 保留为特殊场景;
  - 模板中的 `__QL_PLUGIN_ROOT__` 替换为**不含版本号**的稳定入口 `~/.zcode/qiling`,内含 `root.json`(真实插件根 + 版本)、`scripts/*.mjs` 转发器与 `manifest.json` 清单;
  - `--refresh`:插件升级后只重写 `root.json`,工作流文件无需改动;
  - `--check`:三重漂移检测(模板内容 / 插件版本 / 入口健康度);
  - `--remove`:只删清单登记项,用户自建工作流不受影响;
  - `--self-test`:临时目录端到端自测(7 套模板 × 全局/项目双作用域)。
  - 关键价值:插件从 marketplace 安装落在带版本号的 `…/<plugin>/<version>/`,直接烘焙路径会在升级后**静默失效**;稳定入口让升级变成一次 `--refresh`。
- **契约 1.1.0 → 1.2.0(32 → 33 端点)**:新增 `/scripts/install-workflows`(含 `scope`/`refresh`/`check`/`remove` 参数面)与 `WorkflowInstallSummary` schema;`decisions.md` 追加 D21。
- **npm scripts**:`workflows:install`(全局)/ `workflows:refresh` / `workflows:check` / `workflows:remove` / `workflows:install:project` / `workflows:test`。

### 修复

- **模板元数据非法键**:7 套 `.dwf.ts` 的 `/* zcode-workflow` 块移除 `name:` 键——工作流名由**文件名**决定,宿主实测报 `invalid_metadata: Unrecognized key: "name"`,移除后 7 套全部正常出现在工作流列表。
- **`plugin.json` 无效字段**:ZCode 不识别的 `workflows` 字段改名 `qilingLoopDocs`(器灵循环文档目录,不参与宿主发现),避免后续维护者误判"已接入工作流发现机制"。
- **参数默认值可读性**:投放时同步替换 `args.*.default` 中的 `__QL_PLUGIN_ROOT__`,工作流列表不再显示原始占位符。

### 验证

- `ListSavedWorkflows` 实测:`count=7`,七套(`ql-build`/`ql-deliver`/`ql-add`/`ql-replace`/`ql-fix`/`ql-scan`/`ql-ddd`)全部可见,参数默认值正确指向 `~/.zcode/qiling/scripts/*.mjs`。
- 转发器在项目外目录(如 `/tmp`)实测可正确定位插件脚本并透传退出码——目标项目无需自带 `scripts/`。
- 全套 15 项自检全绿;`validate.mjs` 新增断言:投放器机制口径、`plugin.json` 禁 `workflows` 字段、模板元数据禁 `name:` 键。

## [0.27.0] - 2026-12-04

### DDD 结构审阅(add-008)

**背景:** 用户希望器灵能帮助管理 DDD 项目结构。`/ql-scan` 已产出模块职责与依赖边的结构化清单(`manifest.json`),是 DDD 审阅的天然输入;复用比重新解析成本低一个数量级,且四维度中三项可纯确定性判定,符合"确定性脚本兜底 + AI 判断"的分工纪律(决策 D20)。

### 新增

- **独立命令 `/ql-ddd`(DDD 结构审阅)**:`commands/ql-ddd.md` + `workflows/ddd.md` + `skills/ql-ddd/SKILL.md` + `templates/workflows/ql-ddd.dwf.ts`(ZCode Dynamic Workflow 模板,含阶段图与评分看板)。
- **零依赖 `scripts/ddd-review.mjs`**:消费 `.qiling/scan/manifest.json`,做四维度确定性检测——
  - `boundaries` 限界上下文边界:技术层命名分包、上帝模块(出度+入度双高)、伪共享内核(通用命名被多模块依赖)、模块职责文本重叠(Jaccard ≥ 0.5);
  - `layering` 分层与依赖方向:domain/application/infrastructure 分层识别、反向依赖、循环依赖(图 DFS 找环);
  - `tactical` 战术建模要素:词法识别聚合根/值对象/领域服务/仓储/领域事件,检出贫血领域模型;
  - `ubiquitous` 通用语言一致性:内置同义词组术语漂移、命名风格混用。
  每维度 100 分起扣(critical −20~25 / warning −8~12 / info −3~4),综合分为均分,等级 ≥85=A、≥70=B、≥55=C、否则 D。产出 `ddd-report.json`(机读)+ `chapter-NN-ddd-audit.md`(人读审阅章,可进文档面板);`unverified` 显式列出无法确定性判定的项。自测 24 项断言。
- **AI 重构方案**:基于报告生成 `.qiling/scan/ddd-refactor-plan.md`(现状病灶 → 目标结构 → 分步任务清单 → 复核方式),每条建议必须可追溯到具体 finding;**只诊断建议,不改任何业务代码**,落地走 `/ql-add` 或 `/ql-replace`;可选 `ql-reviewer` 独立复核。
- **自定义同义词组**:`.qiling/planning/config.json` 的 `ddd.synonyms` 可扩展内置词表,覆盖行业术语。
- **契约 1.0.0 → 1.1.0(30 → 32 端点)**:新增 `/commands/ql-ddd`(含 `dimensions` / `no-plan` 查询参数)与 `/scripts/ddd-review`,`DddReviewSummary` schema 增加 `findings` / `unverified` 字段供工作流直接消费;`decisions.md` 追加 D20。
- **npm scripts**:`ddd` / `ddd:test`。

### 修复

- **审阅章反复累积**:`ddd-review.mjs` 首版每次审阅都新建一章(测试残留过 chapter-16/17),改为复用已有 `ddd-audit` 章原地覆写,并补自测断言。
- **审阅章骨架漂移**:首版章节骨架不满足 `docsmap --check` 的最小骨架(导学 / 是什么 / 快速上手 / 使用说明 / 小结 / 附录 A / 附录 C),审阅一落盘就让文档树报"缺骨架节";已按最小骨架重写。
- **上帝模块误报**:首版阈值过松(出度 ≥ max(3, 模块数×0.5) 且入度 ≥ 2),把本仓库 `scripts` 模块误判为 critical;收紧为出度 ≥ max(4, ceil(模块数×0.6)) 且入度 ≥ 3 后误报消除(本仓库 90/100,A 级,1 条 info)。
- **安装器模板计数硬编码**:`install-workflows.mjs` 自测写死"6 套",新增 `ql-ddd.dwf.ts` 后失效;改为按 `templates/workflows/` 实际内容动态计数。

### 变更

- `validate.mjs` 期望命令扩至 12 个、必需工作流扩至 14 个、`.dwf.ts` 静态校验清单扩至 7 套、新增 `scripts/ddd-review.mjs` 存在性断言。
- `scripts/agents.mjs` 触发表新增「DDD 结构体检 / 限界上下文与分层」场景。
- README / docs/ARCHITECTURE.md 目录树与计数同步(命令 12 / 工作流 14 / 模板 7 套 .dwf.ts)。
- 文档树新增第 15 章 `ql-ddd · DDD 结构审阅`(功能章)与第 16 章(本仓库实盘审阅快照)。

## [0.26.0] - 2026-12-03

### 跨语言扫描、构建评审极速化、标杆能力吸收与 ZCode Dynamic Workflow 全面适配(replace-001 + add-004 ~ add-007)

**背景:** 围绕三个核心目标完成一轮集中演进:(1) 打破 `ql-scan` 仅限 Node.js 的生态边界;(2) 解决实测中 `ql-build` 开工前探索与完工后评审耗时极长的痛点;(3) 综合调研 OMO / OMC / SuperPowers / Spec(Spec-Kit & OpenSpec) / GSDCore 并将核心工程能力与 ZCode Dynamic Workflow 深度内化到器灵零依赖体系中。

### 新增

- **跨语言通用项目解析两段式架构(replace-001,D12)**:`/ql-scan` 升级为「阶段 A:AI 跨语言通读拆解 `.qiling/scan/manifest.json` → 阶段 B:`scripts/docsmap.mjs --manifest` 确定性 Schema 校验 + 实盘 `file:line` 证据门控 + 渲染文档树与密钥扫描」;旧静态正则扫描降级为无 manifest 时的 deprecated 兜底。
- **构建前确定性预编译 `scripts/build-prep.mjs`(add-005 & add-006,D14 / D16)**:零依赖纯 Node ESM 一次性解析 `openapi.yaml`、`event-flow.md`、`decisions.md`、`constitution.md`、`package.json` 与 `.qiling/scan/manifest.json`,百毫秒级产出 `plan.json`(覆盖矩阵/共享接口/Kahn 拓扑波次/同形 LIGHT 批处理候选/验证脚本/基线判定)与单任务切片 `briefs/<task-id>.md`;内置 **Safe Resume Gate**(比对 git 提交与波次报告防崩溃后重复派发)、**孤儿 Worktree 自动清扫**(`--reap-orphans`)与 **429/限流失败分类器**(`classifyFailure` / `--classify-error`)。npm scripts:`build:prep` / `build:prep:test`(20 项断言)。
- **评审前确定性预打包与静态预检 `scripts/review-pack.mjs`(add-005,D14)**:自动过滤锁文件/构建产物/规划中间报告,打包 `commits` + `--stat` + `git diff -U8` 为单文件 `review-package.md`;前置完成 S3(空 catch)/S7(占位残留,智能排除 HTML/CSS `placeholder` 误报)/硬编码密钥/类型逃逸静态预检;校验 `verification.md` 的 `verified_at_commit` 相对 `HEAD` 新鲜度(`FRESH/STALE/MISSING`);支持 `quick / standard / deep` 三档自动定档(安全与核心架构路径强制升档 `deep`)及 `FIX_BASE..HEAD` 增量复审包。npm scripts:`review:pack` / `review:pack:test`(13 项断言)。
- **爆炸半径两跳影响面分析 `scripts/blast-radius.mjs`(add-006,D16)**:零依赖跨语言源码两跳扫描(沿导出/re-export 多追一跳),将受影响文件分级为 `certain / likely / unlikely` 并输出 `unverified` 验证清单;接入 `/ql-replace`(步骤 0 必做)与 `/ql-fix`(公共符号/跨文件修复前预估)。npm scripts:`blast` / `blast:test`(11 项断言)。
- **增量规格草案与归并引擎 `scripts/change-delta.mjs`(add-006,D17)**:在 `.qiling/planning/changes/<id>/` 隔离管理多任务在途变更(`meta.json` + `proposal.md` + `delta.yaml`),提供 `create / list / preview / archive` 四命令,支持跨变更路径冲突检测、2 分钟审阅与 `/ql-deliver` 交付时确定性归并进主 `openapi.yaml`(自动版本递增、`removed_paths` 强制 major、备份原契约并移入 `changes/archive/`)。npm scripts:`change` / `change:test`(16 项断言)。
- **讨论期可视化伴侣与在途变更视图(add-006,D15)**:升级 `mcp/server.mjs` 与 `ui/src/panel.js` / `panel.css`(重构建 `ui/panel.html`),`ql_design_panel` 新增可选 `tab` 参数并解析 `design-draft.md` 与 `changes/`,面板新增「讨论伴侣」「在途变更」标签页及 3s 内容指纹自动刷新开关;`/ql-design` 建立按题分流规则(文字留终端,架构/状态机/方案对比推面板看图拍板)。
- **ZCode Dynamic Workflow 全链路 6 套工作流模板(add-004 & add-007,D13 / D18)**:内置 `templates/workflows/{ql-scan,ql-build,ql-deliver,ql-add,ql-replace,ql-fix}.dwf.ts` 六套模板,全部严格对齐官方 `dynamic-workflows` Facade(§16.2/§16.3),并在对应 6 个 `SKILL.md` 声明 `CreateWorkflow` 跨项目绝对路径传参联动;`scripts/validate.mjs` 新增 9 项 `.dwf.ts` 静态编译规则门控。

### 改进

- **`/ql-build` 探索与评审全链路提速(D14)**:移除 `skills/ql-build` 全局 `effort: max`;新增 `--single-pass`(棕地默认单阶段直填,跳过独立骨架往返)与 `--review-depth=quick|standard|deep`;取消第三次验证协调器冷启动,改为同一 `HEAD` 单次新鲜验证;worker 严禁全量 `cat openapi.yaml`,改为 1 次 `Read` 读 `briefs/*.md` + Read 预算约束;评审者 1 次读包 + 禁全仓爬虫 + FRESH 绿灯禁重跑 + 置信度分级与批准偏置 + 单 Fixer 批修 + 增量复审包;`templates/config.json` 与 `config-schema.json` 同步 `brownfield_single_pass`、`review_depth`、`batch_same_shape` 并调优默认 `inline_threshold: 3`。
- **`/ql-next` 与 `/ql-deliver` 联动增强**:`/ql-next` 盘点在途 `changes/` 冲突与孤儿 worktree 清扫指引;`/ql-deliver` 交付前衔接 `change-delta.mjs` 归并归档。

### 契约与决策

- 契约 `openapi.yaml`:`0.19.0` → **`0.24.0`**(30 → **34 端点**,16 Schema):新增 `/scripts/build-prep`、`/scripts/review-pack`、`/scripts/blast-radius`、`/scripts/change-delta` 及对应 Summary Schema,增强 `/commands/ql-build` 与 `/mcp-tools/ql_design_panel`。
- 决策账本 `decisions.md`:append-only 追加 **D12 ~ D18**(共 18 条 active)。

### 验证

- `npm run validate` 0 错误 / 0 警告(含 6 套 `.dwf.ts` 9 项编译规则静态门控与五处版本 0.26.0 一致性)
- 四套新脚本自测全绿:`build:prep:test`(20/20)、`review:pack:test`(13/13)、`blast:test`(11/11)、`change:test`(16/16)
- `npm run verify:ui` 38/38 全绿(含 `ql_design_panel({ tab: "draft" })` 与 `draftDiagrams / activeChanges` 断言)
- `npm run verify:flow`(25/25)、`verify:schema`、`chapter:render`(10/10)、`docsmap:check`、`docsmap:test`(9/9)、`migrate:test`(22/22)、`agents:test`(21/21) 与 `node scripts/agents.mjs --check` 零漂移全绿

## [0.25.1] - 2026-11-02

### 修复轮:发版自检链、宪法 C7 口径、文档漂移与构建安全网(fix-001)

**背景:** 对照同类项目(spec-kit / OpenSpec / BMAD-METHOD / GSD)做差距调研时,对本仓跑全套自检与只读排查,确认 13 处错误/漂移/风险;本轮修复其中错误级与测试有效性级项,设计级改进(契约 linter、多任务在途管理、hooks 自动化等)留作后续 add。

### 修复

- **发版自检链永不绿**:`npm run docsmap` 在文档树已存在的本仓被守卫拦截(exit 1),却被 CHANGELOG 0.25.0 与发版检查单列为"发版全套"必跑项。新增 `--check` 模式与 `npm run docsmap:check`:只读漂移检测(索引目录与 chapters/ 双向一致、章节 frontmatter 完整、骨架按章型分型、密钥扫描),干净 exit 0;裸 docsmap 保持生成器语义不变。发版检查单 §三 同步为 docsmap:check。首跑即抓到真实漂移:交付章与"正文五章"骨架分叉(见"已知未处理")。
- **宪法 C7 按字面不可满足(1.0.0 → 1.1.0)**:原"五处"名单含 README 与 RELEASE-CHECKLIST,但两文件全文无裸版本号,"README 同步版本号"无从落地,且与 validate 断言 12 实际断言名单不一致。按执行口径修正为 package.json / marketplace.json / .zcode-plugin 三清单;C8 旧路径 `.planning/` 同步修正为 `.qiling/planning/`。
- **`.qiling/` 工件未纳入版本控制**:C8"契约与决策永不触碰"的保护对象(openapi.yaml / decisions.md / constitution.md / 文档树)此前被 .gitignore 整目录忽略,无版本历史,误删即失。现纳入版本控制(仅忽略 planning-backups 与 build/add/bugfix 报告目录)。
- **verify:flow 自证式测试**:20 项断言全程只读写沙盒内自产字符串,从不读真实工作流文件——文件损坏也全绿。补"插件仓真实文件存在性"断言组(workflows / templates / agents / skills 全部存在且非空 + 版本号单一来源断言);删除死导入 execSync。
- **版本硬编码 0.18.0**:flow-verify.mjs 与 chapter-render.mjs 演示夹具写死旧版本,违反 docsmap 自立的"版本号单一来源 package.json"纪律。改从 package.json 读取。
- **migrate 双布局并存静默忽略**:`.qiling/planning/` 与旧 `.planning/` 同在时旧目录不迁移也无提示。现显式警告并给出处置建议。
- **jsonschema-check integer 放行浮点**:`2.5` 会被当作 integer 通过。改用 `Number.isInteger`。
- **validate.mjs 两处未包裹的 readFileSync**:工作流/命令文件不可读时整脚本以未捕获异常栈退出而非走错误清单。改为记入错误清单并 continue。
- **文档漂移**:README skills 清单补 ql-replace(列 10 实 11);README 与 ARCHITECTURE 的 GSD 差异表计数过时(命令 9/5、工作流 10/6,三套数字并存)统一为实际值(命令 11 + 4 旧名别名 / 工作流 13);README docs/ 树补 5 个已存在文件;"教科书式项目书"机制行与 docsmap 索引模板的"每章正文五章"改为双章型如实描述(起步章五章 / 交付章功能章制)。

### 新增

- **波次间绿基线门(GSD 式安全网)**:协调器在每个波次合并后、下一波派发前跑存量验证(package.json 的 test/typecheck/lint 存在即跑)——红灯禁止派发下一波,续接原 worker 修复至绿;无验证脚本记 N/A 放行。落点:agents/ql-builder-coordinator.md 步骤 6 + workflows/build-skeleton.md / build-fill.md 任务卡。"绿基线"从轮末终门变为波次之间的门,回归在合并当下暴露而非构建收尾。

### 已知未处理(留档)

- ql-doc 交付章实际结构(是什么/快速上手/使用说明/工作原理/设计取舍/实战案例 + 掌握自检)与设计文档"正文五章"的规格分歧:涉及交付章应该长什么样的设计决策,本轮只修生成器模板与 README 表述为双章型,规格对齐留作单独一轮处理。
- `docs/器灵项目文档.md`(未跟踪草稿,模板 v2 试点)内含旧 C7 口径:去留待定,未提交、未修改。

### 验证

- `npm run validate` 0 错误(1 警告:ql-build 依赖 ql-deliver,既有预期项)
- `npm run verify:flow` **25/25**(原 20 项 + 真实文件断言 5 项:workflows 13 / templates 15 / agents 4 / skills 11 全部存在非空 + 版本号单一来源)
- `npm run verify:schema`、`npm run migrate:test` 22/22、`npm run agents:test` 21/21、`npm run chapter:render`、`npm run verify:ui` 全绿
- `npm run docsmap:check` 无漂移(14 章按章型分型后全过;首跑曾抓到 12 处骨架分叉,即上文留档项)
- `node scripts/agents.mjs --check` 管理块零漂移(重渲染含新 script docsmap:check 与 STATE 快照)
- 五处版本号 0.25.1 一致(validate 断言 12 实测);CHANGELOG 顶部 = package.json

## [0.25.0] - 2026-10-11

### AGENTS.md 全局管控生成:未敲命令的会话也走器灵流程(add-003)

**背景:** 用户经 /ql-add 指出关键缺失:器灵的管控全靠用户主动敲 /ql- 命令触发——直接对会话说"修个 bug"的会话不知道路由纪律、不知道宪法红线,全局管控存在旁路。要求调研参考项目的 AGENTS.md 生成方式,完成器灵自己的生成功能。

**调研与取舍(D11):** 参考 [agents.md 官方标准](https://agents.md)(根目录 Markdown、活文档、精简)、ZCode /init(宿主原生读根目录 AGENTS.md,零适配)、Claude Code /init(≤200 行、只写代理推不出来的东西、社区警示"自动生成易臃肿需人工策展")、repo-ready 等证据驱动生成器。**采用"确定性管理块 + AI 手写区"两层**——通用 init 的产物是项目说明书,器灵的差异化价值是管控路由。

**新能力:**

- **`/ql-init` 命令**(三件套:commands/ql-init.md + workflows/init.md + skills/ql-init):环境确认 → 手写区智能层(仅首次生成时 AI 补一段简短项目概述,已有内容一个字不动)→ 确定性渲染 → `--check` 校验收尾;`--check` 参数只测漂移不修改
- **`scripts/agents.mjs` 确定性渲染器**(npm scripts `agents` / `agents:test`):从宪法(C 原则标题)、契约(info.version + 端点数)、STATE(status/phase/last_activity 折叠多行)、章节索引(章数/篇数)、目标 package.json(scripts 清单)提取事实,渲染 `<!-- ql:managed:start/end -->` 管理块合并进 `<root>/AGENTS.md`;缺件显式"未检出"禁止编造;幂等(内容未变不落盘);CLI:`--root/--check/--dry-run/--out/--self-test`
- **管理块内容:** 按场景选命令触发表(11 场景覆盖全部 11 个核心命令)、宪法铁律速览、契约与决策纪律、STATE 当前位置快照、npm scripts 清单——宿主每轮会话自动注入,全局管控生效
- **触发表自检:** 渲染前断言触发表与插件 commands/ 实际清单双向一致(引用不存在的命令报错、漏列新命令报错;4 个旧别名豁免)——命令改名/新增后 AGENTS.md 不会静默指向过期
- **手写区保护:** 三种路径全覆盖——不存在(生成引导头+管理块)/ 已有管理块(只替换管理块,块外原样)/ 已有文件无管理块(末尾追加,原内容在前);`--check` 重渲染比对,漂移退出码 1

**契约:** 28 → **30 端点**(+`/commands/ql-init`、`/scripts/agents`),契约版本 0.18.0 → **0.19.0**(仅新增,minor);新增 `AgentsSummary` schema;event-flow.md 新增场景 5(AGENTS.md 生成时序图)与事件 `agents.synced`;decisions.md 追加 D11; Clarifications 登记 add-003。

**章节:** 新建第 14 章「ql-init · AGENTS.md 全局管控」(第四篇 · 支撑技能);索引目录与参考汇总联动。

**Dogfooding:** 本仓自身实跑 `/ql-init` 链路:AGENTS.md 已生成(管理块 + 手写区项目概述)。评审抓出首轮生成时机错误(在版本/章节/STATE 变更前渲染 → 交付态即漂移)——修复后按"**渲染是本轮所有工件变更之后的末步**"纪律重渲染,`--check` 退出 0。

**独立评审(ql-reviewer 子代理,全新上下文):** round 1 给出 critical ×2 + major ×1 + minor ×8(结论一契约合规 rejected / 结论二正确性 rejected / 结论三一致性 approved-with-comments):C-1 交付态即漂移(渲染时机)、C-2 管理块含生成日期(与 `--check` 字节比对互斥:跨日永久误报、幂等失效,契约与实现同步修订——日期移出管理块、`--check` 参数补进契约、409 删除、退出码 2 语义补记)、M-1 STATE 未更新。全部修复后 round 2 复审受影响区域通过。

**验证:** `npm run agents:test` 21/21 断言(含跨日不漂移、真实替换路径、标记损坏显式报错三项评审驱动新增);全套自检(validate 0 错误 / flow 20 / schema / chapter / migrate 22/22 / docsmap);本仓 `agents.mjs --check` 退出 0(STATE/契约/章节全部就位后的末步渲染);版本五处 0.25.0。

## [0.24.0] - 2026-10-11

### 可视化文档面板:文档功能随插件 UI 能力进化(add-002)

**背景:** 用户经 /ql-add 提出:插件已支持 UI(0.22.0 契约面板),文档应同步进化为"可视化文档"——先调研 GitHub 上的可视化文档项目作参考,再完成更精美、更详细的文档呈现。

**调研与取舍(D10):** 参考 Starlight/VitePress(三栏布局 + 章节树 + 本页目录随滚动高亮)、Scalar/Redoc standalone(单文件模式 + 方法徽章)、docsify(运行时渲染,与数据资源架构同构)。**markdown 渲染采用自写轻量渲染器**而非 vendored marked——文档树实际用到的 markdown 子集小(标题/段落/表格/列表/代码块/行内代码/粗斜体/引用/链接/受限 `<details>`,HTML 注释跳过),自写渲染器输出全部走安全文本路径(零 XSS 面)、不引入第三个 vendored 库(延续零 npm 运行时依赖红线);mermaid 块直接复用既有 vendored mermaid 11.12.0。

**新能力(docs surface,与 0.22.0 契约面板同架构):**

- **MCP 工具**:`ql_docs_panel`(带 `_meta.ui.resourceUri = ui://qiling/docs.html` + `surface: docs`,模型调用即打开面板,返回概要:项目名/章节数/篇目数/mermaid 块数)与 `ql_docs_data`(visibility `[model, app]`,兜底数据通道;数据超 64KiB 自动瘦身正文并在 errors 注明,完整正文只走资源读取)
- **数据层**(mcp/server.mjs):`buildDocsData` 从工作区 `.qiling/docs/`(兼容 `docs/`)现算——README.md 索引解析(篇目章节树:**加粗** 行 = 篇名,./chapters/*.md 链接 = 章条目)、各章 frontmatter 宽容解析 + 正文 markdown + 标题树(跳过代码块,全局编号供 TOC/锚点/滚动高亮三方对齐)+ 统计(表格/代码块/mermaid/行数)
- **面板页面**(ui/docs.template.html + ui/src/{docs.js,docs.css},vanilla JS):三栏布局——左侧篇目章节树(标题搜索 + 章节状态标记)、中部 markdown 正文渲染、右侧本页目录(l2/l3,随滚动高亮当前节);章内链接跳转、mermaid 直渲(失败回退源码)、章节元信息 chips(功能域/版本/状态/统计/生成日期);跟随宿主明暗主题;非宿主环境回退 docs-data.json
- **manifest**:`ui.surfaces` 增 `id: docs`(器灵文档面板,availability session);服务端头注释与面板标题同步
- **构建**:`build-panel.mjs` 多模板化(panel + docs 两个目标,占位符残留检查),`--docs-data` 产出浏览器调试副本;`ui-smoke.mjs` 冒烟扩至 35 项断言;`validate.mjs` 第 11 节新增 docs surface 一致性断言
- **markdown 源文件不动,可视化增值全在面板层**(增量构建纪律);docsmap 生成器的模板增强列为后续建议

**契约:** 26 → **28 端点**(+`/mcp-tools/ql_docs_panel`、`/mcp-tools/ql_docs_data`),契约版本 0.17.0 → **0.18.0**(仅新增,minor);新增 `DocsSummary` schema;mcp-tools tag 描述更新;event-flow.md 新增场景 4(文档面板数据流时序图);decisions.md 追加 D10(可视化文档面板与渲染器取舍)。契约新增两项过程发现:JS 正则 `\b` 在中文标题后不成立(中文非 \w)、`/m` 模式下 lookahead `$` 匹配任意行尾导致目录段提前截断——均以行级匹配 + `(?![\s\S])` 修复,附冒烟回归。

**章节:** 新建第 13 章「可视化面板」(第五篇),统一收录 0.22.0 契约面板(补欠章遗留)与本轮文档面板;索引目录与总章节数联动。

**验证:** 全套自检绿(build:ui 两面板 / verify:ui 35 项 / validate / flow / schema / migrate 22 项)+ 独立评审(见下);版本五处 0.24.0。

## [0.23.0] - 2026-10-10

### 功能替换技能 /ql-replace(第三条旁路)+ 契约漂移补录(add-001)

**背景:** 用户经 /ql-add 提出:开发中功能需求前后有差异,需要一个"针对性替换某个功能"的技能。既有入口缺位:/ql-add 只追加(端点只增不减),/ql-fix 只修缺陷(契约不变)——"换掉旧能力"没有门控入口,容易变成"加新的、旧的不管",契约与文档双双漂移。

**新能力(/ql-replace,命令 + 技能 + 工作流三件套):**

- **语义 = 置换**:新端点上线 + 旧端点显式处置,与 add(追加)/fix(缺陷)划界;行为不变的内部重组(重构)明确排除在外(重构技能仍暂缓)
- **替换策略门**:默认 `deprecated` 过渡(旧端点标 deprecated + 指向替代物,契约 minor,沿用 legacy-aliases 惯例);`remove` 立即移除须用户显式确认(契约 major,呈现调用方清单后确认)
- **调用方引用面(替换特有)**:定位阶段强制盘点旧功能的全部引用(workflows/skills/commands/agents/代码/测试),作为调用方改写与验收依据
- **同批纪律**:新端点实现 + 旧端点处置 + 调用方改写同一批次;旧测试随替换改写,禁止新旧双跑绿灯
- **旧痕迹残留专项**(评审必查):孤儿引用、文档残留、测试残留、deprecated 指向正确性
- 章节同步遵循功能章节制:正文改写为最新态,演进史附录留痕;报告落 `.qiling/planning/replace/NNN-<slug>.md`

**契约漂移补录(D9,spec-as-is 自愈):** 0.22.0 UI Plugin 轮在流程外实施,新增能力未走契约门。本轮一并补录:`build:ui`/`verify:ui`/`migrate:test` 三脚本(此前漏录)与 `ql_design_panel`/`ql_panel_data` 两 MCP 工具(新 tag `mcp-tools`,转译表新增 `/mcp-tools/<名>` 语义),新增 `PanelSummary` schema。契约 20 → 26 端点,契约版本 0.16.0 → **0.17.0**(仅新增,minor)。decisions.md 追加 D7(替换技能定位)/D8(替换策略默认)/D9(漂移补录);event-flow.md 新增场景 3(ql-replace 时序图)。

**配套:** validate.mjs expectedCommands +ql-replace(命令/技能一致性断言随之覆盖);README/ARCHITECTURE 旁路清单、目录树、工作流计数(11→12)同步;版本五处 0.23.0。

**验证:** 全套自检(validate / flow / schema / migrate / build:ui / verify:ui)+ 独立评审(见下)。

## [0.22.0] - 2026-10-10

### 契约/流程图交互面板:UI Plugin 能力落地(ZCode v3.15.1)

**背景:** ZCode 桌面端 v3.15.1 开放 UI Plugin(插件级交互页面,MCP Apps 协议)。器灵此前是纯 content 插件(skills/commands/agents/workflows/templates),ql-design 产出的 openapi.yaml 与 event-flow.md 只能以文本形式阅读。本轮给插件补上 MCP 组件,把"契约 + 流程图"变成宿主内可交互的面板。

**新能力(mcp/ + ui/ 两个新组件目录):**

- **MCP stdio 服务**(`mcp/server.mjs`,零依赖 Node):注册 `ui://qiling/panel.html` 资源(`text/html;profile=mcp-app`,单文件内联面板)与 `ql://panel/data.json` 数据资源(每次读取从工作区磁盘现算);两个工具:`ql_design_panel`(带 `_meta.ui.resourceUri` + `surface: design`,模型调用即打开面板,返回概要)与 `ql_panel_data`(visibility `[model, app]`,资源读取不可用时的兜底数据通道)
- **数据解析**:js-yaml(4.1.0,vendored)解析 openapi.yaml(info/servers/tags/paths/operations/components);event-flow.md 提取全部 ```mermaid 代码块(标题取上方最近标题行);STATE.md frontmatter 宽容解析(status/current_phase 等七个字段);工件定位 `.qiling/planning/` 优先、兼容旧 `.planning/` 布局
- **面板页面**(`ui/panel.template.html` + `ui/src/{panel.js,panel.css}`,vanilla JS):三页签——契约(tag 分组 + 搜索 + 方法徽标 + deprecated 标记,端点展开参数表/请求体/响应,`$ref` 点击跳转)、流程图(mermaid 11.12.0 vendored 全量内联渲染,失败回退源码展示,查看源码开关)、Schemas(全量 components.schemas 树形展开 + 搜索);跟随宿主明暗主题;非宿主环境(浏览器直开)回退 `panel-data.json` 并显示引导
- **manifest**:`.zcode-plugin/plugin.json` 新增 `mcpServers["qiling-ui"]`(`${ZCODE_PLUGIN_ROOT}` 定位服务、`${ZCODE_PROJECT_DIR}` 作工作区根)与 `ui.surfaces[id=design]`(availability `session`,侧栏可手动打开「器灵契约面板」)

**工作流与文档:** ql-design SKILL.md 产出节提示可调用 `ql_design_panel` 向用户展示;validate.mjs 新增 UI 组件检查(mcp/ui 文件存在、manifest 字段一致、占位符无残留、禁用 `${CLAUDE_PLUGIN_ROOT}`);新增 `npm run build:ui`(模板组装单文件面板)与 `npm run verify:ui`(真起服务端走 MCP 握手→工具→资源 20 项断言)。

**边界:** UI Plugin 仅 ZCode Desktop 本地工作区支持(Web/移动/远程不渲染面板,工具仍可用);面板为只读展示,不改契约文件;HTML 资源上限 16 MiB,当前面板约 2.7 MiB(mermaid 全量内联)。

**验证:** verify:ui 20/20(对本仓库 .qiling/planning 样本:20 端点/3 流程图/status=reviewed);浏览器实测(静态服务直开面板):契约视图分组与详情展开、$ref 解析树、枚举渲染、3 张 sequenceDiagram SVG 全部正确渲染、Schemas 页签 9 个 schema 树形展开;validate 0 错误。

## [0.21.0] - 2026-10-06

### 功能域发现与分章:扫描器按功能单元自动建章(回应"为什么只有一个章节")

**背景:** 用户对 VSCodeUEHelper 跑 `/ql-doc` 后仍只有一章,指出该插件明明有编译/clangd UE 支持/clangd proxy/控制面板/MCP 等多个功能模块——"是不是没有合理的功能模块划分功能"。诊断确认:①`/ql-scan` 机制上只生成起步章;②`/ql-doc` 的功能章节制把划分留给 AI 临场判断,工作流无强制步骤与信号输入;③功能域信号(目录/命令前缀/契约 tags)一直存在但无人消费。

**新能力(docsmap.mjs,断言 11 → 12 条):**

- **功能域发现**(步骤 4.8),信号优先级:①`features.json` 清单声明(feature/title/part/description/include[]/exclude[],顺序即归属优先级)②源码功能目录启发式(`src/` 顶层,排除 core/utils/types/i18n 等基础设施词,标注推断)
- **按域分章**(步骤 6.5):起步章之后每个功能域一章(`chapter-NN-<feature>.md`):该域能力入口表(带 `文件:行号` 证据)+ 归属文件清单 + 教科书骨架(manual 五处);重扫按 `feature` 定位既有章更新(manual 保留)
- **提取器持久化**:项目根 `patterns.json` 默认读取(与 `--patterns` 等效)——项目的一次性提取配置变成可复用资产
- **auto 段刷新**:manual 块内 `<!-- auto:BEGIN -->…<!-- auto:END -->` 是机器数据行(计数/清单),重扫随新稿刷新;块内其余人工内容原样保留——修掉"初稿数据被 manual 保护钉住过期"的隐患
- 断言 12:功能域章存在时逐章校验(feature 字段匹配清单、≥1KB)

**工作流与技能同步:** `workflows/doc.md` 新增强制**步骤 0"功能域划分(先划域再落章)"**(信号收集 → 候选用户确认 → 落章);`skills/ql-scan`、`templates/chapter.md` 同步 feature 语义。

**首个真实样本:VSCodeUEHelper 六章**(用户拍板的五域划分,经 `features.json` 声明):

```
第一篇 认识项目:01 起步总览
第二篇 构建与项目:02 UBT 构建与项目命令(27 条命令入口)
第三篇 IntelliSense:03 clangd Proxy 代理 · 04 clangd 的 UE 支持
第四篇 界面:05 控制面板与用户界面
第五篇 AI 集成:06 MCP AI 工具集成(9 个 ue_* 工具)
```

37 条能力条目全部归属到域并带证据;`features.json`/`patterns.json` 落在 UEHelper 项目根(可入库复用)。

**验证:** 本仓库(无清单无 src,单章模式)16 通过;UEHelper 16 通过 0 错误(断言 12 5/5 合规);全套自检全绿(docsmap 12 断言 / chapter:render 10/10 / verify:flow 20/20 / migrate:test 22/22 / validate 0 错误)。

## [0.20.1] - 2026-10-06

### 迁移引擎:M7 功能章节制提示 + 修复版本门吞提示

**背景:** 用户确认 0.20.0 已安装,问"update 技能会更新到新的文档树吗"。核查发现两个问题:

1. **M7 提示规则缺失**:0.20 的功能章节制(章节 `feature` 字段 + 演进史附录)对既有项目没有检测——0.18 教科书式章节升级到 0.20 后无任何提示。新增 `M7-feature-chapter-note`(reportOnly):章节文件存在但全部无 `feature:` 字段且首页为项目书 → 提示"由 /ql-doc 按功能域重组章节"。
2. **版本门吞提示(真缺口)**:0.19 引入"锚点自动推进"后,提示类规则的版本门(`锚点 >= since`)被锚点推进吞掉——真实案例:VSCodeUEHelper 锚点已被推进到 0.20.0,但章节仍无 feature 字段,M7 永不触发。修复:版本门改**严格大于**——锚点 == since 的窗口内持续提示,收敛由 detect 自行负责(如章节补上 feature 后 M7 不再命中),跨过下一版本后停止。

**验证:** migrate:test 22/20 → 22 条(新增 M7 检测 + feature 收敛两条);VSCodeUEHelper 真实验证:修复前"无需迁移"(提示被吞),修复后正确输出"1 项提示:由 /ql-doc 按功能域重组章节";全套自检全绿。

**回答用户之问:** 文档生成模式已进入插件(0.20.0 起模板/工作流含功能章节制,已安装);`/ql-update` 对文档树**只提示不代改**(生成物纪律),按提示由 `/ql-doc` 重组或 `/ql-scan --force` 重建。

## [0.20.0] - 2026-10-06

### 功能章节制:一章 = 一个功能单元,正文永远最新态 + 首个完整样本《器灵 · 项目书》

**背景:** 用户对教科书化后的文档仍不满意,质询"学习的成果是什么"。复盘结论:0.18.0 学到了"书的骨架"(前后件/教学外壳),但组织轴仍是"交付批次"(一章 = 一次交付快照),且正文只有参考没有"为什么"。经四项决策拍板(B 渐进发现 / 正文实时更新 + 演进史进附录 / 功能单元由项目功能决定 / 拿器灵做样本),落地**功能章节制**。

**机制变化(templates / workflows / skills 同步):**

- frontmatter 新增 `feature`(功能域 slug):**一章 = 一个功能单元**,划分由项目功能决定——插件 = 技能/命令,REST = 资源域,CLI = 子命令
- 交付触达某功能时,**更新该章正文为最新态**(五处 manual 块保留),不再追加新章;原"附录 B 与上一章节对比"升级为**功能演进史**(版本/日期/变更/证据,只增不清)——正文给现状,附录给历史,两层需求分开满足
- `/ql-doc` 工作流语义同步:定位 feature 章 → 重写正文 → 演进史顶部追加;`/ql-add` 更新章节语义同步

**首个完整样本:《器灵 · 项目书》11 章(.qiling/docs/):**

- 第一篇 认识项目:01 项目总览(scan 章)+ **02 核心概念**(循环/工件/证据链,新增)
- 第二篇 主线循环:**03 ql-design / 04 ql-build / 05 ql-deliver**
- 第三篇 旁路技能:**06 ql-fix / 07 ql-add**
- 第四篇 支撑技能:**08 ql-scan / 09 ql-doc / 10 ql-update / 11 ql-next**
- 每章 = 教科书骨架 + 真实汇编:§三 使用说明取自 SKILL/workflows 的参数与产物、§四 工作原理取自流程机制、**§五 原理与设计取舍汇编自 decisions.md(D1-D6)与 CHANGELOG 机制决策**、§六 实战案例全部真实(vscode-ue-helper 全链路、bugfix-001、M6 迁移等)、附录 B 演进史从 CHANGELOG 提取——补上"为什么"层且全程有据可依

**验证:** docsmap 11 断言全绿(索引四篇 11 章分组正确);migrate:test 20/20、chapter:render 10/10、verify:flow 20/20、validate 0 错误。

## [0.19.0] - 2026-09-28

### 结构统一:工作数据 .planning/ 整体迁入 .qiling/planning/(单一数据目录)

**背景:** 用户反馈工作目录分两部分(`.qiling/` 对外文档 + `.planning/` 工作数据)太散,应统一收纳。新布局:`.qiling/planning/`(工作数据,内部结构不变:STATE.md / config.json / context/ / build/ / bugfix/)+ `.qiling/planning-backups/`(迁移备份,原根级 `.planning-backups/` 同步迁入)——项目里只剩 `.qiling/` 一个器灵目录。

**迁移引擎(migrate.mjs):**

- 新增 **M6-planning-into-qiling** 规则(规则表最后执行:先让 M1~M5 在旧路径完成修改,再 `renameSync` 整体移动,零拷贝零丢失);apply 内同步切换 `ctx.paths`,保证迁移后锚点刷新写进新位置
- `buildContext` **双路径感知**:优先 `.qiling/planning/`,未迁移项目回退 `.planning/`;入口检查同样双路径——旧项目永远能进入迁移流程
- 旧根级 `.planning-backups/` 并入 `.qiling/planning-backups/`:目标已存在(本轮刚写过备份)时并入为 `legacy-root/` 子目录,不覆盖
- 自测 17 → 20 条断言(新增:目录迁移、旧备份并入、dry-run 不迁移;场景 1 造数改回旧布局端到端覆盖 M6)

**全仓配套:**

- 51 个文件约 290 处 `.planning/` 路径字面量批量替换(skills / commands / workflows / agents / templates / docs / README);相对链接单独修正(章节内 `../../.planning/...` → `../planning/...`);CHANGELOG 与 docs/ 两份历史评审报告按历史档案原则不改
- `capability.json` 的 `localConfigDir` 与 `destSubpath` → `.qiling/planning`(插件宿主定位配置目录的声明随之切换)
- `docsmap.mjs`:附录 C 关联文档链接改为 `../planning/STATE.md`(章节相对新路径);`IGNORE_DIRS` 保留 `.planning`(兼容未迁移项目)
- `rename.mjs` 跳过清单从 `.planning` 扩为 `.qiling` 整目录(改名工具不再触碰数据与生成物)

**真实迁移验证:** 本仓库与 VSCodeUEHelper 均已执行 `/ql-update` 迁移(dry-run → 实际):`.planning/` 消失、数据完整、备份落 `.qiling/planning-backups/`;两项目文档树重扫 11 断言全绿,附录 C 链接指向新路径。

**全套自检:** migrate:test 20/20、docsmap 11 断言、chapter:render 10/10、verify:flow 20/20、verify:schema 通过、validate 0 错误。

**引擎小修(同版补充):** "无需迁移"分支原只在锚点**缺失**时补写,工件已达标但锚点滞后(迁移由旧版引擎执行)时不推进——违背"留锚点"纪律。现改为:锚点与目标版本不一致即推进,幂等(二次执行报"项目已是最新")。本仓库与 VSCodeUEHelper 的锚点均已推进至 0.19.0。

## [0.18.1] - 2026-09-28

### 修复:点开头的 AI 工具状态目录吃光目录树截断额度,子目录 MD 全部不可见

**现象:** VSCodeUEHelper 项目 `/ql-scan` 后,目录树前 80 项被 `.omc/`、`.serena/`、`.specify/`、`.vscode-test/` 等工具状态目录灌满,`doc/*.md`、`src/AGENTS.md` 等真实项目内容全部被挤出截断线(观感:"无法索引子目录中的 MD 文件");且 11 条断言仍全绿,缺陷静默。

**根因:** `walk()` 只按 `IGNORE_DIRS` 黑名单过滤,点开头的工具/环境状态目录不在清单,字母序又排在最前——黑名单枚举不完备是结构问题。

**修复(最小):** 点开头目录**默认忽略**,白名单保留项目配置目录(`.github`/`.gitlab`/`.circleci`/`.vscode`);`.vscode-test`(测试沙箱生成物)加入 `IGNORE_DIRS` 黑名单。任何现在与未来的工具状态目录(`.omc`/`.serena`/`.claude`/`.cursor` 等)不再进项目结构树。

**验证:** fixture(90 个工具状态文件)修复前目录树 grep 项目内容计数 0 → 修复后 4 且工具目录 0;VSCodeUEHelper 真实重扫 scanned_entries 955 → 330,子目录 MD 全部可见;本仓库全套自检全绿(docsmap 11 断言 / chapter:render 10/10 / verify:flow 20/20 / migrate:test 17/17 / validate 0 错误)。详见 `.planning/bugfix/001-dot-dirs-swallow-tree-budget.md`。

## [0.18.0] - 2026-09-27

### 项目书教科书化:导学/小结教学外壳 + 前言/分篇目录/术语表

**背景:** 0.17.0 说明书化后用户进一步反馈:要"像书本一样章节构造,像教科书一样"。调研教科书教学设计(学习目标 → 正文 → 小结的章内骨架)与出版惯例(前言/目录/篇→章/附录/术语表的前后件结构)后,把 0.17.0 的说明书正文**保留为参考骨架**,外面套上教学外壳,并把全书组织升级为书本结构。

**章节结构(教学外壳 + 参考正文 + 留档附录):**

- **本章导学**(manual:syllabus):"本章你将学到"(真实能力计数)、前置章节、读法建议——教科书"章首学习目标"惯例;"先读小结再回看正文"写进读法
- **正文五章保留**:§一 是什么 / §二 快速上手 / §三 使用说明 / §四 配置与限制 / §五 故障排查
- **本章小结**(manual:summary):真实数据的要点回顾——教科书"章末小结"惯例
- **下一章**(manual:next):按学习路径指向下一章,不必等于交付顺序——教科书"延伸阅读"惯例
- frontmatter 新增 `part`(篇名):起步章固定"第一篇 · 认识项目";功能章由 /ql-doc 按知识域归篇,一篇可多章

**全书结构(首页 = 书的前件 + 后件):**

- **前言**:这本书讲什么 / 适合谁 / 怎么读(查用型读者直接进 §三)
- **目录**:按 `part` 分篇、按学习顺序排列的树状目录,取代扁平章节列表
- **参考汇总**保留;新增**术语表**(机器不臆造,由章节累积或人工补充)
- **关于本书**:原"关于本文档"折叠区改名,收拢生成方式/版本/新鲜度/严谨性约定

**配套同步:**

- `scripts/docsmap.mjs`:章节加教学外壳渲染、`part` 字段;索引重写为前言/分篇目录/术语表;断言 6 关键词更新(导学/小结)、断言 11 阈值 ≥4(五处 manual 块)
- `scripts/chapter-render.mjs` / `scripts/flow-verify.mjs`:演示与模拟同步书本骨架
- `scripts/migrate.mjs`:M5 提示规则扩展(0.17 说明书首页也视为旧结构,提示重扫)
- `templates/chapter.md`、`templates/chapter-index.md` 重写;`skills/ql-doc`、`skills/ql-scan`、`workflows/doc.md`、`workflows/scan.md` 同步;`docs/CHAPTER-ARCHITECTURE.md`、README 机制表更新
- 人工保护区扩为五处:syllabus / overview / quickstart / summary / next

**验证证据:**

- `npm run docsmap`(重扫本仓库):11 条断言全绿
- `npm run chapter:render`:10/10 通过(断言 8:书本骨架完整 + manual 5 对)
- `npm run verify:flow`:20/20 通过(章节含导学与小结、索引含分篇目录)
- `npm run migrate:test`:17/17 通过
- `npm run validate`:0 错误

**升级指引:** 与 0.17.0 相同——`/ql-update` 后 `/ql-scan --force` 重扫;manual 人工块(新增 syllabus/summary/next 三处)重扫自动保留。

## [0.17.0] - 2026-09-27

### 文档树说明书化重写(/ql-scan、/ql-doc 产出从"交付快照"变为"说明书")

**背景:** 用户反馈生成的文档"很奇怪",不像说明书。研究结论:旧结构是**交付快照 + 开发流水账**视角——章节 = 一次 ql 循环的快照、开头三分之一是流程元数据(章节摘要/扫描计数/基线 commit)、"未检出(Not detected)"等验证噪音直接印在正文、开发流程留档占据正文大节。参照 Diátaxis(参考与指南分离)、GB/T 8567-2006 用户手册(使用过程 + 出错处理)、README/quickstart 最佳实践(makeareadme、The Good Docs Project)重写为**说明书**视角。

**结构变化:**

- **章节文件 = 功能说明书**:正文五章面向使用者——§一 这个功能是什么、§二 快速上手(第一个可复制的成功路径)、§三 使用说明(API/命令参考,保留原有参数表 + 响应 + 示例的渲染质量)、§四 配置与限制、§五 故障排查(错误码 + 含义 + **怎么处理**);附录三章面向维护者与审计——附录 A 交付与开发留档(原"开发流程留档"整体降级)、附录 B 与上一章节对比、附录 C 数据来源与验证
- **索引 = 项目说明书首页**:`.qiling/docs/README.md` 重排为一句话定位 → 快速上手(真实检出命令)→ 功能与章节地图 → 参考汇总 → "关于本文档"折叠区(生成方式/版本/新鲜度/严谨性约定全部收拢,不再占首屏)
- **呈现纪律**:未检出项从正文挪到附录 C"未检出清单"(状态/原因/建议);正文扫不到的小节整体省略;证据锚点(`文件:行号`)保留在表格内;新鲜度提示进折叠区——严谨性机制全部保留,只是不再把验证过程印给读者
- **人工保护区(打破"只读快照"死结)**:章节内 `<!-- manual:ID -->…<!-- /manual:ID -->` 块(§一 overview / §二 quickstart)供人工撰写润色;`--force` 重扫与 `/ql-doc` 重新生成时**同 ID 块原样保留**(`docsmap.mjs` 新增 `preserveManual()`)——解决"机器覆盖导致没人写说明"的根本矛盾

**配套同步:**

- `scripts/docsmap.mjs`:章节与索引渲染重写;断言 6 改为校验说明书骨架(正文五章 + 附录三章);新增断言 11(manual 块标记配对完整),10 → 11 条
- `scripts/chapter-render.mjs`:演示渲染同步新骨架;新增断言 8(说明书骨架 + manual 配对),7 → 8 条
- `scripts/flow-verify.mjs`:ql-doc 阶段模拟章节同步新骨架(manual 块配对检查)
- `scripts/migrate.mjs`:新增迁移提示规则 M5(检测 0.17.0 前文档树格式,提示 `/ql-scan --force` 重扫;文档树是可重生成产物,不做破坏性迁移)
- `templates/chapter.md`、`templates/chapter-index.md` 重写;`skills/ql-doc`、`skills/ql-scan`、`workflows/doc.md`、`workflows/scan.md` 同步;`docs/CHAPTER-ARCHITECTURE.md` 与 README 机制表更新

**验证证据:**

- `npm run docsmap`(重扫本仓库):11 条断言全绿;manual 保留路径实测(人工润色 → --force → 内容原样保留)
- `npm run chapter:render`:10/10 通过
- `npm run verify:flow`:20/20 通过
- `npm run migrate:test`:17/17 通过
- `npm run validate`:0 错误

**升级指引:** 已有项目无需破坏性迁移——运行 `/ql-update`(会提示)后执行 `/ql-scan --force` 重扫文档树;章节内已人工撰写的内容请先移入 `<!-- manual:ID -->` 块再重扫,否则会被覆盖。

## [0.16.0] - 2026-09-20

### 修复与增强:真实项目全链路反馈落地(vscode-ue-helper 走通 update → scan → next → design → build)

**背景:** 在 VSCode 插件项目(27 命令 + 9 MCP 工具,非 HTTP 服务型)上完整走通器灵链路:36/36 端点对齐契约、测试 1249→1312 全绿、评审首轮 approved。协作骨架经受住了考验(决策轨迹注入、progress 台账断点续跑、自包含任务卡、双门各抓真问题),但暴露五类问题,本版全部落实。

**P1 派发通道门控(子代理派发断裂时协调器自行降级外部 CLI,浪费约 1 小时):**

- **协调器新增步骤 0「派发通道门控」**:启动先探测 Agent 工具里 `ql-builder-worker` 类型是否真实可用;不可用 → 立即返回 `DISPATCH_CHANNEL_UNAVAILABLE` 并停止。**铁律:禁止自行降级到外部 CLI/子进程派发(`--yolo` 类无人值守通道尤其禁止)、禁止改为亲自实现**——唯一合法动作是停止 + 报告,由主会话决策(改内联/换宿主)
- **`workflows/build-skeleton.md` runtime_compatibility 重写为「宿主上下文可用性矩阵」**:主会话可派 coordinator/reviewer;协调器可派 worker **当且仅当宿主把该类型暴露给子代理上下文**(部分宿主只在主会话暴露,子代理不继承);worker/reviewer 是叶子角色
- 主会话派发协调器的任务卡(skeleton 与 fill)新增**派发通道**字段,通道约定显式写进任务;`docs/PARALLELIZATION.md` 新增「宿主上下文可用性(派发前先读)」章节

**P2 迁移引擎对残缺 `.planning/` 静默通过 + ql-next/ql-update 决策循环:**

- **`scripts/migrate.mjs` 新增核心工件完整性检查**:有 `.planning/` 但缺 STATE.md / config.json(常见:只用过 /ql-fix、/ql-add 旁路技能,主线未初始化)→ 显式警示块列出缺失项与补建指引,**不再输出裸"✅ 无需迁移"**;自测新增场景 4(仅旁路工件)与场景 5(仅缺 config),13 → 17 项断言
- **`workflows/next.md` 决策表 15 → 17 行**:新增「有 .planning/ 但无 STATE.md」(→ /ql-design 或 /ql-scan,**明确不指向 /ql-update**——迁移不代建核心工件,指过去只会空转)与「STATE.md 存在但无 config.json」(→ 从模板复制 + /ql-update 补字段)两个形态;原「无 ql_version 锚点」行限定为 STATE.md 存在的情形,消除循环;磁盘盘点纳入 config.json

**P3 非 HTTP 项目一等公民支持(全流程默认假设 HTTP 服务型):**

- **`workflows/design.md` 勘察新增「项目形态判定」**:HTTP 服务型(缺省,契约直译)| 非 HTTP 型(插件/CLI/MCP 工具/库,按转译表落字段);**步骤 3 新增契约转译表**:servers→宿主与入口(vscode://<id> / bin://<cmd> / mcp://<server>)、paths→能力标识、动词→操作语义、responses→返回值与错误通道、认证→宿主权限模型、分页/速率限制不适用即省略;`info.description` 首行声明"非 HTTP 项目,契约字段按转译表理解"
- **冻结门新增「棕地检测」**:契约项在存量代码中已有实现 → 必须在 decisions.md 落 spec-as-is 决策;`templates/openapi-spec.yaml` 头部注释补转译说明
- **构建侧「实现基线」贯通**:greenfield(缺省,骨架=最小 mock)| brownfield(spec-as-is:对齐存量实现,禁止 mock 化/重写)——build-skeleton 步骤 0 判定并写进派发任务卡,协调器逐字透传,worker 按基线分流实现与验收标准(棕地 = 存量不回归 + 契约缺口补齐)
- **`scripts/docsmap.mjs` 提取器扩展**:事件新增 VSCode `EventEmitter.fire` 惯例(`this._onDidX.fire()` → 事件 `onDidX`);新增**命令/工具注册**提取(`registerCommand` / MCP `server.tool` / CLI `program.command`,章节新增 §一.4);新增 **`--patterns` 自定义提取器**(JSON 配置补项目特有注册风格,§一.5);frontmatter/摘要/断言 2/3 同步覆盖(端到端实测:events=1、commands=2、custom=1,12 断言全绿)

**P4 worker 验证清单缺 lint + 共享接口变更多 worker 各自绕行:**

- **worker 标准验证改为从 package.json scripts 自动探测**:test / typecheck / lint / build 存在即必须跑、全绿才算完成——**存在而没跑 = 未完成**(42 个 lint error 拖到验证阶段才暴露、整波回炉,是这条缺失的学费);协调器任务卡第 9 项同步
- **协调器新增「共享依赖面分析」**(波次划分后、派发前必做):Produces 被 ≥2 个后续任务 Consumes 的共享接口(dispatch 签名、公共 Envelope 类型等)→ 定稿前移 Wave 1 显式产出并声明 `shared_interface`,或拆独立"接口定稿"任务;分析结果写进阶段报告供评审核对(多 worker 各自 `as unknown as` 绕行的消解不再靠运气)

**P5 三项小修:**

- `/ql-design` 步骤 1 顺手落默认 config.json(缺失时从模板复制)——build 派发决策门从此读到真实配置而非永远走兜底默认
- **SKILL.md 相对路径修正 11 处**:`@../workflows/` → `@../../workflows/`(skills/ql-x 的上一级是 skills/ 而非插件根,原路径解析落空);顺带修正 `workflows/add.md` 的 `@../review.md` 断链与 `build-fill.md` 的绕行引用为同目录 `@review.md`
- **协调器清理改为「清理回执」**:`git worktree list` / `ls .git/ql/worktrees/` / `git branch --list "ql/wave-*"` 三查**实测输出全空**才可声明"已清理",输出附进阶段报告;主会话验证清单同步为亲自复核

**配套:** README 关键机制表 12 → 15 行(新增派发通道门控、实现基线、非 HTTP 项目支持;依赖分析/Worktree 隔离/Worker 上下文三行补新语义);版本五处同步 0.16.0。

**验证:** `npm run migrate:test` 17/17;docsmap 扩展提取器端到端 12/12 断言(临时插件项目实测 fire / registerCommand / createTreeView 自定义提取);`npm run validate`、`verify:flow`、`verify:schema`、`chapter:render` 全套通过。

## [0.15.0] - 2026-09-19

### 新增:`/ql-update` 升级迁移 + validate 自描述断言——插件升级后的工件一键迁移

**问题:** 器灵本身迭代很快(0.9→0.14 五个版本引入 ledger 三态、决策轨迹、内联阈值等工件格式变化),但用户项目里的 `.planning/` 工件是初始化时从模板复制的快照——插件升级后旧项目永远停在旧格式:config.json 没有 `inline_threshold`,构建静默走默认值;STATE.md 无版本记录,连"这个项目是不是旧的"都无法判断。0.12→0.14 收尾时发现的 capability.json 版本漏 bump、README 模板计数错,也暴露了插件自身文档的同类漂移。

**一、`/ql-update` 升级迁移(第 9 个核心命令)**

- **架构:脚本管确定性,工作流管编排。** 机器可判定的变化由新引擎 `scripts/migrate.mjs` 执行(幂等、可测试);需要理解的差异(历史报告结构、章节文档滞后)由工作流转述建议,不代改
- **迁移规则注册表(`MIGRATIONS`,当前 4 条):**
  - M1(0.14.0):config.json 补 `parallelization.inline_threshold: 2`
  - M2(0.15.0):STATE.md frontmatter 写入 `ql_version` 版本锚点——后续升级从特征推断变为精确比较
  - M3(0.10.0,提示类):旧格式 verification.md 缺 `verified_at_commit` → 结论视为 STALE,交付前重跑验证
  - M4(0.12.0,提示类):章节索引"器灵版本"字段滞后 → 建议 `/ql-scan --force`,产物不手改
- **安全网:** 迁移前自动备份 `.planning/` → 项目根 `.planning-backups/.backup-<旧版本>/`;`--dry-run` 只展示计划;`--check` 只判断;**幂等**——重复执行报"无需迁移"
- **用户内容永不触碰:** openapi.yaml、event-flow.md、decisions.md 是契约与决策留档,迁移永不修改;`.qiling/docs/` 是渲染产物,只建议重扫
- **提示类规则的版本门:** 项目锚点 ≥ 规则引入版本即视为已覆盖,不再重复提示(自测曾抓到无版本门时永不收敛的缺陷)
- **自测:** `--self-test` 在临时目录端到端验证 13 项断言(dry-run 不落盘、字段落盘、锚点写入、备份是旧态、幂等、提示触发、温和退出、check 不执行),`npm run migrate:test`

**二、版本锚点机制**

- `templates/state.md` frontmatter 新增 `ql_version` 字段(模板注释声明:ql-design 初始化写入、ql-update 维护)
- `workflows/design.md` 步骤 1 初始化 STATE 时写入当前插件版本(无法确定时省略,由 ql-update 补写)
- `workflows/next.md` 决策表新增第 6 行:有 `.planning/` 且 STATE 无 `ql_version` 锚点 → 建议 `/ql-update`(决策表 14 → 15 条)

**三、validate 自描述一致性断言(防插件自身文档漂移)**

- **五处版本号一致**(package.json、marketplace.json、.zcode-plugin/{plugin,marketplace,capability}.json)——正是 0.14 收尾时 capability.json 漏 bump 的事故模式
- **CHANGELOG 最新条目版本 = package.json 版本**
- **README / ARCHITECTURE 目录树与实际目录逐一比对**(templates / workflows / agents;commands 因旧名别名混列不比对)——正是 constitution.md 漏列、workflows 加文件漏同步的事故模式

**四、发版检查单(`docs/RELEASE-CHECKLIST.md`)**

- 机械层(validate 自动拦截)+ 梳理层(AI/人逐项确认:CHANGELOG、README 机制表、迁移规则登记、三件套同步、config 三处同步、决策表核对)分层固化
- 工件格式变更必须登记迁移规则的纪律落进检查单,ql-update 体系随版本演进自我维护

**配套:** README 命令 8 → 9(核心循环 + 2 旁路 + 1 维护)、workflows 10 → 11;ARCHITECTURE 同步;package.json 新增 `migrate` / `migrate:test` scripts。

**验证:** `npm run validate` 通过(自描述断言上线时精确抓住 README/ARCHITECTURE 漏列 update.md 两处,证明有效);`npm run verify:flow` 20 项全绿;`npm run verify:schema` 通过;`npm run chapter:render` 9/9;`npm run migrate:test` 13/13。

## [0.14.0] - 2026-09-15

### 新增:派发决策门——回答"串行任务该在主对话还是子代理执行"

**调研背景:** 提出问题"子代理冷启动有上下文重复读取成本(缓存不命中),不能并行的串行任务是否应该留在主对话执行?"后,克隆并调研了 5 个参考项目(已记录到 [docs/REFERENCES.md](docs/REFERENCES.md),本地克隆于仓库外 `refs/`):obra/superpowers、Fission-AI/OpenSpec、open-gsd/gsd-core、code-yeongyu/oh-my-openagent、Yeachan-Heo/oh-my-claudecode。

**调研结论(五项目从四个方向收敛到同一答案):**

- **"能否并行"不是派发判据**——判据是三问:产物体积(细节会不会烧主对话上下文)、独立性需求(评审/验证必须派)、交互性需求(需用户输入的留主对话)
- **小活一律内联**——superpowers 有实测回撤记录(串行 spec/plan 评审从子代理环改为内联清单,25 分钟 → 30 秒且质量相同);gsd-core 有数值阈值 `inline_plan_threshold`(默认 2,理由明写"省 ~14K token 子代理冷启动开销 + 保 prompt cache");OmO 三条内联豁免(trivially simple / **上下文已全部加载** / 派发开销超过任务复杂度);OmC:"不要为一次专注执行就能完成的工作搭建协调机制"
- **状态传递靠磁盘工件,不靠对话记忆**;评审的独立上下文是功能不是成本(缓存不命中恰是评审公正性的来源);对冲冷启动靠续接与文件,不靠放弃派发

**落地的修改:**

- **`config.json` 新增 `parallelization.inline_threshold`(默认 2)**:端点+事件总数 ≤ 阈值时构建/验证主会话内联执行,不派协调器;设 0 = 总是派发
- **`skills/ql-build` 新增阶段 0"派发决策门"**:派发前三问(产物体积/独立性/交互性)+ 内联阈值 + 反触发条款(单文件小修走 /ql-fix、单功能追加走 /ql-add,"一次专注执行就能完成"的工作不搭协调机制)
- **`workflows/build-skeleton.md` 步骤 0.5**:内联/编排双模式分流——内联模式主会话直接实现骨架(同 worker 标准:特性分支 + base_sha + 原子提交 + 逐端点连通验证),skeleton-report.md 格式与编排模式完全一致,下游不感知模式差异;另加**上下文压力自检**(会话上下文已重时先落盘、提示开新会话续跑,不在腐化上下文里启动编排)
- **`workflows/build-fill.md`**:填充阶段同门槛分流;**验证阶段改为轻量路径优先**——验证是串行流程且主会话反正要亲自复核(fresh evidence),内联模式主会话亲自跑全部验证项直接记 verification.md;编排模式维持派发(gsd-core 的波后合并门同理由 orchestrator 亲自跑,不信 worker 自检)
- **`workflows/review.md` 修复循环新增"续接优先于冷启动"**:修复涉及原 worker 实现区域时优先续接原 worker(其上下文完好:知道任务、代码与实现取舍),会话不可续才派新 worker 并以单端点报告为持久记忆;连续两轮修复同一条 critical 后换全新 worker 冷启动重做(连续失败说明首轮思路错了,原上下文是包袱)(superpowers 同款规则)
- **`agents/ql-builder-worker.md` 回话压缩契约**:回流协调器的信息限四件套结构化短回话(状态/文件与提交/一行验证摘要/报告路径+risks+Completion Notes),详尽内容只落盘报告文件——回话内容会常驻协调器上下文并被反复重读
- **`agents/ql-builder-coordinator.md` 任务卡共享前缀**:同波次任务卡共同部分(全局约束/契约路径)前置且逐字一致、差异部分后置,让并行子代理之间命中 prompt 缓存
- **新增 `docs/REFERENCES.md`**:记录 5 个参考项目(定位/本地路径/借鉴点)与五项目共同结论

**验证:** `npm run validate` 通过;`npm run verify:flow` 20 项全绿;`npm run verify:schema` 通过(含新 inline_threshold 字段)。

## [0.13.0] - 2026-09-15

### 新增:决策轨迹 + 反套路评审——对标 design-blueprint 技能的两项机制移植

调研 `design-blueprint` 技能(先出设计蓝图再动手的视觉设计工作流)后,把其中两个与器灵场景兼容的核心机制移植进来:**决策留痕(Decision Trace)** 与 **反 slop 显式清单**。其余机制(Orient 先勘察再提问、复用优先就地修订、默认假设分流、唯一停顿点)经核对在既有工作流中已有等价实现,不重复引入。

**一、决策轨迹(`.planning/context/decisions.md`,新工件)**

- **问题:** 契约只写"结论",不写"论证过程"——为什么错误模型这样设计、当时否掉了什么,只存在于当轮聊天里。三方因此是瞎子:worker(全新上下文)在契约没规定的细节上瞎猜;评审发现实现与契约不符时分不清"实现错了"还是"契约滞后于决策";/ql-add 补契约时可能静默推翻既有决策
- **新增 `templates/decisions.md`** —— 决策账本模板:每条非显然设计选择落一行(decision / reason / alternatives / tradeoff / status / 日期)。**append-only**:推翻旧决策 = 旧行标 superseded + 新行注明"取代 D-N",禁止删改(与 review.md 处置账本同一纪律)
- **质量三标准(写进模板与工作流):** reason 必须绑定本项目具体细节(不写"更优雅");alternatives 必须是真实考虑过的命名方案(不是稻草人);tradeoff 必须是真代价(不是审美托词)。用户显式指令、宪法条文、无争议实现细节**不 trace**;一轮典型 5~10 条
- **`workflows/design.md` 接入:** 澄清纪律新增"非显然决策即时落痕";契约冻结门新增**决策轨迹检查**——0 条 = 可疑信号(大概率全靠默认假设推进、没做真实权衡),回步骤 2 抽查"看似显然"的选择;结束呈现 active 条数与最关键取舍
- **下游消费全链路:**
  - 协调器(coordinator)加载 decisions.md,每张 worker 任务卡注入**只与该任务相关的 D-N 条目**(防上下文膨胀)——worker 按设计意图补齐契约未规定的细节,不再瞎猜
  - ql-reviewer 评审输入增加决策轨迹,新增裁定规则:实现与契约不符但符合某条决策 → 报"契约滞后于决策"(non-critical);决策同样违反宪法/安全底线时不是免罪牌,照常 critical
  - `/ql-add` 步骤 3:新决策追加编号延续;与既有 D-N 冲突必须走"取代"流程并同步修订契约,**不允许静默推翻**
  - `/ql-fix` 根因分析新增第五个来源"决策轨迹对照":异常行为符合某条决策的取舍 → 可能不是 bug 而是设计如此,修的是契约/文档滞后而非代码
  - `/ql-next` 磁盘盘点纳入 decisions.md 存在性

**二、反套路评审(AI 代码 slop 清单 S1-S8)**

- **问题:** AI 生成的后端代码有稳定的失败模式(不是随机 bug,是同一些套路的反复出现),既有三结论评审未把它们显式化,漏检取决于评审者当轮"想没想到"
- **ql-reviewer 新增 `<slop_patterns>` 清单**(8 条,每条带探测方式与定级):S1 mock 冒充实现 / S2 路由未接线 / S3 吞错误 / S4 全 200 综合征 / S5 契约字段未消费 / S6 测试只测 mock / S7 占位残留 / S8 校验只在文档里
- **清单纪律:** 每条命中照常要证据(清单是注意力路标,不是降级证据要求的借口);报告必须写明扫描结果(命中几条或"全未命中"),做没做可核;按评审档位分层执行(THOROUGH 全量 / STANDARD 扫高发 S1-S4 / LIGHT 抽查)
- **`workflows/build-fill.md`** 验证项新增第 6 条"模板化残留扫描"(可机检的 grep 部分:TODO/FIXME/占位/示例数据字面量);行为级套路留给独立评审
- **`templates/review.md`** 结论二新增套路扫描结果表(inputs 同步登记 decisions.md)

**其余补强:**

- design.md 澄清纪律新增"**被排除的方向不进选项**"——已被宪法/既有契约/仓库事实排除的方案不占用选项位(借鉴 design-blueprint 的"不提议你会不得不撤回的东西")
- `skills/ql-design`、`skills/ql-add`、`skills/ql-build` 描述同步;README 关键机制表新增"决策轨迹""反套路评审"两行;templates 数量 14 → 15,README / ARCHITECTURE 目录树补列 constitution.md(此前漏列)

**验证:** `npm run validate` 通过(工件模板 15 个);`npm run verify:flow` 20 项全绿;`npm run verify:schema` 通过。

## [0.12.0] - 2026-09-13

### 优化:文档树产品化——对标 GitHub 同类项目(GSD map-codebase / RepoAgent / DeepWiki / OpenWiki)的全面严谨性升级

文档树是插件的重中之重。本轮调研 GitHub 同类文档生成项目后,重写 `scripts/docsmap.mjs`(/ql-scan 渲染引擎)并对齐全部模板与工作流,把文档树从"扫描报告"升级为**清晰、严谨、可读性优秀的产品说明书**。

**调研来源与可借鉴点:**

| 项目 | 借鉴了什么 |
|------|-----------|
| GSD map-codebase(open-gsd/gsd-core 1.13.0) | 证据锚点强制(file:line)、"Not detected" 显式声明、`last_mapped_commit` 机器戳(shell 写入防"自信代理"跳过)、密钥扫描硬门控、断言门控、"Where to add new code" 指引、按角色路由 |
| RepoAgent(OpenBMB) | 增量替换思路(对应 `--force` 重扫与 `--update-index` 只重建索引) |
| DeepWiki / deepwiki-open | codemap 式导读(索引"按角色 × 意图"路由表)、Overview 先行 |
| OpenWiki(LangChain) | git 基线打点、过期自查指引 |

**修复的严谨性缺陷(docsmap.mjs 重写):**

- **删除臆造图** —— 旧版启动流程 mermaid 是与项目无关的硬编码假图(A→B→C→D→E);新版只在使用真实检测值(package.json 入口 + start/dev 脚本,文件存在性已校验)时才画图,检不出则显式声明"未检出(Not detected)"+ 原因,断言 8 阻止假图
- **修复路由/事件误报与漏报** —— 旧正则会把 `cache.get('x')`、`map.delete(k)` 误提取为 HTTP 路由;新版按接收者白名单(app/router/server/api + HTTP 动词)限定,单字母接收者额外要求路由语境;每条结果附 `文件:行号` 证据,断言 3 校验锚点数 ≥ 条目数
- **修复文档承诺但代码缺失** —— `workflows/scan.md` 声称的 `--update-index` 参数在旧脚本中不存在;新版实现(只重建索引,不生成章节)
- **新增密钥扫描硬门控** —— 产出文档后正则扫描(sk-/ghp_/AKIA/私钥头/Slack token),命中即失败(断言 9)
- **新增新鲜度机器戳** —— frontmatter 写入 `last_mapped_commit`(git HEAD,由脚本写入而非 agent 自觉);索引页给读者过期自查指引(`git log --oneline <基线>..HEAD`)
- **版本号单一来源** —— 旧脚本硬编码 0.5.0/0.7.0 混乱;新版一律读 package.json(断言 10)

**补全的可读性(产品说明书化):**

- **索引升级为说明书首页** —— 项目定位导读(package.json description)+ "按角色 × 意图"阅读路由表 + 章节列表(状态/来源/API 数/事件数/日期)+ 能力总览 + 新鲜度提示 + 严谨性约定五条
- **章节新增 §二 技术栈/依赖/新代码放哪** —— 语言分布统计表(带占比)、框架/关键依赖推断表(标注"推断")、包管理器、真实依赖清单(旧版只让用户自己跑 `npm ls`)、"新代码放哪"指引表(GSD STRUCTURE.md 的核心价值)
- **目录树不再静默截断** —— 80 项/深度 4 截断时显式提示(共 N 项,显示前 M 项);顶层目录带职责注释并标注"(推断)"
- **未检出内容显式声明** —— 每个扫描节为空时写"未检出(Not detected)"+ 原因 + 建议(如"若使用装饰器路由,请先运行 /ql-design"),不再留空

**断言门控从 7 条升级到 10 条**(新增:无假图、密钥扫描、版本号单一来源;强化:能力清单为空必须显式声明、目录树截断必须提示、证据锚点覆盖)。

**模板与工作流对齐:**

- `templates/chapter-index.md` 重写 —— 与 docsmap.mjs 产出逐节对齐(旧模板与脚本产出存在格式分裂),新增"严谨性约定"节与阅读路由
- `templates/chapter.md` —— frontmatter 新增 `endpoints`/`events` 机器可读字段(供索引汇总),purpose 新增严谨性原则
- `workflows/scan.md` 重写 —— 五条严谨性铁律、断言门控表、`--force`/`--update-index` 用法、漂移提示、同类项目对比表
- `skills/ql-scan/SKILL.md` —— 严谨性五铁律入技能定义(违反任何一条即为缺陷)
- `scripts/chapter-render.mjs` —— 演示渲染 frontmatter 同步 endpoints/events 字段

**验证:** 本项目自扫 12 断言全绿;Express 风格 fixture 验证提取器(`app.get`/`router.post` 带行号提取,`cache.get` 不误报);validate / verify:flow(20 项)/ chapter:render(9 项)/ verify:schema 全部通过。

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability,marketplace}.json` / `marketplace.json`:0.11.0 → 0.12.0

## [0.11.0] - 2026-09-12

### 新增:`/ql-next` 下一步提示(状态感知入口)

对应 GSD 的 `/gsd-next`(状态感知智能入口)。回答一个问题:**"我现在应该做什么?"**

**核心原则:状态从磁盘推导,不信任何文件的自述。** STATE.md 会过期、会说谎(跨会话、崩溃、手工改动);磁盘产物与 git 才是事实。技能只读零副作用——不改任何文件、不派发子代理、给建议后由用户决定是否执行。

**判定逻辑(workflows/next.md 决策表,14 条,从上到下第一条命中即返回):**

- 未初始化 → `/ql-scan`(接手项目)或 `/ql-design`(新项目)
- 台账有 FAIL/NOT_RUN → 从断点续跑 `/ql-build`
- bugfix 报告 blocked → 带已排除假设重进 `/ql-fix`
- worker worktree 遗留 → 先清理再继续
- `verified_at_commit` 落后 HEAD → 验证 STALE,重跑 `/ql-build`(验证阶段)
- 验证 gaps_found / 评审 criticals_found → 按账本修复后复审
- 验证 passed + 评审 approved/waived → `/ql-deliver`
- 方案就绪 → `/ql-build`;讨论未冻结 → `/ql-design`(读歧义评分)
- 里程碑完成 → `/ql-design` 开新阶段

**判定纪律:** 磁盘与 STATE 冲突时以磁盘为准并说明;多条命中取编号最小(最接近阻塞源的先处理);不可解析的情况展示事实交用户决定。

**新文件:** `skills/ql-next/SKILL.md`、`commands/ql-next.md`、`workflows/next.md`。

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability,marketplace}.json` / `marketplace.json`:0.10.0 → 0.11.0

## [0.10.0] - 2026-09-12

### 优化:回归血统源——对标 open-gsd/gsd-core 当前形态(1.13.0)的七项修正与补全

器灵最初基于 GSD 1.11.0 的研究精简而来。本轮回归 [open-gsd/gsd-core](https://github.com/open-gsd/gsd-core) 调研其最新演进(1.12"状态事务与认识论"、1.13"契约化与并发"),发现 GSD 用一整版修复的真实事故模式,恰是器灵 0.9.0 刚引入机制(ledger/验证/处置)的"被实战验证过的形态",逐项对齐:

#### 1. ledger 三态升级:PASS / FAIL / NOT_RUN + 证据强制(对应 GSD #3907/#3909/#3956)

progress ledger 的 `passes` 布尔升级为三态:每任务 `status: PASS | FAIL | NOT_RUN` + `evidence`(命令输出/commit 区间/测试名)。**无法执行的检查记 NOT_RUN 并写原因**(NOT_RUN 不是失败也不是通过,恢复时必须补跑);**零检查不得报绿**(一条证据都没有的 PASS 按伪造处理)。依据:GSD 用一整版修复"检查没跑成被当成通过"的静默失败事故。

#### 2. 验证结论时效锚点(对应 GSD #4155 + #2734)

verification.md frontmatter 新增 `verified_at_commit:`(验证时 HEAD SHA);**结论是会过期的数据**——落后当前 HEAD 即自动降级 STALE,引用前必须重跑。`/ql-deliver` 前置检查新增 STALE 校验(`git merge-base --is-ancestor`)。

#### 3. 评审处置账本契约化(对应 GSD #3806 Review Dispositions Ledger)

review.md 的发现表升级为**处置账本**:固定 schema(`# | 发现 | severity | disposition | evidence | decided_by | round`),disposition 四值枚举 **FIXED / WAIVED / DEFERRED / REFUTED**,行引用必须写 `L42@abc1234`(行号+文件版本,裸行号不合规),**账本 append-only**——后续轮次只能追加或声明"取代 F2",不得删改旧行。依据:GSD 实测放任自由文本处置,两轮就出现两种不兼容格式;器灵多轮 ql-fix/评审循环会遇到同样问题。

#### 4. 波后 scoped 轻量检查(对应 GSD `code_review_point: execute:wave:post`)

协调器每波合并前对**本波 diff(相对上一波)**做轻量检查:本波验收标准 + 是否破坏上一波已验证的 Interfaces。问题当场退回 worker,**波次间集成问题不带进下一波**;全量验证仍留阶段末尾。

#### 5. 同波耦合显式声明(对应 GSD #1954 + `coupling_justified`)

波次划分发现同波任务共享文件/隐式耦合时,默认 advisory(提示而非硬失败);确要同波必须显式写 `coupling_justified: <原因>` 放行——显式声明优于反复空转拆波。

#### 6. 提交实测协议(对应 GSD #3968 + #3819 + #2596 + git-integration)

合并前用 `git log`/`git diff --name-only` **实测** worker 分支的提交数与改动范围(不采信自述):越界 = BLOCKER 退回;**禁止 `git stash`**(破坏 worktree 隔离);提交绝不落在默认/受保护分支。

#### 7. 出处标签(对应 GSD [VERIFIED]/[ASSUMED]/[CITED])

worker 报告中涉及契约或上游代码的断言必须标注出处:`[VERIFIED: file:lines]`(真读过)/ `[ASSUMED]`(推断未验,显式标出);**元数据缺失不构成证据**,未标注的关键断言按 ASSUMED 从严处理。

### 已反超、明确不照搬

- **契约先行 + 冻结门 + 机器可读上游**:GSD 至今以散文 RESEARCH/CONTEXT.md 为上游,靠出处标签打补丁;器灵的 OpenAPI 契约体系在结构上领先,本轮只吸收其出处标签进 worker 纪律。
- **Walking Skeleton**:GSD 刚在 Unreleased 中完成 tracer-first 范式转向(SKELETON.md),器灵的波次并行 Walking Skeleton 原生如此,无需再学。
- **面积控制**:GSD 70+ 命令 + 6 路由 + 35 agent + 知识图谱 + 跨项目记忆,已在为其自身体量还债(namespace 路由、surface 裁剪、字节预算本质都是体量治理);器灵三步循环 + 两条受控旁路保持不变。

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability,marketplace}.json` / `marketplace.json`:0.9.0 → 0.10.0

## [0.9.0] - 2026-09-12

### 优化:对标用户指定项目 oh-my-openagent 与 oh-my-claudecode 的七项修正与补全

调研了两个用户指定项目:[code-yeongyu/oh-my-openagent](https://github.com/code-yeongyu/oh-my-openagent)(OmO,多模型编排插件,Ultrawork/DAG/对抗验证)与 [Yeachan-Heo/oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode)(OMC,29 agents/34 skills/31 hooks 的 Claude Code 多代理编排)。汲取七项机制:

#### 1. 严格度分级:LIGHT/HEAVY(借鉴 OmO LIGHT/HEAVY 永不降级规则)

协调器任务卡新增强制字段 `严格度:LIGHT | HEAVY`:新模块/安全相关/外部集成/DB schema 变更/并发处理 = HEAVY,既有层内窄改 = LIGHT。**默认 LIGHT、命中 HEAVY 事实立即升级、拿不准取 HEAVY、永不降级**。wave-report frontmatter 同步记录。

#### 2. 评审深度分级门控(借鉴 OMC verification-tiers)

`ql-reviewer` 新增三档评审规则:**LIGHT**(≤3 文件且 ≤100 行且无 HEAVY,抽查+单点证据)/ **STANDARD**(默认,完整三结论)/ **THOROUGH**(>20 文件、HEAVY 任务、触及 `auth/**`、`schema`、`.env*` 等安全架构路径——全量评审+对抗检查+宪法对照)。安全/架构路径无条件 THOROUGH;用户说 critical 强制升档、trivial 降一档(不低于 LIGHT),降档须写明理由。附"声明 ↔ 证据"对照(声明"已实现"必须有测试+构建证据)。

#### 3. 完成声明探测三键(借鉴 OmO AdversarialVerify)

reviewer 抽查"完成"类声明时必须主动探测:**stale_state**(通过的是缓存旧产物?)、**dirty_worktree**(验证时工作区干净?有无未提交魔法补丁)、**misleading_success_output**(退出码成功但核心断言没跑?0 tests run 也是 PASS)。任一命中按 criticals_found 处理。

#### 4. worker 完成协议(借鉴 OMC ralph Iron Law)

`ql-builder-worker` 新增完成协议:**IDENTIFY(说清哪条命令什么输出能证明完成)→ RUN → READ(亲读输出)**;汇报含"应该可以/probably/seems to"类红旗词一律视为未完成;**零容忍**:fix code, not tests(删测试/改断言 = 任务失败)、不缩水验收范围、不留垃圾进程。

#### 5. ledger 布尔翻转 + 风险交接(借鉴 OMC prd.json passes 字段 + OmO DoneClaim)

progress ledger 行格式升级:每任务带**可机器验证的验收标准** + `passes:true|false` 布尔 + strictness——完成 = 翻转布尔而非自由文本,断点续跑从第一个 `passes:false` 继续。worker 返回新增 **risks**(给后续波次埋下的假设与依赖)与 **Completion Notes**(给下一波次的话),由协调器注入下一波次任务卡;wave-report 新增"风险与交接"节。

#### 6. 资源清理回执(借鉴 OmO cleanup 契约)

wave-report DoD 新增清理回执行:本任务启动的服务/容器/端口/临时进程逐项关闭,不留运行中的后台进程。

#### 7. 对抗检查 + 范围保真(借鉴 OmO ultraqa 触发映射 + F4 范围保真)

verification.md 新增两节:**对抗检查**——按触发事实展开(畸形输入/取消恢复/stale 产物/超时兜底/flaky/误导性成功输出六类),适用类必须有捕获的可观察结果,跳过写理由;**范围保真**——无契约外端点、无台账外文件变更、骨架无业务逻辑混入,范围外实现 = CRITICAL 差距(功能正确也不放过)。

另:`/ql-design` 新增**契约冻结门**(借鉴 OMC deep-interview 歧义度)——目标/约束/验收三维评分计算 `ambiguity`,`> 0.2` 不冻结契约;核心实体名连续两轮稳定才允许冻结;冻结时在 STATE 留评分表与默认假设清单。`/ql-build` 工作区门控新增**环境自检**清单(worktree 可用/.planning 可写/非 main 分支/契约可解析/宪法状态)。

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability,marketplace}.json` / `marketplace.json`:0.8.0 → 0.9.0

## [0.8.0] - 2026-09-12

### 优化:对标 GitHub 同类工作流项目的九项修正与补全

调研了四个同类项目并汲取机制:[github/spec-kit](https://github.com/github/spec-kit)(规格驱动,覆盖审计/澄清协议/宪法)、[Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec)(轻量规格演进,delta/WAIVED/版本纪律)、[bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD)(分区写权限/风险门/上下文接力)、[obra/superpowers](https://github.com/obra/superpowers)(技能纪律:ledger/根因铁律/触发路由)。

#### 1. 构建前覆盖矩阵(借鉴 spec-kit /analyze)

协调器推导依赖后**必须产出覆盖矩阵**(契约端点/事件 ↔ 任务 ID):零任务覆盖 = CRITICAL,补齐后才可派发;孤儿任务 = HIGH;术语漂移以契约为准。堵住"契约有、构建漏"。

#### 2. worker 任务卡契约化(借鉴 superpowers writing-plans + BMAD 分区写权限)

任务卡新增强制字段:**Files 边界**(允许修改的精确文件,Create/Modify 分列)与 **Interfaces**(Consumes/Produces——依赖的精确签名,可从 OpenAPI 机械派生);**禁占位符**(出现"待定/适当处理/参考任务 N"即拒绝派发,任务卡必须可乱序独立阅读);任务卡为锁定契约,worker 发现卡有误只能报 failed,不得擅自改需求。wave-report 模板新增 **DoD 完成检查单**(验收满足/有测试/回归通过/File List 一致/验证命令齐)与**分区写权限表**(任务卡协调器锁定,worker 只写自己的区块)。

#### 3. 波次间上下文接力(借鉴 BMAD story 接力)

波次 ≥ 2 的 worker 任务卡由协调器注入**上一波次所有 worker 的 Completion Notes 摘要 + 新增文件清单**(接口偏差、踩坑、约定),防止全新上下文 worker 在波次间漂移。

#### 4. 进度台账(借鉴 superpowers progress ledger)

每个 worker 合并后向 `.planning/build/progress.md` 追加一行状态。构建中断后恢复时**只信台账与 git log**,从第一个无 complete 记录的任务续跑——覆盖长构建、上下文压缩、进程崩溃三种场景。

#### 5. 项目宪法(借鉴 spec-kit constitution)

新增 `templates/constitution.md`:首次 `/ql-design` 可选生成(技术栈红线、分层规则、安全底线,MUST/SHOULD 分级,违规豁免表 + 修订记录)。`/ql-build` 划分波次与声明 Files 边界前过宪法门控;每条原则必须**可判定**(能用是/否回答)。

#### 6. 澄清纪律升级(借鉴 spec-kit /clarify)

`/ql-design` 提问协议:每问带推荐选项;候选超 5 个按**影响 × 不确定性**排序取前 5,其余登记为默认假设;**每个答案立即回写产物**(端点约束写 path description / `x-ql-*` 字段,并在契约 `## Clarifications` 段留 Q/A 记录)——歧义从聊天记录变成契约的一部分。

#### 7. WAIVED 豁免语义(借鉴 OpenSpec verify + BMAD gate)

评审 verdict 扩为 `approved | criticals_found | waived`:评审僵局时用户可显式豁免交付,必须登记 `waived_by` + `waive_reason`,被豁免 critical 进入交付记录与 PR 正文。**评审者与实现者都无权自批 WAIVED**。`/ql-deliver` 前置检查同步更新。

#### 8. `/ql-fix` 根因铁律(借鉴 superpowers systematic-debugging)

**未输出根因结论之前,禁止产生任何修复 diff**;复现必须固化为自动化失败测试(测试立即通过 = 复现无效,报错非断言失败 = 复现不干净);新增**危险信号表**("先快速修一下"= 回炉;修 A 后 B 处现同症 = 没找到根因;改测试让它过 = 修错了对象);连续三次失败明确升级为设计层讨论(契约错了回 `/ql-design`,需重新规划转 `/ql-add`)。

#### 9. 契约版本演进 + 终态绑定(借鉴 OpenSpec 版本纪律)

`/ql-add` 补契约时按语义化递增 `info.version`:新增端点 = minor,破坏性变更 = major + 破坏点标注,纯描述修正 = patch。`/ql-design` 增加终态绑定:契约未经确认唯一出口是继续澄清,确认后唯一出口是 `/ql-build`。

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability,marketplace}.json` / `marketplace.json`:0.7.0 → 0.8.0

## [0.7.0] - 2026-09-12

### 新增:修 Bug 与加功能两个旁路技能;技能名称直白化

#### 1. 技能名称直白化(破坏性更名,旧名保留别名)

用户反馈原命名(docsmap/discuss/ship/chapter)不够直白。全部命令改为"从名字能看出干什么"的动词:

| 旧命令 | 新命令 | 一句话 |
|--------|--------|--------|
| `/ql-docsmap` | `/ql-scan` | 扫描代码,生成文档树(初始化) |
| `/ql-discuss` | `/ql-design` | 定方案:讨论产出契约 + 流程图 |
| `/ql-build` | `/ql-build`(不变) | 写代码:波次并行 + 验证 + 评审 |
| `/ql-ship` | `/ql-deliver` | 交付:PR + 归档 |
| `/ql-chapter` | `/ql-doc` | 生成章节文档 |
| — | `/ql-fix`(新) | 修 Bug |
| — | `/ql-add`(新) | 加功能 |

- skills/ 与 workflows/ 文件同步改名(`design.md`、`deliver.md`、`doc.md`、`scan.md`)
- 子智能体 `ql-discuss-coach` → `ql-design-coach`
- **旧命令名保留为别名文件**(`/ql-discuss` 等 4 个),调用时提示新名称,老用户平滑过渡
- 内部标识(`docsmap_init` frontmatter 字段、`ql_state_version`、`ql_state` 前缀)不变,旧项目文档兼容

#### 2. `/ql-fix` 修 Bug 指导(新技能)

Bug 修复最容易犯的两个错误:没复现就改、没找到根因就打补丁。`/ql-fix` 用门控强制顺序:

1. **勘察(Orient)** —— 报错、相关代码、近期提交(`git log -p`);契约偏差先判定修代码还是修契约
2. **复现(硬门控)** —— 失败测试或固化命令,保存失败证据;无法复现不盲改
3. **根因分析** —— 报错/日志、`git blame`、边界插桩、契约对照四来源交叉;判定标准"修复它之后,此类问题不再出现"
4. **最小修复** —— 回归测试先失败 → 最小修复 → 转绿;**两次修复失败即停**,回到根因重新推导,仍无头绪则 `status: blocked` 上报,不无限打补丁
5. **回归验证** —— 全量测试 + 构建(fresh evidence + PRE-EXISTING);`grep` 同类模式查潜伏 bug
6. **独立评审(可选)** —— 触及核心逻辑/跨多文件时派发 `ql-reviewer` 轻量评审(`--no-review` 跳过)
7. **留档** —— `.planning/bugfix/NNN-<slug>.md` + 章节变更日志追加(不推进 `current_phase`)

新文件:`skills/ql-fix/SKILL.md`、`commands/ql-fix.md`、`workflows/fix.md`、`templates/bugfix-report.md`。

#### 3. `/ql-add` 加功能指导(新技能)

往现有器灵项目追加功能,且**文档与代码不脱节**。落点定位是核心:

- **`--at <章节|资源>`** —— 定向指定(如 `--at chapter-02` 或 `--at orders`)
- **留空自动判断** —— 建"资源域 → 章节"映射,按契约证据匹配:唯一匹配直接并入;多候选或全新领域用 `AskUserQuestion` 确认(推荐项在前);Never-Ask 降级取证据最强匹配,全新领域默认新建章节
- 流程:补契约(就地修订 openapi.yaml/event-flow.md,不另建第二份规范)→ 增量构建(协调器波次并行,任务范围仅限新增项)→ 验证 + `ql-reviewer` 独立评审 → 章节同步(§一/§五 追加或新建章节)→ 定位记录存 `.planning/add/NNN-<slug>.md`

新文件:`skills/ql-add/SKILL.md`、`commands/ql-add.md`、`workflows/add.md`。

#### 4. 配套更新

- `scripts/validate.mjs`:校验清单扩至 7 命令 / 9 工作流 / 4 子智能体 / 13 模板;反向依赖规则同步新命名
- `scripts/docsmap.mjs`、`chapter-render.mjs`、`flow-verify.mjs`、`rename.mjs`:产出文案与映射表同步新命名
- README / ARCHITECTURE:循环图改为"三步循环 + 两条旁路",目录结构与差异表更新

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability,marketplace}.json` / `marketplace.json`:0.6.0 → 0.7.0

## [0.6.0] - 2026-09-12

### 新增:独立评审阶段 + 交付纪律(汲取 compose-next 技能优点)

本轮对照外部技能 compose-next(面向强模型的端到端特性开发编排)做了一次优点汲取,补齐器灵三步循环中"验证之后、交付之前"的质量断层。

#### 1. 独立评审(核心新增)

**问题:** 验证(verification.md)只能证明"实现符合契约",查不出契约本身写错、测试复制生产逻辑、边界处理想错——实现者自查有盲区。

**方案:** 新增第 4 个子智能体 `ql-reviewer`,验证通过后由主会话直接派发(不经协调器):

- **全新上下文**,与实现者零共享记忆;只看规范 + diff + 验证摘要,不含实现者叙事
- 三个独立结论:**契约合规 / 正确性 / 代码库一致性**,每个发现必须附证据(文件:行号或亲测命令输出)
- 裁定 `approved | criticals_found`;critical 阻断交付,定向修复后复审(最多 2 轮);两轮不收敛即报告僵局交用户决定,不强行通过
- 纪律:已 PASS 的重型命令不重跑;缺证据用最廉价命令补;worker 报告当 claim 不当事实

**新文件:** `agents/ql-reviewer.md`、`workflows/review.md`、`templates/review.md`。

`/ql-build` 由三阶段变四阶段:骨架 → 填充 → 验证 → **独立评审**;产出新增 `.planning/build/review.md`。

#### 2. Fresh evidence 验证纪律

- 每条验证命令记一行:命令 + PASS/FAIL/**PRE-EXISTING**(基线已知失败单独标注,不冒充本次通过)
- 状态 `passed` 前不得宣称完成;主会话须**亲自复核**关键命令(至少测试 + 构建)才采信协调器的报告
- **验证与评审严格串行**:所有验证命令退出后才派发评审,评审期间不并行跑重型测试

#### 3. Worktree 所有权门控

- worker worktree 基于**当前特性分支**,绝不基于 main/master;分支由 `/ql-build` 开始时自动创建并记录到 STATE(`work_branch` + `base_sha`,后者是评审 diff 锚点)
- 检测已处于 linked worktree(`git-dir` ≠ `git-common-dir`)时沿用当前工作区,**禁止嵌套** `git worktree add`
- 协调器派发 worker 的任务描述必须**自包含**(工作区路径/任务/验收标准/相关规范片段/验证要求),绝不传会话历史

#### 4. 交付不自动收尾(`/ql-ship` 行为变更)

- 前置检查新增:`review.md` verdict === "approved"
- 推送与创建 PR 是对外动作,改为呈现 branch/base/head/文档路径后由用户选:**创建 PR(推荐)/ 仅推送 / 保留本地**
- PR 正文新增:评审裁定、遗留 non-critical(供人工评审参考)、经验教训(旅程日志 ≤5 条)
- 补充 worktree 陷阱:merge/`gh pr merge` 须从主仓库 checkout 执行;清理只允许删 `.git/ql/worktrees/`

#### 5. 讨论先勘察 + Never-Ask 降级(`/ql-discuss`)

- **Orient:** 提问前先读 package.json/README/近期提交,技术栈、领域命名、当前方向直接采用,不问环境已能回答的问题
- **Never-Ask:** `AskUserQuestion` 不可用或被拒时,仅对该决策自决(证据支持的推荐项/最小范围项,绝不自批破坏性操作并说明理由);仅对该决策有效,后续照常提问
- 契约已存在时**就地修订** openapi.yaml/event-flow.md,不另建第二份规范

#### 6. 状态与恢复

- STATE 模板新增 `work_branch`、`base_sha` 字段,status 枚举增加 `reviewed`
- STATE 新增**恢复指令**:上下文压缩/会话恢复后必须先重新加载对应技能再续跑,不凭记忆继续
- 构建/验证模板新增"旅程日志"(≤5 条死胡同/转向/可迁移教训),随 PR 正文交付

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability}.json` / `marketplace.json`:0.5.4 → 0.6.0

## [0.5.4] - 2026-08-31

### 修复:`/ql-docsmap` 重复运行产生同名文档

**问题:** 在本项目中连跑两次 `npm run docsmap`,产生两个 slug 完全相同、仅章节 ID 不同的文档(如 `chapter-01-qiling-zcode-workflow.md` 与 `chapter-02-qiling-zcode-workflow.md`)。docsmap 是项目初始化入口,每个项目只应该有一份快照。

**根因:** 旧脚本逻辑"现有最大章节号 + 1"——无 slug 去重,所以每次都生成新 ID。

**附带 Bug:** README 中已存在的 `docsmap_init: true` 章节被错误标记为 `/ql-chapter`(index 更新只判断 ID,不读 frontmatter)。

### 新行为

| 触发 | 行为 |
|------|------|
| `npm run docsmap`(无 flag) | 若同 slug 章节已存在,**报错退出**(exit 1) |
| `npm run docsmap -- --force` | 覆盖现有同 slug 章节(保留 ID,只重写内容) |

### 错误信息

```
❌ 章节已存在: chapter-01-qiling-zcode-workflow.md
   本命令是项目初始化入口,每个项目只生成一份文档快照。
   若要重新扫描(项目结构大改后),加 --force:
     npm run docsmap -- --force
```

### 改进

- `scripts/docsmap.mjs`:
  - 新增 `--force` flag 解析
  - 按 slug 匹配已存在章节(替代纯 ID 自增)
  - 拒绝重复时给清晰指引
- README 来源判断修复:读每个章节 frontmatter 的 `docsmap_init: true`,准确标记 `/ql-docsmap` 或 `/ql-chapter`

### 验证证据

| 场景 | 结果 |
|------|------|
| `npm run docsmap`(首次) | ✅ 9/9 通过 |
| `npm run docsmap`(重复) | ❌ **拒绝**(exit 1,无新文件生成) |
| `npm run docsmap -- --force` | ✅ 9/9 通过,只覆盖 chapter-01 |
| 最终 `.qiling/docs/chapters/` | **仅 1 个文件**(chapter-01) |

### 版本号

- `package.json` / `.zcode-plugin/{plugin,capability}.json` / `marketplace.json` (根+镜像):0.5.3 → 0.5.4

## [0.5.3] - 2026-08-31

### 修复:Zcode 插件市场 manifest 缺失

**问题:** `zcode plugin install 075dev/qiling` 报错 `Marketplace manifest not found in git repo`。

**根因:** Zcode 加载 git 仓库作为插件源时,要求仓库**根目录**有 `marketplace.json`(参照 claude-plugins-official 与 zcode-plugins-official 的官方格式)。本仓库之前只有 `.zcode-plugin/{plugin,capability}.json`,缺少根级 `marketplace.json`。

### 新增

- `marketplace.json`(仓库根)—— Zcode 插件市场 manifest:
  - `name`: `qiling-marketplace`
  - `owner`: 指向 075dev
  - `plugins[]`: 1 个 plugin(`qiling`,`source: "./"`)
- `.zcode-plugin/marketplace.json`(镜像副本,部分运行时可能从隐藏目录读取)

### 改进

- `scripts/validate.mjs` 同步:新增 `marketplace.json` 存在性 + 必填字段校验(name/plugins[0].name/source)
- `package.json` / `.zcode-plugin/plugin.json` / `.zcode-plugin/capability.json` 版本号 0.5.2 → 0.5.3

### marketplace.json 关键字段

```json
{
  "name": "qiling-marketplace",
  "owner": { "name": "ZcodePlugin", "url": "..." },
  "plugins": [
    {
      "name": "qiling",
      "source": "./",   // 本地路径模式(自托管仓库)
      "version": "0.5.3",
      "category": "workflow",
      ...
    }
  ]
}
```

### 安装(修复后)

```bash
zcode plugin install 075dev/qiling
# Zcode 读取 marketplace.json → plugins[0].source = "./" → 加载整个仓库
```

### 验证证据

| 验证 | 结果 |
|------|------|
| `npm run validate` | ✅ 0 错误 |
| `npm run verify:flow` | ✅ 20/20 |
| `npm run chapter:render` | ✅ 9/9 |
| `npm run docsmap` | ✅ 9/9 |
| `npm run verify:schema` | ✅ 通过 |

## [0.5.2] - 2026-08-31

### 重大变更:重构为纯 Zcode 插件格式

**问题:** 仓库原使用 GSD Core 的 `capabilities/zcode/{plugin,capability}.json` 嵌套格式,Zcode 插件市场**无法识别**(Zcode 期望 `.zcode-plugin/plugin.json` 作为市场元数据入口)。

**修复:** 迁移至纯 Zcode 插件格式:

| 项 | 旧路径 | 新路径 |
|----|--------|--------|
| 插件清单 | `capabilities/zcode/plugin.json` | `.zcode-plugin/plugin.json` |
| 运行时配置 | `capabilities/zcode/capability.json` | `.zcode-plugin/capability.json` |
| npm main | `capabilities/zcode/plugin.json` | `.zcode-plugin/plugin.json` |
| engines | `gsd:>=0.4.0` | `ql:>=0.5.0` |

### 新增

- `.zcode-plugin/plugin.json` —— Zcode 插件市场元数据(name, version, author, license, keywords, skills, commands, agents, workflows, templates, category=workflow)
- `.zcode-plugin/capability.json` —— 运行时适配配置(id=zcode, role=runtime, artifactLayout 等)

### 改进

- `scripts/validate.mjs` 同步:`capabilities/zcode/*` → `.zcode-plugin/*`
- `package.json` main 字段同步
- `README.md` 顶部新增"安装"段(3 种安装方式 + 5 个命令清单)
- `docs/ARCHITECTURE.md` 目录树同步
- `CHANGELOG.md` 历史项标注已迁移

### 删除

- `capabilities/zcode/plugin.json`(已迁移)
- `capabilities/zcode/capability.json`(已迁移)
- `capabilities/` 目录(整个删除)

### 安装指引

```bash
zcode plugin install 075dev/qiling
# 或
zcode plugin install https://github.com/075dev/qiling
```

### 版本号

- `package.json`:0.5.0 → 0.5.2
- `.zcode-plugin/plugin.json`:0.5.0 → 0.5.2
- `.zcode-plugin/capability.json`:0.4.0 → 0.5.2

## [0.5.0] - 2026-08-28

### 新增功能:`/ql-docsmap` 文档树生成

参考 GSD `map-codebase` 设计,但**产出与 `/ql-chapter` 完全一致格式的文档树**——根据用户决策"结构一模一样才能让工作流最顺畅"。

### 核心定位

| 命令 | 触发 | 数据来源 | 文档树角色 |
|------|------|----------|----------|
| `/ql-docsmap` | 项目初始化 / 接手项目 / 文档树刷新 | **目录扫描**(package.json scripts / 路由 / 事件) | **首章节**(init) |
| `/ql-chapter` | qql-ship 完成后 | OpenAPI + 构建/验证报告 | 后续章节 |

**两者产出布局完全相同**:`.qiling/docs/README.md` + `.qiling/docs/chapters/chapter-NN-*.md`,索引**共享一份**,增量 append。

### 新增

- `commands/ql-docsmap.md` —— 文档树生成命令(支持 `--path`、`--refresh`、`--merge`)
- `skills/ql-docsmap/SKILL.md` —— 文档树技能定义
- `workflows/docsmap.md` —— 文档树工作流(与 chapter 工作流平行)
- `scripts/docsmap.mjs` —— 真实渲染器(端到端,9/9 断言通过)

### 与 GSD map-codebase 的差异

| 维度 | GSD map-codebase | ql-docsmap |
|------|-----------------|------------|
| 产出 | 7 份独立分析报告(STACK/ARCHITECTURE/CONCERNS 等) | 1 章节文档(5 节结构)+ 索引更新 |
| 索引 | 各自独立 | 与 ql-chapter 共享 `.qiling/docs/README.md` |
| 增量 | 整批重建 | 章节 ID 自动从现有最大值 + 1,append |
| 与开发流关系 | 独立产出 | 与 ql-chapter 共用同一文档树 |

### docsmap 提取项(从代码扫描)

- `package.json` 的 scripts(命令清单)
- 路由:`*.routes.*` / `*.router.*` 中的 `app.get/post/put/delete(...)`
- 事件:`*.event.*` / `*.emitter.*` 中的 `emit('user.created')` 等
- 目录树(深度 4,忽略 node_modules / dist / build / .git / .qiling / .planning)

### 7 项端到端断言

| # | 断言 | 结果 |
|---|------|------|
| 1 | 章节文件 ≥ 1 KB | ✅ 3706 字节 |
| 2 | 端点/能力表 ≥ 1 行 | ✅ 1 行 |
| 3 | 目录树图含真实路径 | ✅ |
| 4 | 索引含 chapter 链接 | ✅ |
| 5 | 5 节结构完整(与 ql-chapter 一致) | ✅ |
| 6 | 无未替换占位符 | ✅ |
| 7 | 与 templates/chapter.md 结构对齐 | ✅ 3 关键节标题一致 |

### 改进

- `scripts/validate.mjs` 同步:`expectedCommands` 增加 `ql-docsmap`、`requiredWorkflows` 增加 `docsmap.md`、新增 `scripts/docsmap.mjs` 存在性校验
- `package.json` 新增 npm script `docsmap`、版本号 0.4.1 → 0.5.0

### 验证证据

| 验证 | 结果 |
|------|------|
| `npm run validate` | ✅ 0 错误 1 警告,5 commands / 6 workflows / 11 templates |
| `npm run verify:flow` | ✅ 20/20 |
| `npm run chapter:render` | ✅ 9/9 |
| `npm run docsmap` | ✅ **9/9** |
| `npm run verify:schema` | ✅ 通过 |

## [0.4.1] - 2026-08-28

### 新增:端到端章节渲染验证

`0.4.0` 引入了章节留档模板与工作流,但仅由模板字段名检查覆盖,缺乏"OpenAPI → 章节"的真实渲染证据。本版本补上端到端渲染管线与 7 项断言,使"详细 API"与"详细开发流程"两项能力要求可证。

### 新增

- `scripts/chapter-render.mjs` —— 真实章节渲染器:
  - 读取 `templates/openapi-spec.yaml`(真实 OpenAPI)解析 paths / schemas / 错误响应
  - 模拟 `.planning/build/{skeleton,fill,verification}-report.md` 与 `STATE.md`、`git-log.txt`
  - 产出 `.tmp/chapter-render/chapter-01-demo.md`(271 行/6.2 KB)与 `.tmp/chapter-render/README.md`(31 行)
  - 自动生成 curl / TypeScript / Python 使用示例(从真实 OpenAPI 路径)
  - 端点表、数据模型、错误码表、流程留档均从真实数据填充

### 7 项断言

| # | 断言 | 真实结果 |
|---|------|----------|
| 1 | 端点表行数 ≥ 1 | 5 行(2 个 GET /resources 路径 + 3 个 /resources/{id} 方法) |
| 2 | curl 示例非占位 | 5 条全部含真实路径(`/resources`、`/resources/{id}`)|
| 3 | 数据模型 ≥ 1 | 8 个 schema(Resource / ResourceCreate / ResourceUpdate / Error / 4 错误响应) |
| 4 | 错误码 ≥ 1 | 4 个错误响应(BadRequest / NotFound / Conflict / InternalError) |
| 5 | 流程留档含真实波次 | 波次数 = 1(从 skeleton-report 提取) |
| 6 | 索引含章节链接 | `./chapter-01-demo.md` 链接存在 |
| 7 | 无未替换占位符 | `[N]` / `[M]` / `[K]` / `[hash]` 等 0 处 |

### npm scripts 接入

- `npm run chapter:render` —— 端到端章节渲染
- `npm run verify:flow` —— 三步循环模拟
- `npm run verify:schema` —— config.json schema 校验

### 改进

- `scripts/validate.mjs` 同步:新增 `scripts/{chapter-render,flow-verify,jsonschema-check}.mjs` 存在性校验 + `docs/CHAPTER-ARCHITECTURE.md` 存在性校验
- `package.json` 同步:版本号 0.4.0 → 0.4.1,新增 4 个 npm scripts

### 验证证据

| 验证 | 结果 |
|------|------|
| `npm run validate` | ✅ 0 错误 1 警告(三步循环语义提示) |
| `npm run verify:flow` | ✅ 20/20 通过 |
| `npm run chapter:render` | ✅ **9/9 通过**(端到端) |
| `npm run verify:schema` | ✅ 通过 |

### 版本号

- `package.json`:0.4.0 → 0.4.1

## [0.4.0] - 2026-08-28

### 新增功能:章节留档(`/ql-chapter`)

**核心思想:** 不以任务留档,而以章节留档。一个 ql 循环(讨论→构建→交付)= 一个章节。章节文档既是项目开发流程留档,也是该阶段 API 的开发者文档。

### 新增

- `commands/ql-chapter.md` —— 章节生成命令(支持 `--preview`、`--regenerate-all`)
- `workflows/chapter.md` —— 章节生成工作流实现
- `skills/ql-chapter/SKILL.md` —— 章节技能定义
- `templates/chapter.md` —— 章节文件模板(含 5 节结构)
- `templates/chapter-index.md` —— `.qiling/docs/README.md` 索引模板
- `docs/CHAPTER-ARCHITECTURE.md` —— 章节留档架构说明
- 章节生成跳接:`workflows/ship.md` 末尾追加"步骤 2.5 生成章节留档",自动调用 `/ql-chapter`

### 章节产出布局

```
.qiling/                                    # 章节留档根目录
├── README.md                               # 章节索引(门户型文档)
└── docs/
    └── chapters/
        ├── chapter-01-user-center.md       # 第 1 章
        ├── chapter-02-order-center.md      # 第 2 章
        └── chapter-NN-*.md                 # ...更多
```

### 章节文件结构

- §一 **API 详细文档**(端点 + schema + 错误码 + 使用示例:curl/TS/Python)
- §二 **开发流程留档**(阶段时序图 + build 报告摘要 + git 历史)
- §三 **与上一章节对比**(新增/修改/删除的 API + 迁移指南)
- §四 **关联文档链接**
- §五 **变更日志**

### 触发时机

- 默认:`/ql-ship` 完成后自动调用 `/ql-chapter`
- 手动:`/ql-chapter` 独立触发
- 模板变更后:`/ql-chapter --regenerate-all` 批量重生

### 改进

- `scripts/validate.mjs` 同步:`expectedCommands` 增加 `ql-chapter`、`requiredWorkflows` 增加 `chapter.md`、`requiredTemplates` 增加 `chapter.md` 与 `chapter-index.md`
- `scripts/flow-verify.mjs` 扩展:新增 8 项章节生成门控(章节 ID、§一/§二结构、索引链接等),从 12/12 提升至 **20/20**

### 版本号

- `package.json`:0.3.0 → 0.4.0
- `capabilities/zcode/plugin.json`(已迁移至 `.zcode-plugin/plugin.json`):0.3.0 → 0.4.0
- `capabilities/zcode/capability.json`(已迁移至 `.zcode-plugin/capability.json`):0.3.0 → 0.4.0,engines.gsd:>=0.3.0 → >=0.4.0

## [0.3.0] - 2026-08-28

### 重大变更
- **品牌重命名:** 插件从 `zcode-gsd-workflow` 改名为 **器灵**(英文 `qiling`)
- **命令前缀:** `zgsd-*` → `ql-*`(如 `/ql-discuss`、`/ql-build`、`/ql-ship`)
- **子智能体前缀:** `ql-design-coach` → `ql-discuss-coach` 等
- **worktree 路径:** `.git/ql/worktrees` → `.git/ql/worktrees`

### 修复(来自 P1 缺口)
- **P1-1 修复:** `capability.json` 中 `localConfigDir` 改为 `.planning`、与全局 `.zcode` 区分;`artifactLayout.local` 不再与 `global` 重复,改为本地模板/状态专用布局
- **P1-2/3 修复:** 子智能体文件名统一为连字符 `ql-*`,消除原 `_`/`-` 混用
- **P1-4 修复:** `capability.json` 引用的两个 converter 已补实现:
  - `scripts/convertClaudeCommandToClaudeSkill.mjs`
  - `scripts/convertClaudeAgentToZcodeAgent.mjs`
- **P1-5 修复:** `commands/ql-discuss.md` 的 `requires` 改为 `[ql-ship]`(循环声明,移除反向依赖)
- **P2-7 修复:** 补 `templates/config-schema.json`(Draft-07),`config.json` 的 `$schema` 引用可解析
- **P2-9 修复:** `installSurface` 改为 `declarative-full`,与完整 `artifactLayout.local` 自洽
- **P2-11 修复:** README/ARCHITECTURE 中目录树、示例统一为 `ql-*`

### 新增
- `scripts/rename.mjs` 一次性改名脚本(用于未来批次重命名)
- `scripts/convertClaudeCommandToClaudeSkill.mjs`(Claude 命令→Skill 转换器)
- `scripts/convertClaudeAgentToZcodeAgent.mjs`(Claude Agent→Zcode Agent 转换器)
- `templates/config-schema.json`(JSON Schema for config.json)
- `LICENSE`(MIT)
- `CHANGELOG.md`(本文档)
- `.gitignore`

### 改进
- `scripts/validate.mjs` 强化校验:
  - 同时识别 `ql-<kebab>` 与 `ql_<snake>` 两种命名变体
  - 校验 `parallelization.wave_timeout_minutes` / `worker_timeout_minutes` / `worker_retry_count` / `merge_strategy` 字段
  - 校验 `templates/config.json` 的 `$schema` 引用存在
  - 校验 `capability.json` 的 `converter` 引用可在 `scripts/` 下找到实现
  - 校验 `commands/ql-design.md`(现已重命名)不应依赖构建命令

## [0.2.0] - 之前

- 初次发布 `zcode-gsd-workflow` 插件骨架
- 三命令循环(讨论→构建→交付)
- 3 个子智能体(discuss-coach + builder-coordinator + builder-worker)
- 4 个工作流(discuss / build-skeleton / build-fill / ship)
- 8 个工件模板
- Walking Skeleton + 波次并行策略

---

## 命名约定(0.3.0 起固定)

- 插件名:`器灵` (英文 `qiling`,npm 包 `@qiling/zcode-workflow`)
- 命令前缀:`ql-`(如 `ql-discuss`、`ql:discuss`、`ql-builder-coordinator`)
- worktree 路径:`.git/ql/worktrees/`
- 分支命名:`ql/wave-<N>/<task-id>`
- 状态机版本键:`ql_state_version: '1.0'`

不要回退到 `zgsd-*` 前缀,以保持仓库内一致。