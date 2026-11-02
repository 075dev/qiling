---
chapter_id: "chapter-03"
title: "ql-design · 讨论驱动设计"
feature: "ql-design"
part: "第二篇 · 主线循环"
generated_at: "2026-10-06T12:58:46Z"
generated_by: "器灵工作流 v0.20.0 / 教科书汇编"
ql_version: "0.20.0"
last_mapped_commit: "5c37f001ae2f639ef9a219e8ad80fcf1a70f1eac"
status: "current"
---

# 第 03 章 · ql-design(讨论驱动设计)

> 本章是技能 `ql-design` 的功能章,正文永远反映**最新状态**;该技能的历史变更见附录 B 演进史。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 通过对话讨论,把"想做什么"变成**机器可执行的规范**——OpenAPI 3.1 契约 + Mermaid 事件流程图 + 决策轨迹,作为后续自动构建的唯一输入。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** ql-design 讨论什么、不讨论什么;产出的四件套工件;冻结门与非 HTTP 项目的契约转译;为什么"决策轨迹"要满足三条硬标准。
- **前置章节:** 第 02 章(核心概念)。
- **读法:** 第一次用器灵 → 通读;老手 → 只看 §三 使用说明。
<!-- /manual:syllabus -->

## 一、这个功能是什么

ql-design 是主线循环的第一步:**先讨论,后编码**。它通过结构化对话澄清六个主题,把模糊需求凝固为机器可执行的规范:

| 讨论清单(要谈的) | 不讨论(AI 自己定) |
|---|---|
| 用户旅程(谁调用、目标是什么) | 代码风格 |
| 核心 API(端点、请求/响应) | 测试细节 |
| 错误模型(错误码、响应结构) | 文件组织 |
| 事件流(谁发消息、消息契约) | |
| 状态变化(生命周期、状态机) | |
| 数据模型(实体与关系) | |

在循环中的位置:`ql-design` → `ql-build`(消费契约)→ `ql-deliver`。契约是**单一可信源**:构建按它实现,验证按它验收,项目书按它渲染。

## 二、快速上手

1. 在项目根运行 `/ql-design`
2. 逐个回答讨论清单里的六个主题(说人话即可,AI 转译成契约)
3. 结束时检查四件套产出:

```text
.qiling/planning/context/openapi.yaml    ← 机器可读契约(已存在时就地修订,不另建第二份)
.qiling/planning/context/event-flow.md   ← 事件流程图(sequenceDiagram + stateDiagram)
.qiling/planning/context/decisions.md    ← 决策轨迹(每个非显然选择留痕)
.qiling/planning/STATE.md                ← 状态锚点更新
```

## 三、使用说明

- **产物纪律:** openapi.yaml / event-flow.md 已存在时**就地修订**;decisions.md 是 append-only 账本,永不重写历史。
- **冻结门:** 讨论结束前两道检查——歧义度门限(不达标继续讨论)与**棕地检测**(契约项在存量代码已有实现时,必须落 spec-as-is 决策,见 §五 D4)。
- **非 HTTP 项目转译表:** 插件/CLI/MCP 型项目按转译表落契约字段:`servers` → 宿主入口(如 `zcode-plugin://qiling`)、`paths` → 能力标识、`responses` → 返回值与错误通道;`info.description` 首行声明"非 HTTP 项目,契约字段按转译表理解"。
- **上下游:** 消费用户输入;产出供 `/ql-build`(协调器与 worker 理解设计意图)、`/ql-fix`(判定"是缺陷还是设计如此")、独立评审(评审设计参照)。

## 四、工作原理

1. **对话 → 契约:** AI 把讨论答案转译为 OpenAPI/Mermaid;每个端点、错误码、事件都可被后续阶段机器比对。
2. **决策轨迹的十二条纪律:** 编号单调递增不复用;推翻旧决策走"取代"流程(旧行标 `superseded(取代者:D-N)`),因为**旧决策的分析过程是历史事实,删了它,后来者会重蹈覆辙**。
3. **决策质量三条硬标准:** reason 必须绑定本次讨论的具体事实(不写"更优雅");alternatives 必须是真实考虑过的选项(不是稻草人);tradeoff 必须写清真实代价(不写审美托词)。

