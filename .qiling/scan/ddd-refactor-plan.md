# DDD 重构方案(qiling)

> 由 `/ql-ddd` 生成于 2026-12-05,数据源 `.qiling/scan/ddd-report.json`(综合 90/100,等级 A)。
> **本方案只诊断与建议,不修改任何业务代码**;落地改造走 `/ql-add` 或 `/ql-replace`。
> 每条建议均可追溯到报告中的具体 finding;无法判定项显式标注"需人工确认"。

## 一、现状评分与主要病灶

| 维度 | 得分 | 问题数 |
|------|------|--------|
| 限界上下文边界(boundaries) | 100 | 0 |
| 分层与依赖方向(layering) | 60 | 1 |
| 战术建模要素(tactical) | 100 | 0 |
| 通用语言一致性(ubiquitous) | 100 | 0 |

**综合:90/100(等级 A),问题 critical 0 / warning 0 / info 1。**

病灶清单(按 severity 降序,仅 1 条):

| 级别 | 规则 | 位置 | 问题 | 报告建议 |
|------|------|------|------|----------|
| 🔵 info | `no-layer-structure` | `manifest.modules[].path` | 未从模块路径识别出 domain / application / infrastructure 分层结构,无法评估依赖方向 | 若采用 DDD 分层架构,建议目录体现分层 |

**诚实边界(报告 unverified):** "未识别分层目录,依赖方向检查未执行"——即 layering 的 60 分是**"无法检查"的扣分,不是"检查出问题"的扣分**。本次审阅并未发现任何反向依赖或循环依赖证据,以下方案也不假设其健康。

## 二、诊断结论与目标结构

### 2.1 核心判断:本项目不是 DDD 分层应用,`no-layer-structure` 属形态预期,非病灶

manifest 中的 4 个顶层模块按**交付物类型**分包,这是 ZCode 插件的合理形态,而非"限界上下文被技术层切碎":

| 模块 | 角色 | 依赖(manifest `depends_on`) |
|------|------|------------------------------|
| `skills/` | 命令面(12 个工作流技能,实盘 2026-12-06) | workflows, scripts, mcp |
| `workflows/` | 规程层(14 份流程编排文档,实盘 2026-12-06) | scripts |
| `scripts/` | 确定性脚本(20 个纯 ESM CLI 工具,实盘 2026-12-06) | mcp, skills, workflows |
| `mcp/` | MCP stdio 服务端(含 vendored mermaid) | (无) |

DDD 的 `domain → application → infrastructure` 单向判据针对的是业务系统分层;对命令式 CLI 插件强行引入 `src/domain` 等目录属于**伪改造**:不消除任何真实病灶,反而破坏"零依赖、脚本自包含"的技术栈红线。因此本方案**不建议任何目录层级的结构性重构**。

### 2.2 目标结构:维持现状 + 消除一处信息缺口

```mermaid
graph TD
    skills["skills/ 命令面"] --> workflows["workflows/ 规程"]
    skills --> scripts["scripts/ 确定性脚本"]
    skills --> mcp["mcp/ 服务端"]
    workflows --> scripts
    scripts -. "文档读取/安装/校验(待定性)" .-> skills
    scripts -. "文档读取/安装/校验(待定性)" .-> workflows
    scripts -. "vendored mermaid 复用(待定性)" .-> mcp
    mcp --> vendored["mcp/vendor/(mermaid)"]
```

实线为目标保持的引用方向;虚线是 manifest `depends_on` 里记录的**反向边**(scripts → skills / workflows / mcp),即唯一需要人工定性的部分(见任务 1)。

### 2.3 备选路线:领域化目标形态(供对比决策,非默认建议)

> 2026-12-05 复核补充:初版方案未展开"若领域化,上下文如何划分",压缩了决策空间;本节补齐,选择权在用户。

基于 manifest 12 个 feature 与 `scripts/` 20 个实际文件,本仓库**存在真实的限界上下文候选**:

| 候选上下文 | 现有文件(manifest feature 印证) |
|------------|--------------------------------|
| 文档树域 docs | docsmap.mjs、docsmap-manifest.mjs、docsmap-test.mjs、chapter-render.mjs(跨语言文档树生成与实盘证据校验) |
| 契约校验域 contract | validate.mjs、jsonschema-check.mjs、flow-verify.mjs(插件校验与 schema/流程断言) |
| 审阅域 review | ddd-review.mjs、review-pack.mjs、blast-radius.mjs(DDD 审阅 / 评审打包 / 爆炸半径) |
| 变更域 change | change-delta.mjs(增量变更分析) |
| 交付/发版域 delivery | migrate.mjs、build-prep.mjs、rename.mjs(工件迁移、发版五处同步) |
| 安装分发域 install | install-workflows.mjs、agents.mjs、convertClaude*.mjs(工作流安装、AGENTS 渲染、格式转换) |
| 面板域 panel | build-panel.mjs、ui-smoke.mjs、mcp/vendor(单文件内联 UI 与冒烟) |

三条路线对比:

