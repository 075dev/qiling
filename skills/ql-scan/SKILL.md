---
name: ql-scan
description: "通用项目解析与文档树生成——跨语言拆解项目的功能、模块与 API（不限 Node.js/Web），产出与 /ql-doc 同格式的教科书式文档树(.qiling/docs/)"
---

<runtime_note>
**Zcode:**
- **语言与生态无关**：支持任意语言项目（Python、Go、Rust、Java/Kotlin、C/C++、C#/.NET、Unreal Engine、Node.js/TS、Ruby/PHP/Swift、多语言 Monorepo 等）
- **两段式架构**：阶段 A 由 AI 深度阅读项目源码拆解功能/模块/API 写入 `.qiling/scan/manifest.json`；阶段 B 由 `scripts/docsmap.mjs --manifest` 做实盘证据校验、确定性渲染文档树与共享索引 `.qiling/docs/README.md`、保留 `manual` 块与密钥扫描
- **ZCode Dynamic Workflow 联动（默认启用）**：用户调用本技能即视为授权启动动态工作流——**优先按名调用** `CreateWorkflow({ saved: { name: "ql-scan", args: { force } } })`（saved 免加载 dynamic-workflows 技能、免占位符渲染，最稳）；仅当按名调用失败时回退 `CreateWorkflow({ path: "<插件路径>/templates/workflows/ql-scan.dwf.ts", args: { force } })`（path 方式须先加载 dynamic-workflows 技能）。获得阶段图确认、模块并行看板与自动修复闭环。
- 文档树产出与 `/ql-doc` 共用同一索引 `.qiling/docs/README.md`，可直接在可视化文档面板中阅读
- 断言与实盘证据校验不全绿不得交付
</runtime_note>

<context>
**触发场景:**
- 接手已有项目（无 `.qiling/`，无 OpenAPI，任意编程语言/框架）
- 需要全面拆解项目的功能域、模块架构与依赖、对外 API/接口清单
- 项目结构大改后刷新文档树（`--force`）

**与 `/ql-doc` 关系:**
- `ql-scan` = 初始化/全项目解析入口（读代码 → 拆解功能/模块/API → 文档树）
- `ql-doc` = 持续交付入口（读 OpenAPI + 构建报告 → 追加功能章节）
- 两者产出**结构完全一致**，索引合并为同一份
</context>

<objective>
跨语言解析整个项目，拆解项目的**功能（Features）**、**模块（Modules）**与**API/接口（APIs）**，产出教科书式项目书：

- **结构化解析清单**：`.qiling/scan/manifest.json`（含项目全貌、模块拓扑、功能域、全类型 API 清单，每条强制带实盘 `文件:行号` 证据）
- **起步章**：`.qiling/docs/chapters/chapter-01-<slug>.md`（项目全景、技术栈、构建/运行命令、模块架构与依赖 Mermaid 图、功能域总览、API 总览、目录树）
- **功能域章**：`.qiling/docs/chapters/chapter-NN-<feature>.md`（一章 = 一个功能域：职责、归属模块、该功能下全部 API/接口清单与证据、归属文件清单）
- **索引文件**：`.qiling/docs/README.md`（全书目录，按篇分组，与 `/ql-doc` 共享）

**严谨性五铁律（脚本门控强制执行，违反即失败）：**

| # | 铁律 | 落地方式 |
|---|------|----------|
| 1 | **实盘证据锚点** | 每条 API（以及关键模块/功能/入口）必须带 `相对路径:行号`；`docsmap.mjs --manifest` 会**实盘检查文件存在且行号在文件行数范围内**，任何幻觉行号直接报错拦截 |
| 2 | **未检出显式声明** | 确实不存在的维度写入 `not_detected`（含原因与建议），严禁编造 |
| 3 | **不画假图** | 模块依赖 Mermaid 图仅在 `modules[].depends_on` 有真实依赖边时绘制，且目标模块 ID 必须真实存在 |
| 4 | **新鲜度戳** | frontmatter `last_mapped_commit` 由脚本写入，索引据此提示过期 |
| 5 | **人工保护区与密钥门控** | `<!-- manual:ID -->` 块在 `--force` 重扫时原样保留；产出全量正则密钥扫描，命中即失败 |

**API 覆盖范围（不限于 HTTP）：**
`http`（REST/GraphQL/WS）、`rpc`（gRPC/Thrift/IPC）、`cli`（子命令/参数）、`sdk`（导出函数/类/Trait/C++ UFUNCTION 等）、`event`（事件/消息队列/Webhook/Signal）、`command`（插件命令/MCP Tool）、`hook`（生命周期钩子/扩展点）、`other`。

**产出:**
- `.qiling/scan/manifest.json`
- `.qiling/docs/README.md`
- `.qiling/docs/chapters/chapter-01-*.md` 及各功能域章 `chapter-NN-*.md`

**下一步:** 可在 ZCode 中说"打开文档面板"浏览项目书，或进入 `/ql-design` 基于拆解出的功能与 API 冻结契约。
</objective>

<execution_context>
@../../workflows/scan.md
@../../scripts/docsmap.mjs
@../../scripts/docsmap-manifest.mjs
</execution_context>

<process>
**优先走动态工作流（默认）**：按名调用 `CreateWorkflow({ saved: { name: "ql-scan", args: { force } } })`——工作流执行两段式全流程（AI 并行勘察拆解 manifest → docsmap 实盘校验与确定性渲染），基本全自动、无交互段；工作流返回后主会话核对产出（文档树 + 索引）并向用户汇报分章结果。
**回退（内联执行）**：按名调用失败或用户明确要求内联时，严格按 `workflows/scan.md` 两段式执行：
1. 阶段 A：跨语言勘察项目结构、构建配置与真实源码（大项目按顶层模块并行派发子 Agent），拆解项目全貌、模块、功能与 API，写入 `.qiling/scan/manifest.json`（每条必须有真实 `文件:行号`）。
2. 阶段 B：运行 `node <插件路径>/scripts/docs/docsmap.mjs --root . --manifest .qiling/scan/manifest.json [--force]` 完成实盘证据校验、确定性渲染、索引合并与全套门控。若校验报行号越界或文件不存在，立即核对源码修正 `manifest.json` 并重跑，直到全绿。
</process>
