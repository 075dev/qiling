---
chapter_id: "chapter-13"
title: "可视化面板 · 契约/流程图与文档"
feature: "可视化面板"
part: "第五篇 · 可视化面板"
generated_at: "2026-10-11T00:00:00Z"
generated_by: "器灵工作流 v0.23.0 / ql-add add-002 章节同步"
ql_version: "0.24.0"
last_mapped_commit: "9773d67"
status: "current"
---

# 第 13 章 · 可视化面板(契约/流程图 + 文档)

> 本章是插件 UI 可视化能力(两个面板)的功能章,正文永远反映**最新状态**;历史变更见附录 B。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 把器灵的规划工件与文档树从"只能读文本"升级为"宿主内可交互"——契约面板(0.22.0)可视化 ql-design 产出的 OpenAPI 契约与 Mermaid 流程图,文档面板(0.24.0)把 `.qiling/docs/` 项目书渲染成三栏可视化文档;两者共用同一个零依赖 MCP 服务。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 器灵两个 UI 面板的定位与分界;UI Plugin(surface/资源/工具)三层架构;为什么 markdown 渲染要自写渲染器而不是引库;数据三通道(资源读取/工具兜底/浏览器回退)的优先级。
- **前置章节:** 第 03 章(ql-design 产出契约)、第 09 章(ql-doc 产出章节文档)。
- **读法:** 想看契约/流程图 → §二 面板一;想读项目书/章节 → §二 面板二;想了解实现取舍 → §四。
<!-- /manual:syllabus -->

## 一、这个功能是什么

器灵 0.22.0 起随 ZCode UI Plugin 能力(v3.15.1)提供两个交互面板,共用 `qiling-ui` MCP 服务(零依赖 Node stdio,`mcp/server.mjs`):

| 面板 | surface | 可视化对象 | 数据源(每次现算,不缓存) |
|------|---------|-----------|--------------------------|
| 契约面板 | `design` | OpenAPI 契约(按 tag 分组端点、$ref 展开、方法徽标)+ Mermaid 事件流程图 + STATE 阶段状态 | `.qiling/planning/context/{openapi.yaml,event-flow.md}` + `STATE.md`(server.mjs:189 起 `buildPanelData`) |
| 文档面板 | `docs` | 项目书文档树(篇目章节树 → markdown 正文 → 本页目录,mermaid 直渲,跟随明暗主题) | `.qiling/docs/README.md` + `chapters/*.md`(server.mjs:355 起 `buildDocsData`) |

两个面板同构:一个单文件 HTML 资源(`ui://qiling/panel.html` / `ui://qiling/docs.html`,构建期把 CSS/JS/mermaid 内联)+ 一个数据资源(`ql://panel/data.json` / `ql://docs/data.json`)+ 一对工具(打开面板的 `ql_design_panel` / `ql_docs_panel` 带 `_meta.ui.surface`,数据兜底的 `ql_panel_data` / `ql_docs_data`)。

**分界(不要串门):** 面板是**只读视图**,不修改任何工件;修改契约走 /ql-design 或 /ql-add,修改文档树走 /ql-doc 或 /ql-scan。

## 二、快速上手

1. **方式一(推荐):让模型调用** —— 对会话说"打开契约面板"或"打开文档面板",模型调用 `ql_design_panel` / `ql_docs_panel`,宿主即打开交互面板并返回概要(端点数/流程图数/章节数/篇目数)。
2. **方式二:侧栏手动** —— 桌面端会话侧栏点开「器灵契约面板」/「器灵文档面板」(manifest `ui.surfaces`,`availability: session`)。
3. **前置** —— 插件 ≥ 0.22.0(契约面板)/ ≥ 0.24.0(文档面板);工作区存在对应工件(无契约时面板显示引导;无文档树时同理,先跑 /ql-design、/ql-scan 或 /ql-doc)。

## 三、使用说明

- **何时用哪个:** ql-design 冻结/修订契约后、ql-add 补契约后 → 契约面板;ql-scan/ql-doc 产出或更新文档树后、ql-add 章节同步后 → 文档面板;两者都只读,随时可开。
- **数据通道优先级:** 面板页面优先走资源读取(`ql://panel/data.json` / `ql://docs/data.json`,8MiB 上限,每次读取现算最新);失败走工具兜底(64KiB structuredContent 上限,`ql_docs_data` 超限自动瘦身正文并提示);非宿主环境(浏览器直开构建副本)回退同目录 JSON 文件。
- **浏览器调试:** `node scripts/build-panel.mjs --data <panel-data.json> --docs-data <docs-data.json>` 产出 `.tmp/panel-dev/` 与 `.tmp/docs-dev/`,可直接双击 HTML 检查渲染。
- **搜索:** 契约面板支持端点路径/摘要/operationId 过滤与 schema 名搜索;文档面板支持章节标题过滤,正文页右侧目录随滚动高亮当前节。

## 四、工作原理

