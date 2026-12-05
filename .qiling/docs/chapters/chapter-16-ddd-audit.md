---
chapter_id: "chapter-16"
title: "DDD 结构审阅"
part: "第四篇 · 支撑技能"
feature: "ddd-audit"
generated_at: "2026-12-05T04:28:43.874Z"
generated_by: "器灵 DDD 审阅(scripts/ddd-review.mjs)"
status: "current"
---

# 第 16 章 · DDD 结构审阅

> 本章由 `/ql-ddd` 的确定性脚本生成,**每次审阅原地覆写**;`<!-- manual -->` 块欢迎人工润色,其余机器节不要手改。

**一句话:** 用四维度确定性体检给项目结构打分,把"限界上下文被技术层切碎、分层依赖倒置、贫血模型、术语漂移"这类架构病灶量化成带证据位置的问题清单。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 本项目在 DDD 四个维度上的结构健康度、发现的问题清单与改进方向。
- **前置章节:** 第 08 章(ql-scan,提供 manifest.json 数据源)。
- **读法:** 只想看结论 → §一 总体评分;要动手改 → 看 `.qiling/scan/ddd-refactor-plan.md` 的分步任务。
<!-- /manual:syllabus -->

## 一、这个功能是什么

DDD 结构审阅在 `ql-scan` 产出的模块清单之上做**结构质量体检**,覆盖四个维度:

| 维度 | 检查内容 |
|------|----------|
| `boundaries` 限界上下文边界 | 技术层命名分包、上帝模块、伪共享内核、模块职责文本重叠 |
| `layering` 分层与依赖方向 | domain → application → infrastructure 单向、反向依赖、循环依赖 |
| `tactical` 战术建模要素 | 聚合根 / 值对象 / 领域服务 / 仓储 / 领域事件落地情况 |
| `ubiquitous` 通用语言一致性 | 同义词组术语漂移、命名风格混用 |

**纪律:** 审阅只诊断与建议,**绝不修改任何业务代码**;落地改造走 `/ql-add` 或 `/ql-replace`。

## 二、快速上手

1. 先确保 `.qiling/scan/manifest.json` 存在(缺失则运行 `/ql-scan`);
2. 运行 `node <插件路径>/scripts/ddd-review.mjs --root .`(或直接 `/ql-ddd`);
3. 读本页评分与问题清单,再按 `.qiling/scan/ddd-refactor-plan.md` 分步落地;
4. 改造完成后重跑审阅,对比得分与严重问题数是否真实下降。

## 三、使用说明

### 3.1 总体评分

- **综合得分：** **90 / 100**（等级 **A**）
- **问题总数：** 1（严重 0 / 警告 0 / 提示 1）
- **审阅维度：** 限界上下文边界、分层与依赖方向、战术建模要素、通用语言一致性

| 维度 | 得分 | 问题数 |
|------|------|--------|
| 限界上下文边界 | 100 | 0 |
| 分层与依赖方向 | 60 | 1 |
| 战术建模要素 | 100 | 0 |
| 通用语言一致性 | 100 | 0 |

### 3.2 问题清单

#### 🔵 提示 · 未从模块路径识别出 domain / application / infrastructure 分层结构，无法评估依赖方向

- **维度：** 分层与依赖方向（规则 `no-layer-structure`）
- **位置：** `manifest.modules[].path`
- **改进方向：** 若采用 DDD 分层架构，建议目录体现分层（如 src/domain、src/application、src/infrastructure）

### 3.3 未验证项（诚实边界）

- 未识别分层目录，依赖方向检查未执行

### 3.4 后续行动

- 审阅只做诊断与建议，**不修改任何业务代码**。
- 重构方案文档见 `.qiling/scan/ddd-refactor-plan.md`（由 `/ql-ddd` 工作流生成）。
- 需要落地改造时，按方案走 `/ql-add`（纯追加）或 `/ql-replace`（结构替换），并重新执行本审阅复核。

## 本章小结

- 四维度中边界/分层/术语三项由脚本确定性判定，零 LLM 探索开销；只有战术建模的语义判断需要人工复核。
- 每条问题都带 `file:line` 或模块路径证据，无法判定的项进"未验证项"而非冒充已检查。
- 审阅是只读旁路：不动业务代码、不动 `STATE.md` 的 `status`，改造落地走 `/ql-add` 或 `/ql-replace`。

## 附录 A · 交付留档

- **产出:** `.qiling/scan/ddd-report.json`（机读）+ 本章（人读）；重构方案 `.qiling/scan/ddd-refactor-plan.md`（`--no-plan` 时跳过）。
- **命令:** `node <插件路径>/scripts/ddd-review.mjs --root . [--dimensions ...] [--no-plan] [--json]`。
- **契约:** `/commands/ql-ddd` + `/scripts/ddd-review`（契约 1.1.0）；决策 D20。

## 附录 B · 演进史(只增不清)

| 日期 | 变更 | 轮次 |
|------|------|------|
| 2026-12-05 | DDD 四维度审阅首版；契约 1.1.0，决策 D20 | add-008 |

## 附录 C · 数据来源与验证

- **数据源:** `D:\AIWorkSpace\ZcodePlugin\QiLing\.qiling\scan\manifest.json`（模块职责 / 依赖边 / 功能域 / API / 实盘证据）。
- **审阅时间:** 2026-12-05T04:28:43.874Z；脚本版本随插件 `package.json`。
- **验证:** `npm run ddd:test`（脚本自测）；改造后重跑本审阅对比评分变化。
