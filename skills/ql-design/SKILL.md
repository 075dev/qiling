---
name: ql-design
description: "讨论驱动开发——对话产出 OpenAPI 3.1 契约 + Mermaid 事件流程图,作为 AI 自动构建的输入"
argument-hint: "[--auto]"
allowed-tools:
  - Read
  - Bash
  - Write
  - Glob
  - Grep
  - AskUserQuestion
---

<runtime_note>
**Zcode:** 用 `AskUserQuestion` 多选题;自由文本对话直接输出。

**Never-Ask 降级:** 若 `AskUserQuestion` 不可用或被拒,仅对当前决策自决:选证据支持的推荐项/最小范围项,绝不自批破坏性操作,并说明理由。仅对该决策有效,后续决策照常提问。
</runtime_note>

<context>
**标志:**
- `--auto` —— 自动模式。生成 API 与流程的"最小可工作集",不询问细节。

**讨论阶段编号:**
- 若 `.qiling/planning/STATE.md` 已存在 → 读 `current_phase`
- 否则 → 1

**Orient 优先:** 提问前先勘察仓库(package.json、README、近期提交)——技术栈、领域命名、当前方向直接采用,只问真正的产品决策。绝不问环境已经能回答的问题。
</context>

<objective>
通过对话讨论,产出**机器可执行的规范**:

1. **OpenAPI 3.1 契约** —— 描述所有 API 端点
2. **Mermaid 事件流程图** —— sequenceDiagram + stateDiagram

**讨论清单:**

| 主题 | 关键问题 |
|------|----------|
| 用户旅程 | 谁会调用 API?目标是什么? |
| 核心 API | 需要哪些端点?请求/响应是什么? |
| 错误模型 | 哪些错误码?响应结构? |
| 事件流 | 哪些组件发消息?消息契约是什么? |
| 状态变化 | 哪些对象有生命周期?状态机是什么? |
| 数据模型 | 主要实体有哪些?它们的关系? |

**DDD 适配判定（D22，主题「数据模型」结束前必做一次）：**

```bash
node <插件路径>/scripts/ddd-review.mjs --assess --json --feature "<功能描述>" \
  --endpoints "<本次端点>" --entities "<本次实体>"
```

- 脚本只出两轴确定性信号与三档建议——**领域化(domain)**(业务专属概念还是技术支撑)与**收束需要(entry)**(多入口写同一批对象、需统一收束出入口)；三档 **full**(核心域,全套战术模式)/**light**(支撑域,简单模型+单收束点)/**avoid**(通用域/CRUD/技术模块)，**业务语义由 AI 结合讨论判定**
- 判定后写入 `config.json` 的 `ddd` 段：`full`/`light` → `enabled=true` + 对应 `mode`；`avoid` → `enabled=false` 留痕。均记 `scope`/`verdict`/`assessed_at`
- **按功能判定，不是项目开关**：同一项目里不同功能可各自决定，未开启时后续 build/review/doc 完全不受影响
- 判定为 full/light 时追加追问（light 只问前三问）：**聚合边界(成员判据=独立生命周期)**、**收束入口**、**通用语言**、不变式、实体 vs 值对象(默认值对象,按需升级)、跨聚合协作

**不要讨论:**
- 代码风格
- 测试细节
- 文件组织(由 AI 决定)

**产出:**
- `.qiling/planning/context/openapi.yaml`(已存在时**就地修订**,不另建第二份规范)
- `.qiling/planning/context/event-flow.md`(同上)
- `.qiling/planning/context/decisions.md`(决策轨迹:每个非显然设计选择留痕 decision/reason/alternatives/tradeoff,append-only)
- `.qiling/planning/STATE.md` 更新

**交互面板（讨论期可视化伴侣，D15）：**
- **讨论中实时看图**：遇到架构分层、时序流转、状态机转换或多方案流程对比时，把草稿写入 `.qiling/planning/context/design-draft.md`（含方案对比卡与 Mermaid 图），立即调用 MCP 工具 `ql_design_panel({ tab: "draft" })` 展示给用户看图拍板（文字 scope/权衡留在终端 `AskUserQuestion`）。
- **冻结后展示**：契约与流程图冻结/修订后，清理临时 `design-draft.md` 并调用 `ql_design_panel({ tab: "contract" })` 展示正式端点、schema 与流程图。面板只读，不修改工件。

**下一步:** `/ql-build`
</objective>

<execution_context>
@../../workflows/design.md
@../templates/openapi-spec.yaml
@../templates/event-flow.md
@../templates/decisions.md
</execution_context>

<process>
端到端执行。
保留所有工作流门控。
</process>