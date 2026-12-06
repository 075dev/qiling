# 器灵 Zcode 工作流插件(@qiling/zcode-workflow) · 项目书

> **面向 ZCode 的讨论驱动开发工作流插件,提供“定方案(ql-design)→写代码(ql-build)→交付(ql-deliver)”三步主循环、三条旁路(修 Bug/加功能/替换功能)及维护命令,配套零依赖 CLI 工具链与契约/文档双可视化 MCP 面板。**
>
> 本页是全书的**前言与目录**。全书按"先跑起来,再逐功能深入"的顺序组织:每章有导学(学什么)、正文(怎么用)、小结(回顾什么)。

## 目录

**第一篇 · 认识项目**

- [第 01 章 · @qiling/zcode-workflow(起步)](./chapters/chapter-01-qiling-zcode-workflow.md)
- [第 02 章 · 核心概念 · 循环、工件与证据链](./chapters/chapter-02-core-concepts.md)

**第二篇 · 主线循环**

- [第 03 章 · ql-design · 讨论驱动设计](./chapters/chapter-03-ql-design.md)
- [第 04 章 · ql-build · 波次并行构建](./chapters/chapter-04-ql-build.md)
- [第 05 章 · ql-deliver · 交付与合并](./chapters/chapter-05-ql-deliver.md)

**第三篇 · 旁路技能**

- [第 06 章 · ql-fix · 复现优先的缺陷修复](./chapters/chapter-06-ql-fix.md)
- [第 07 章 · ql-add · 加功能进既有体系](./chapters/chapter-07-ql-add.md)
- [第 12 章 · ql-replace · 替换既有功能](./chapters/chapter-12-ql-replace.md)

**第四篇 · 支撑技能**

- [第 08 章 · ql-scan · 文档树与功能域发现](./chapters/chapter-08-ql-scan.md)
- [第 09 章 · ql-doc · 章节留档(功能章节制)](./chapters/chapter-09-ql-doc.md)
- [第 10 章 · ql-update · 升级迁移](./chapters/chapter-10-ql-update.md)
- [第 11 章 · ql-next · 位置推导](./chapters/chapter-11-ql-next.md)
- [第 14 章 · ql-init · AGENTS.md 全局管控](./chapters/chapter-14-ql-init-agents-governance.md)
- [第 15 章 · ql-ddd · DDD 结构审阅](./chapters/chapter-15-ql-ddd.md)
- [第 16 章 · DDD 结构审阅](./chapters/chapter-16-ddd-audit.md)

**第五篇 · 可视化面板**

- [第 13 章 · 可视化面板 · 契约/流程图与文档](./chapters/chapter-13-visualization-panels.md)

## 关于本书

- **扫描模式:** 通用跨语言解析(`universal-manifest`)
- **最近扫描基线:** `5e1f5bb9feb5ef767b8c71a074b3b0c59807059a`
- **过期自查:** 运行 `git log --oneline 5e1f5bb..HEAD` 查看基线后的变更；结构大改后运行 `/ql-scan --force` 刷新。
