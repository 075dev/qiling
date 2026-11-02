---
chapter_id: "chapter-14"
title: "ql-init · AGENTS.md 全局管控"
feature: "AGENTS.md 全局管控"
part: "第四篇 · 支撑技能"
generated_at: "2026-10-11T00:00:00Z"
generated_by: "器灵工作流 v0.24.0 / ql-add add-003 章节同步"
ql_version: "0.25.0"
last_mapped_commit: "39c62c2"
status: "current"
---

# 第 14 章 · ql-init(AGENTS.md 全局管控)

> 本章是全局管控能力(0.25.0)的功能章,正文永远反映**最新状态**;历史变更见附录 B。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 把"按场景选命令"触发表、宪法铁律、契约纪律、STATE 位置快照渲染进项目根 `AGENTS.md` 的 `ql:managed` 管理块——宿主每轮会话自动注入,**未敲 /ql- 命令的会话也知道走器灵流程**,堵住管控旁路。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 为什么命令触发式管控存在旁路;AGENTS.md 的"管理块 + 手写区"两层结构;确定性提取器如何从工件渲染管控块;`--check` 漂移门怎么用。
- **前置章节:** 第 02 章(核心概念:宪法/契约/STATE 工件族)。
- **读法:** 只想用 → §二 快速上手;想知道生成了什么 → §一/§三;想改行为 → §四 与决策 D11。
<!-- /manual:syllabus -->

## 一、这个功能是什么

器灵此前的管控全靠用户主动敲命令:报 bug 敲 `/ql-fix`、加功能敲 `/ql-add`。但 AI 编码会话的常态是**用户直接说需求**("帮我修一下这个报错")——这类会话不知道路由纪律、不知道宪法红线,管控存在旁路。