| 路线 | 内容 | 执行方式 | 代价与风险 |
|------|------|----------|-----------|
| **A 维持现状**(初版建议) | 只做任务 1 人工定性反向边 | 无 | 零;边界信息已由 blast-radius.mjs 量化管理 |
| **B 轻量领域化** | 不动物理目录,把上表"上下文归属"显式登记进 manifest(或文档树),让"目录扁平但上下文清晰";审阅脚本可据此做更精确的边界检查 | `/ql-add`(纯追加) | 小;仅数据与脚本判定增强,迁移面为零 |
| **C 完整领域化** | `scripts/` 物理目录按上下文重组(docs/ contract/ review/ … + shared/) | `/ql-replace`(结构替换) | 大:package.json 14 条 scripts、AGENTS.md 管控块、契约 33 端点路径、docsmap 索引、各 `*:test` 断言、workflows/*.md 引用、mcp 资源定位全部联动,五处同步压力与 C9(存量不误伤)风险高;20 个文件规模下边际收益有限 |

**本方案的建议仍是路线 A 或 B**;路线 C 诚实标注代价后交由用户决策,不因"DDD 审阅"名义自动升级改造范围。

## 三、分步改造任务清单

### 任务 1:定性 manifest 反向依赖边(人工确认,**零代码改动**)

- **目标:** 消除报告 unverified 项背后的信息缺口。manifest 记录了 `scripts → skills`、`scripts → workflows`、`scripts → mcp` 三组反向边,与 skills/workflows → scripts 形成模块级环;初步解释是"脚本读取/校验/安装文档(数据)"与"复用 vendored mermaid 产物"的关系,**而非运行时循环依赖**——此解释需人工确认。
- **涉及文件:** 无代码;结论可追加至 `.qiling/planning/context/decisions.md`(append-only)或本方案备注区。
- **验收标准:** 三组边各有一句定性结论(如"verify:flow 读 workflows/*.md 校验,属工具→数据关系,非运行时依赖")。
- **风险与回滚:** 无;纯文档定性,随时可修正。
- **执行方式:** 主会话直接完成即可,无需派发。
- **标注:需人工确认**(源自报告 unverified:"依赖方向检查未执行";本方案不假设其健康)。

### 任务 2(可选):让 `/ql-ddd` 感知项目形态,而非对非分层项目一律扣分(纯追加 → 走 `/ql-add`)

- **目标:** 响应唯一 finding(`no-layer-structure`)的根因——当前 `ddd-review.mjs` 的 layering 判据只有"识别 domain/application/infrastructure 目录"一条路径,对 CLI 插件形态只能输出"未识别 + 依赖方向未检查"。可增加**形态判定**:识别为命令式插件/CLI 时,layering 改按"命令面 → 脚本层 → 服务端"的单向性判分,并把无法判定的边显式写进 unverified 而非扣分了事。
- **追溯:** 直接对应报告 finding `layering/no-layer-structure` 与 unverified 项;不新增任何其他范围。
- **涉及文件:** `scripts/ddd-review.mjs`、契约 `.qiling/planning/context/openapi.yaml` 的 `/scripts/ddd-review` 端点(契约先行)、`ddd:test` 回归断言。
- **执行方式:** **纯追加新判定分支,走 `/ql-add`**;若后续决定替换既有判分逻辑则升级为 `/ql-replace`。
- **验收标准:** 对本仓库重跑审阅时,layering 维度给出形态适配的显式结论(而非"未识别分层"扣分),unverified 项改写为更精确的"XX 边未定性"或消除;`npm run ddd:test` 全绿。
- **风险与回滚:** 判分规则变更会移动评分基线(0.31.0 已做过两轴三档重构,需延续其判据风格);回滚 = 还原脚本与契约端点描述。**是否做由用户决定**——当前 90/A 的评分本身已不构成改造压力。

## 四、复核方式

- 任务 1 完成后重跑 `/ql-ddd`:预期 `total_score` 不变(信息定性不改变脚本判分),但本方案 2.2 的虚线边定性可落入决策账本供后续审阅引用。
- 任务 2 落地后重跑 `/ql-ddd`:预期 layering 维度不再因"未识别分层目录"固定扣分,`unverified` 列表更精确;对比 `severity_counts` 应保持 critical 0 / warning 0。
- 复核闭环原则:确认结构健康度真实提升,而非仅把问题移动到 unverified 里。

---

## 方案备注(执行留痕区)

- [2026-12-05] 初版方案生成:综合 90/100(等级 A),唯一 finding 为 info 级 `no-layer-structure`;结论为不建议结构性重构,任务 1(人工定性)/ 任务 2(可选演进)均未执行。
- [2026-12-06] 复跑留痕:源码演进至 0.34.0 后重跑 `/ql-ddd`,结论与初版完全一致(90/A、critical 0 / warning 0 / info 1),方案正文复核后仍然成立;顺手校正 2.1 表格数字至实盘(skills 12 / workflows 14 / scripts 20)。manifest.json 拆解自 2026-12-01(0.26.0 前),模块边界与依赖边未漂移、67 条 file:line 锚点经 docsmap 实盘校验全绿,故本轮未强制重扫;职责文本中的数量描述待下次 `/ql-scan --force` 更新。
- [2026-12-06] **任务 1 完成(用户确认)**:manifest 中 `scripts → skills / workflows / mcp` 三组反向边定性为**工具→数据关系**——scripts 读取/校验/安装 skills 与 workflows 的文档工件并复用 mcp 的 vendored 产物(mermaid/js-yaml),属数据流向,非运行时循环依赖;模块级"skills↔scripts 双向环"据此消除。此定性供蓝图 T2(上下文协作机制)引用。
