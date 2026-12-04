# @qiling/zcode-workflow · 项目书

> **器灵 Zcode 工作流插件——三步循环:定方案(ql-design)→ 写代码(ql-build)→ 交付(ql-deliver),外加修 Bug(ql-fix)、加功能(ql-add)、升级迁移(ql-update)、功能替换(ql-replace)与契约/流程图面板与可视化文档面板(ql_docs_panel)。**
>
> 本页是全书的**前言与目录**。全书按"先跑起来,再逐功能深入"的顺序组织:每章有导学(学什么)、正文(怎么用)、小结(回顾什么)。

## 前言

- **这本书讲什么:** 器灵 Zcode 工作流插件——三步循环:定方案(ql-design)→ 写代码(ql-build)→ 交付(ql-deliver),外加修 Bug(ql-fix)、加功能(ql-add)、升级迁移(ql-update)、功能替换(ql-replace)与契约/流程图面板与可视化文档面板(ql_docs_panel)。
- **适合谁:** 新接手的开发者(按目录顺序读)/ 只想查用的调用方(直接进章节 §三 使用说明)/ 维护者(看各章附录 A)。
- **怎么读:** 按下方目录顺序学习;每章开头"本章导学"标了前置章节与读法,章末"本章小结"可先读再回看正文。
- **快速上手:** 1. 安装 安装方式见第一章 §二 2. 运行 启动方式见第一章 §二 3. 详细步骤见 [第一章 §二](./chapters/chapter-01-qiling-zcode-workflow.md#二快速上手)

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
- [第 16 章 · DDD 结构审阅(实盘快照)](./chapters/chapter-16-ddd-audit.md)

**第五篇 · 可视化面板**

- [第 13 章 · 可视化面板 · 契约/流程图与文档](./chapters/chapter-13-visualization-panels.md)

---

## 参考汇总(全书附表)

| 维度 | 数量 | 明细位置 |
|------|------|----------|
| API 端点(合计) | 0 | 各章节 §三 使用说明 |
| 事件(合计) | 2 | 同上 |

### 路径清单(跨章节去重,/ql-doc 章节累积后填)

| 方法 | 路径 | 章节 | 说明 |
|------|------|------|------|
| | | | |

### 错误码汇总(/ql-doc 章节累积后填)

| HTTP | code | 章节 | 含义 |
|------|------|------|------|
| | | | |

### 数据模型汇总(/ql-doc 章节累积后填)

| Schema | 章节 | 字段数 | 说明 |
|--------|------|--------|------|
| | | | |

## 术语表

| 术语 | 含义 | 首见章节 |
|------|------|----------|
| | | |

(机器不臆造术语;由 /ql-doc 章节累积或人工补充)

## 关于本书

<details>
<summary>生成方式、版本、新鲜度与严谨性约定(点开展开)</summary>

- **生成:** 器灵工作流 v0.25.0;`/ql-scan`(第一章)+ `/ql-doc`(交付后逐章追加)共同维护,本页**不要手改**。
- **章节结构:** 本章导学 → 正文五章(是什么/快速上手/使用说明/配置与限制/故障排查)→ 本章小结/下一章 → 附录三章(交付留档/章节对比/数据来源与验证);篇由各章 frontmatter `part` 声明。
- **人工撰写:** 章节内 `<!-- manual:ID -->` 块可人工撰写润色,重新生成时自动保留。
- **项目元信息:** 项目名 @qiling/zcode-workflow · 版本 0.25.0 · 总章节数 14 · 包管理器 未检出(无 lockfile) · 文档基线 commit 93c9fc12(第一章)
- **新鲜度自查:** `git log --oneline <基线>..HEAD` 条目较多说明代码已演进、文档可能过期;项目结构大改后运行 `/ql-scan --force` 重扫。
- **严谨性约定:** ①证据锚点——能力条目附 `文件:行号`,API 以 `openapi.yaml` 为单一可信源 ②未检出显式声明——扫不到写"未检出(Not detected)"+原因,绝不编造 ③推断必须标注"(推断)" ④不画假图——mermaid 只用真实检测值 ⑤密钥扫描——产出不含敏感值。

</details>
