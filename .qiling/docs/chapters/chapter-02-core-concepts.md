---
chapter_id: "chapter-02"
title: "核心概念 · 循环、工件与证据链"
feature: "core-concepts"
part: "第一篇 · 认识项目"
generated_at: "2026-10-06T12:58:46Z"
generated_by: "器灵工作流 v0.20.0 / 教科书汇编"
ql_version: "0.20.0"
last_mapped_commit: "5c37f001ae2f639ef9a219e8ad80fcf1a70f1eac"
status: "current"
---

# 第 02 章 · 核心概念(循环、工件与证据链)

> 本章是全书的**概念地基**:后面每一个技能章都用到这里的概念。由教科书汇编产出。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 器灵的一切机制都围绕三件事运转——**一个循环**(定方案 → 写代码 → 交付)、**一套工件**(磁盘上的规划与文档)、**一条证据链**(每个结论都有 fresh evidence)。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 器灵的三步循环与旁路/支撑技能的关系;`.qiling/` 下每个工件的位置与用途;"证据链"和"决策轨迹"为什么是器灵的底线。
- **前置章节:** 第 01 章(先把项目跑起来)。
- **读法:** 本章是概念章,通读一遍即可;读后面技能章时遇到不懂的机制再回来查。
<!-- /manual:syllabus -->

## 一、这个功能是什么

**覆盖能力:** 本章不对应可执行功能,而是全书的概念模型——三个核心概念:

**概念 1:三步循环 + 旁路 + 支撑**

```
定方案(ql-design) → 写代码(ql-build) → 交付(ql-deliver)     ← 主线循环
修 Bug(ql-fix)・加功能(ql-add)                                ← 旁路技能(不推进主线阶段)
文档树(ql-scan)・章节留档(ql-doc)・升级迁移(ql-update)・位置推导(ql-next) ← 支撑技能
```

**概念 2:工件体系(一切状态在磁盘,不在对话记忆里)**

```
.qiling/
├── planning/                       ← 工作数据(不进 git,项目本地)
│   ├── STATE.md                    ← 唯一状态锚点(current_phase/status/ql_version)
│   ├── context/                    ← 设计产物:openapi.yaml + event-flow.md + decisions.md
│   ├── build/                      ← 构建产物:skeleton-report / fill-report / verification / review
│   ├── bugfix/                     ← 缺陷修复报告(NNN-slug.md)
│   └── add/                        ← 加功能定位记录
└── docs/                           ← 对外项目书(教科书式,本目录)
    └── chapters/                   ← 章节(一章 = 一个功能单元)
```

**概念 3:证据链(Fresh Evidence)**——每个验证结论记一行 PASS/FAIL/PRE-EXISTING;子代理的报告只算"声明",主会话亲自复核后才算通过。器灵不相信"说做完了",只相信"验证过且留痕"。

## 二、快速上手

用第 01 章跑通的项目检验三个概念:

1. 打开 `.qiling/planning/STATE.md` —— 你看到 `current_phase` 与 `status`:这是**状态锚点**。
2. 打开 `.qiling/planning/context/openapi.yaml` —— 你看到所有端点的机器可读契约:这是**单一可信源**。
3. 跑 `/ql-next` —— 它不看对话记忆,只读磁盘工件与 git 事实给出下一步:这就是"一切状态在磁盘"。

## 三、使用说明

| 概念 | 相关工件 | 深入章节 |
|------|----------|----------|
| 主线循环 | `.qiling/planning/STATE.md` 的 `current_phase` | 第 03-05 章 |
| 旁路技能 | `.qiling/planning/bugfix/`、`add/` | 第 06-07 章 |
| 契约单一可信源 | `.qiling/planning/context/openapi.yaml` | 第 03 章 |
| 决策轨迹 | `.qiling/planning/context/decisions.md`(D-N 编号,append-only) | 第 03 章 §五 |
| 证据链 | `.qiling/planning/build/verification.md` 等 | 第 04-05 章 |
| 项目书 | `.qiling/docs/`(本目录) | 第 08-09 章 |

## 四、配置与限制

- 器灵**零 npm 运行时依赖**(宪法红线);全部机制是 Markdown 工作流 + 少量确定性脚本。
- `.qiling/` 与 `.planning-backups/`(已并入 `.qiling/planning-backups/`)默认应加入项目 `.gitignore`;对外文档 `.qiling/docs/` 是否入库由项目决定。

## 五、故障排查

- **分不清该用哪个技能?** 跑 `/ql-next`,它从磁盘推导并给一条主推荐(见第 11 章)。
- **工件与代码不一致?** 信任磁盘工件的时间戳与 `last_mapped_commit`,重扫/重生成,不要手改产物。

## 本章小结

<!-- manual:summary -->
- 三步循环(design→build→deliver)+ 旁路(fix/add/replace)+ 支撑(scan/doc/update/next),共 10 个技能。
- 一切状态在磁盘:`.qiling/planning/` 是工作数据,`.qiling/docs/` 是对外项目书。
- 证据链是底线:结论必须有 fresh evidence,决策必须有轨迹(decision/reason/alternatives/tradeoff)。
<!-- /manual:summary -->

## 掌握自检

- [ ] 能不看资料说出三步循环的顺序与每个阶段的产物
- [ ] 能指出 STATE.md、openapi.yaml、decisions.md 三个文件的完整路径
- [ ] 能解释"为什么子代理的报告只算声明"

## 下一章

<!-- manual:next -->
- 下一章进入主线:第 03 章 `ql-design`,把想法变成机器可执行的规范。
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

(面向维护者与 AI 审计)

### A.1 本章数据来源

- `skills/ql-*/SKILL.md`(9 个技能定义)、`agents/`(4 个子智能体角色)、`templates/constitution.md`(宪法)。

### A.2 新代码放哪(推断指引)

| 要新增的内容 | 建议位置 |
|--------------|----------|
| 新技能 | `skills/<name>/SKILL.md` + `commands/` + `workflows/` 三件套 |
| 新工件 | `templates/` 加模板 + `scripts/migrate.mjs` 登记迁移规则 |

## 附录 B · 功能演进史

| 版本 | 日期 | 该功能发生了什么 | 证据 |
|------|------|------------------|------|
| 0.19.0 | 2026-09-28 | 工作数据统一:`.planning/` 迁入 `.qiling/planning/`,工件体系收拢为单目录 | commit 6ab4b5a |
| 0.18.0 | 2026-09-27 | 文档树教科书化,概念模型中"项目书"成形 | commit d2c08d2 |
| 0.12-0.14 | 2026-09 | 决策轨迹、反套路评审、派发决策门等核心纪律成形 | CHANGELOG 历史段 |

## 附录 C · 数据来源与验证

- **关联文档:** [文档树索引](../README.md) · [STATE.md](../planning/STATE.md) · [决策轨迹](../planning/context/decisions.md)
- **数据可信约定:** 本章概念全部来自 `skills/`、`agents/`、`templates/` 的现行定义,未检出项显式声明,不编造。
- **变更日志:** 2026-10-06 由教科书汇编初次生成(v0.20.0 功能章节制)。