`AGENTS.md` 是厂商中立的开放标准([agents.md](https://agents.md)):宿主(ZCode、Codex、Claude Code 等)**每轮会话自动读取**项目根的这份文件。`/ql-init` 把器灵的管控纪律渲染进去,让全局上下文自带路由表。

**两层结构(决策 D11):**

| 层 | 谁 | 内容 | 纪律 |
|----|----|------|------|
| **管理块** | `scripts/agents.mjs`(确定性) | `<!-- ql:managed:start/end -->` 之间:触发表、铁律速览、契约纪律、STATE 快照、npm scripts | 从工件提取,幂等可重复,`--check` 可测漂移;**缺件显式"未检出",禁止编造** |
| **手写区** | AI(仅首次)+ 用户(随时) | 项目概述、非默认约定、构建注意事项 | 脚本与 AI 在任何路径下**永不触碰**;活文档由人迭代 |

**与通用 /init 的分界:** Claude Code /init 生成"项目说明书"(每次 AI 重新写,漂移大、易臃肿);器灵生成"管控路由"(事实从工件提取,可复现、可测漂移)。调研详见 `docs/REFERENCES.md` 的 AGENTS.md 生成调研节。

## 二、快速上手

1. **项目已用器灵初始化后**(`/ql-design` 或 `/ql-scan` 之后),对会话说"**生成 AGENTS.md**"(触发 `/ql-init`),或直接跑脚本:`node <插件>/scripts/agents.mjs --root <项目根>`
2. 首次生成时 AI 会在文件顶部手写区补一段简短项目概述(只写代理推不出来的东西);
3. 生效:**下一轮会话起**,宿主自动注入——试着直接说"修个 bug",会话应路由到 `/ql-fix`。

**自检插件仓库自身(dogfooding):** 本仓 AGENTS.md 由本功能生成(管理块 + 手写区概述);评审曾抓出首轮渲染时机错误(工件继续演进后交付态即漂移),修复后确立"**渲染是所有工件变更之后的末步**"纪律——STATE/契约/章节就位后最后重渲染,`--check` 退出 0。

## 三、使用说明

- **何时重跑:** 宪法/契约/STATE 演进后(管理块是生成时快照);`--check` 报漂移时。
- **`--check`(漂移门):** 重渲染与磁盘比对——不一致退出码 1 并提示重跑;适合交付前或 CI 里挂。
- **`--dry-run`:** 预览渲染结果不落盘;`--out <file>` 覆盖输出路径;`--root <dir>` 指定目标项目。
- **npm scripts:** `npm run agents`(渲染)、`npm run agents:test`(16 项断言自测)。
- **触发表自检:** 渲染前断言触发表与插件 `commands/` 双向一致——引用不存在的命令报错、漏列新命令报错(4 个旧别名豁免);命令改名后 AGENTS.md 不会静默指向过期。

## 四、工作原理

```
提取器(全部缺件 = "未检出")          渲染器                    合并器
constitution.md → C 原则标题    ┐
openapi.yaml → 版本+端点数       ├→ 触发表(写死领域知识)  ├→ 无文件:引导头+管理块
STATE.md → status/phase/活动    │   + 提取事实 → 管理块    ├→ 有管理块:只替换块内
chapters/*.md → 章/篇数         ┘   + 触发表自检          └→ 无管理块:末尾追加
package.json → scripts 清单
```

- 触发表是器灵的领域知识(11 场景 → 11 命令),写死在 `scripts/agents.mjs` 的 `ROUTING_TABLE`;提取事实注入管理块其余各节。
- STATE 解析支持 frontmatter `>-` 折叠多行值(last_activity 场景)。
- 版本号单一来源:插件自身 `package.json`,禁止硬编码(沿用 docsmap 纪律)。
- 契约:`/commands/ql-init` + `/scripts/agents`(AgentsSummary schema,契约 0.19.0);事件:`agents.synced`。

## 五、配置与限制

- **管理块是快照:** 宪法/契约演进后需重跑 `/ql-init`(或脚本)才同步;过期靠 `--check` 发现,不自动监视。
- **管理块不含生成日期:** 日期进块会参与 `--check` 字节比对,跨日必然误报漂移、幂等失效(评审 C-2);生成时间只走脚本 stdout 报告。
- **手写区若转录管理块标记文本**(`<!-- ql:managed:start -->`):替换定位取 start 之后第一个配对 end,单个字样不会配错对;标记残缺(start 无配对 end)时显式报错退出 2,不代改。
- **标记是器灵私有约定:** 其他工具把 `<!-- ql:managed -->` 当普通 HTML 注释忽略(无害不识别);monorepo 嵌套 AGENTS.md(每子包一份、最近文件胜出)暂未实现,列后续建议。
- **手写区不校验:** `--check` 只比对管理块,手写区内容不参与漂移判定。
- **未初始化项目:** 管控块各节"未检出 + 指引"仍有路由价值,但完整价值在 `/ql-design`/`/ql-scan` 之后。

## 六、故障排查

| 现象 | 原因与处置 |
|------|------------|
| `--check` 退出码 1 报"漂移" | 工件(宪法/契约/STATE)演进后未重渲染——跑 `node scripts/agents.mjs` 或 `/ql-init` 同步 |
| 报"触发表自检失败" | 插件命令清单与管理块触发表不一致(新命令未同步 ROUTING_TABLE,或引用了已改名命令)——修 `scripts/agents.mjs` 后重跑 |
| 手写内容被覆盖了 | 不应发生(三层合并路径都保护块外内容)——确认改动在管理块标记之间;若是,回退文件并提 issue |
| 管控块大量"未检出" | 目标项目未初始化器灵——先 `/ql-design`(新项目)或 `/ql-scan`(接手存量) |
| 想让别的 AI 工具(Claude Code 等)也读 | 管理块是纯 Markdown,直接符号链接或复制 AGENTS.md 到对应文件名;多工具兼容需求出现时再做成参数 |

## 本章小结

- `/ql-init` = 确定性管理块(从工件提取,幂等 + `--check` 漂移门)+ AI 手写区(仅首次概述,永不触碰)。
- 全局管控的生效通道是宿主的 AGENTS.md 自动注入——器灵第一次能覆盖"没敲命令的会话"。
- 触发表自检保证管理块与插件命令清单双向一致,防漂移于未然。

**下一章:** 暂无(本书目前止于本章)。

## 附录 A · 交付留档

- **0.25.0(add-003):** 命令三件套(commands/ql-init.md、workflows/init.md、skills/ql-init/SKILL.md);渲染器 scripts/agents.mjs(CLI 五参数 + 21 项自测断言);npm scripts `agents` / `agents:test`(package.json:49);validate.mjs 清单扩 ql-init/init.md;契约 28→30 端点(0.19.0)+ AgentsSummary schema;event-flow 场景 5 + `agents.synced` 事件;decisions D11;README/ARCHITECTURE 目录树与机制表同步;docs/REFERENCES.md 登记调研。
- **评审(add-003,ql-reviewer 子代理):** round 1 critical ×2(C-1 渲染时机致交付态漂移、C-2 管理块含日期与 --check 字节比对互斥)+ major ×1(STATE 未更新)+ minor ×8 → 全部修复(日期移出管理块、QL_DATE 跨日断言、契约修订四项、STATE 就位后末步渲染)→ round 2 复审受影响区域通过。

## 附录 B · 演进史(只增不清)

| 日期 | 变更 | 轮次 |
|------|------|------|
| 2026-10-11 | 0.25.0:AGENTS.md 全局管控生成(管理块 + 手写区两层);契约 28→30 端点(0.19.0),decisions D11 | add-003 |

## 附录 C · 数据来源与验证

- 能力清单:`commands/ql-init.md`(命令面)、`scripts/agents.mjs`(确定性层,ROUTING_TABLE/extractFacts/renderManagedBlock)、`package.json`(npm scripts)、`.qiling/planning/context/openapi.yaml`(契约 0.19.0)。
- 参考调研(2026-10-11):agents.md 官方标准、ZCode /init、Claude Code /init 与 CLAUDE.md 实践、repo-ready 等证据驱动生成器;取舍记录于 `.qiling/planning/context/decisions.md` D11,全文见 `docs/REFERENCES.md`。
- 验证:`npm run agents:test` 21/21;全套自检(validate 0 错误 / verify:flow 20 / verify:schema / chapter:render / migrate:test 22/22 / docsmap)全绿;本仓 AGENTS.md 在 STATE/契约/章节全部就位后末步重渲染,`--check` 退出 0(add-003 当日);独立评审两轮(见附录 A)。