## 五、原理与设计取舍

(汇编自 `.qiling/planning/context/decisions.md` D1-D6,均为 2026-09-20 器灵自身设计时记录)

| # | 决策 | 为什么 | 代价 |
|---|------|--------|------|
| D1 | 器灵自身契约 = 全量 spec-as-is(不改任何实现) | v0.16.0 当日刚发,存量已全且无待设计新功能;先落基线 | 20 端点一次性回填,体量大 |
| D2 | 覆盖面 = 13 命令 + 7 npm 脚本两层;4 个 agent 不进 paths | 用户面与维护者面是两个真实调用方;agent 是内部派发组件,混入会让 /ql-add 误把它当可加端点 | 脚本端点需随演进手动同步契约 |
| D3 | 4 个旧别名命令收录并标 deprecated | 它们是存量可触发行为,忠实收录让构建与评审把它们当"存量不回归"对象 | 契约多 4 个仅转发条目 |
| D5 | servers 转译为 `zcode-plugin://qiling` | 沿用 vscode:// / bin:// 转译惯例;写 http://localhost 会误导 worker,省略 servers 会丢宿主信息 | 非标准 scheme,仅器灵链路内自洽 |
| D6 | ql-next 唯一 GET,其余全 POST | 动词 = 操作语义:ql-next 自我声明"只读零副作用",是唯一查询语义 | 消费方需注意 GET 不产工件 |

(D4 棕地决策见第 04 章 §五。)

## 六、实战案例

**器灵自身(2026-09-20):** 对 v0.16.0 的存量(13 命令 + 7 脚本)做全量 spec-as-is 契约:20 端点、冻结门歧义度 0.13、6 条决策(D1-D6)、2 轮独立评审收敛(round 1 抓出 StateStatus 漏项与 verification 缺 `verified_at_commit`,round 2 通过)——`/ql-design` 在"棕地存量"上落基线的完整示范。

## 本章小结

<!-- manual:summary -->
- ql-design 的产出不是文档,是**机器可执行的规范**:后续构建、验证、评审、文档全部消费它。
- 讨论有清单(6 谈 3 不谈);决策有轨迹(三硬标准 + 取代流程);非 HTTP 项目有转译表。
- 已存在就修订,永远只有一份规范。
<!-- /manual:summary -->

## 掌握自检

- [ ] 能说出讨论清单的"6 谈 3 不谈"
- [ ] 能指出四件套工件的路径,并解释为什么 openapi.yaml 不允许有第二份
- [ ] 能复述决策轨迹的三条硬标准

## 下一章

<!-- manual:next -->
- 规范就绪,进入第 04 章 `ql-build`:契约自动变成可工作的代码。
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

- 定义:`skills/ql-design/SKILL.md` · 流程:`workflows/design.md` · 模板:`templates/openapi-spec.yaml`、`event-flow.md`、`decisions.md`
- 契约锚点(器灵自身):`.qiling/planning/context/openapi.yaml`(design 命令群,POST;ql-next 唯一 GET)

## 附录 B · 功能演进史

| 版本 | 日期 | 该功能发生了什么 | 证据 |
|------|------|------------------|------|
| 0.16.0 | 2026-09-20 | 非 HTTP 项目一等公民:勘察新增项目形态判定,契约转译表(servers/paths/动词),冻结门新增棕地检测 | CHANGELOG 0.16.0 P3 |
| 0.12-0.14 | 2026-09 | 讨论清单结构化 + 决策轨迹机制(decision/reason/alternatives/tradeoff 四字段账本)成形 | CHANGELOG 历史段 |

## 附录 C · 数据来源与验证

- **来源:** `skills/ql-design/SKILL.md`、`workflows/design.md`、`templates/openapi-spec.yaml` 头部转译说明、`decisions.md` D1-D6、CHANGELOG。
- **变更日志:** 2026-10-06 由教科书汇编初次生成。