1. **单文件 + 运行时渲染(UI_PLUGIN.md 的 mcp-app 形态):** 面板 HTML 是单文件(`text/html;profile=mcp-app`),构建期把源码(`ui/src/*.js|css`)与 vendored mermaid 11.12.0 内联进模板占位符(闭合标签转义防提前闭合);数据不在 HTML 里,页面加载后经宿主桥现读——工件改动无需重建面板。
2. **文档面板的 markdown 渲染是自写轻量渲染器(D10):** 只支持文档树实际用到的子集(标题/段落/表格/列表/代码块/行内代码/粗斜体/引用/链接/hr/受限 `<details>`,HTML 注释跳过),输出全部走安全文本路径不直通 HTML。参考了 Starlight/VitePress 的三栏布局与目录随滚动高亮、Scalar/Redoc standalone 的单文件模式、docsify 的运行时渲染——否掉了 vendored marked(直通原始 HTML 引入 XSS 面,还需另配 sanitize,且违背零 npm 运行时依赖红线)。
3. **标题树全局编号:** 服务端 `extractHeadings`(server.mjs:273 起)按文档顺序提取全部标题(跳过代码块),前端渲染器按同一顺序给标题编 `h-N` id——右侧目录、文内锚点、滚动高亮三方对齐,不依赖 slug 文本(中文标题无碰撞问题)。
4. **零依赖纪律贯穿:** MCP 服务仅 vendored js-yaml;面板页面 vanilla JS + vendored mermaid;构建与冒烟脚本纯 Node 内置模块。

## 五、配置与限制

- **体积上限:** 面板 HTML 16MiB(当前 ~2.7MiB)/ 资源读取 8MiB / structuredContent 64KiB(超限瘦身)。
- **宿主与平台:** 仅 ZCode 桌面端本地工作区;`availability: session` 意味着面板随会话,侧栏可手动打开。
- **CSP:** 资源 `_meta['zcode/csp']` 声明 `unsafeEval: true`(mermaid 运行时需要);外链尝试新窗口打开,被宿主 CSP 拦截则静默忽略。
- **mermaid 渲染失败回退源码显示**(securityLevel: strict);`event-flow.md` 中的流程图类型以实际解析为准(时序图/状态机/流程图)。
- **文档树来源目录兼容:** `.qiling/docs/` 优先,兼容 `docs/`(server.mjs:246 起 `DOCS_DIR_CANDIDATES`)。

## 六、故障排查

| 现象 | 原因与处置 |
|------|------------|
| 面板显示"未找到规划工件/文档索引" | 工作区没有对应工件——先跑 /ql-design(契约)或 /ql-scan、/ql-doc(文档树);面板本身正常 |
| 面板数据陈旧 | 刷新按钮重读;数据每次读取现算,不会缓存旧值 |
| 文档面板正文被截断提示 | 走了 64KiB 工具兜底通道且文档树过大——刷新让页面重走资源读取(8MiB) |
| 侧栏看不到「器灵文档面板」 | 插件版本 < 0.24.0——桌面端更新插件(市场 → 刷新来源 → qiling → 更新) |
| mermaid 图不渲染只显示源码 | 渲染失败回退是设计行为;常见于图语法不合法或宿主 CSP 收紧 |

## 本章小结

- 两个面板 = 同一套 UI Plugin 架构的两个实例:surface 声明 + 单文件 HTML 资源 + 现算数据资源 + 打开/兜底工具对。
- 面板只读,不改工件;修改入口在对应工作流命令。
- 自写 markdown 渲染器是 D10 决策:安全面最小、零新增 vendored 依赖、子集够用。

**下一章:** [第 14 章 · ql-init(AGENTS.md 全局管控)](./chapter-14-ql-init-agents-governance.md)。

## 附录 A · 交付留档

- **0.22.0 契约面板:** d099733(2026-10-10 推送);manifest 增 `mcpServers["qiling-ui"]` 与 `ui.surfaces[design]`;工具 `ql_design_panel` / `ql_panel_data`;冒烟 20 项断言(scripts/ui-smoke.mjs)。
- **0.24.0 文档面板(add-002):** manifest 增 `ui.surfaces[docs]`(plugin.json:60);工具 `ql_docs_panel`(server.mjs:534)/ `ql_docs_data`(server.mjs:551)与资源 `ui://qiling/docs.html`(server.mjs:417)/ `ql://docs/data.json`;构建脚本多模板化(scripts/build-panel.mjs:28);冒烟扩至 35 项断言(scripts/ui-smoke.mjs:124 起);validate 新增 docs surface 一致性断言(scripts/validate.mjs:409 起)。

## 附录 B · 演进史(只增不清)

| 日期 | 变更 | 轮次 |
|------|------|------|
| 2026-10-10 | 0.22.0:契约/流程图交互面板落地(design surface);当时未建功能章,本章一并补录 | 0.22.0 流程外实施 |
| 2026-10-10 | 0.23.0:两 MCP 工具补录进契约(新 tag mcp-tools,add-001 漂移补录,D9) | add-001 |
| 2026-10-11 | 0.24.0:可视化文档面板(docs surface)——三栏布局、自写 md 渲染器、64KiB 瘦身兜底;契约 26→28 端点(0.18.0),decisions D10 | add-002 |

## 附录 C · 数据来源与验证

- 能力清单:`mcp/server.mjs`(工具/资源注册)、`.zcode-plugin/plugin.json`(mcpServers + ui.surfaces)、`scripts/build-panel.mjs`(构建)、`scripts/ui-smoke.mjs` + `scripts/validate.mjs`(断言)。
- 参考调研(2026-10-11):Starlight/VitePress(布局与主题)、Scalar/Redoc standalone(单文件形态)、docsify(运行时渲染);取舍记录于 `.qiling/planning/context/decisions.md` D10。
- 验证:`npm run build:ui` 两面板产物 + `verify:ui` 35 项断言 + validate 第 11 节扩展断言(全部绿,add-002 当日)。
