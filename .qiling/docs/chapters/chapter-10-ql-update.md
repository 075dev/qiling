---
chapter_id: "chapter-10"
title: "ql-update · 升级迁移"
feature: "ql-update"
part: "第四篇 · 支撑技能"
generated_at: "2026-10-06T12:58:46Z"
generated_by: "器灵工作流 v0.20.0 / 教科书汇编"
ql_version: "0.20.0"
last_mapped_commit: "5c37f001ae2f639ef9a219e8ad80fcf1a70f1eac"
status: "current"
---

# 第 10 章 · ql-update(升级迁移)

> 本章是技能 `ql-update` 的功能章,正文永远反映**最新状态**;历史变更见附录 B。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 插件升级后,把已有项目的工件安全跟上新版器灵——确定性迁移走脚本(M 规则,幂等 + 自动备份),先 dry-run 后实跑,用户内容永不触碰,迁移后留版本锚点。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 迁移引擎的五条纪律;M1-M6 规则各自解决什么;双路径感知与幂等;锚点(ql_version)的语义。
- **前置章节:** 第 02 章(工件体系)。
- **读法:** 插件升级后项目报格式旧 → 直接按 §二 两步走。
<!-- /manual:syllabus -->

## 一、这个功能是什么

ql-update 处理一个必然发生的问题:**插件在演进,用户项目的工件停在旧格式**。它由 `/ql-update` 命令 + 确定性引擎 `scripts/migrate.mjs` 组成:

- **五条纪律:** ①确定性优先(机器可判定才改文件,判断类只提示)②先看后改(先 dry-run 预览)③用户内容不可触碰(openapi.yaml / event-flow.md / decisions.md 永不修改)④提示不代改 ⑤留锚点(迁移后 STATE.md 写 ql_version,后续升级精确比较)
- **当前规则表(M1-M6):** M1 config 补 inline_threshold(0.14)→ M2 STATE 版本锚点(0.15)→ M3 旧 verification STALE 提示 → M4 旧文档树提示 → M5 文档树旧结构提示(说明书/教科书前)→ **M6 目录迁移**(.planning/ 整体迁入 .qiling/planning/,0.19)

## 二、快速上手

```bash
/ql-update            # 先 dry-run 预览迁移计划,确认后实跑
```

实跑输出:修改 N 项 / 提示 M 项 / 备份路径(`.qiling/planning-backups/.backup-<旧版本>/`)。完成后建议跑 `/ql-next` 重新推导位置。

## 三、使用说明

- **双路径感知:** 优先读 `.qiling/planning/`(新布局),未迁移项目回退 `.planning/`(旧布局)——旧项目永远能进入迁移流程。
- **备份:** 有真实修改前自动备份整个工作数据目录;旧根级 `.planning-backups/` 并入 `.qiling/planning-backups/`(冲突时以 `legacy-root/` 子目录合入,不覆盖)。
- **幂等:** 已迁移项目再跑输出"项目已是最新";锚点与目标版本不一致时自动推进(补齐"留锚点"纪律)。
- **残缺检测:** 有工作目录但缺 STATE.md / config.json(只用过旁路技能)→ 显式警示 + 补建指引,不静默报"无需迁移"。
- **自测:** `npm run migrate:test`——20 条断言端到端覆盖全部规则(含目录迁移、备份并入、dry-run 不落盘、幂等)。

## 四、工作原理

1. **规则即数据:** 每条迁移是 `{id, since, detect, plan, apply}` 五元组;detect 必须幂等(已迁移项目恒 false);reportOnly 规则有版本门(项目锚点 ≥ since 后不再重复提示,保证收敛)。
2. **M6 为什么放规则表最后:** 先让 M1-M5 在旧路径完成修改,再整体 `renameSync` 迁移目录(零拷贝);apply 内同步切换内部路径,保证迁移后的锚点刷新写进新位置。
3. **为什么判断类只提示不代改:** 文档结构、历史报告的差异需要人理解上下文才能决定;机器代改历史档案等于篡改记录。

## 五、原理与设计取舍

| 决策 | 为什么 | 代价 |
|------|--------|------|
| 确定性走脚本 + 自测断言 | 迁移错一次就可能毁用户数据;机器可判定的部分必须可测试、可重放 | 每个新格式都要写规则 + 自测(0.15:13 条 → 0.16:17 条 → 0.19:20 条) |
| 双路径回退而不是强迁移 | 用户可能跳过多个版本升级;回退保证任何旧项目都能进入流程 | buildContext 要维护两套路径判断 |
| 锚点滞后自动推进(0.19 补丁) | 工件已达标但锚点停在旧版,会让每次 /ql-update 都显示"滞后";推进后精确 | 需要区分"真待迁移"与"仅锚点旧" |

## 六、实战案例

**0.19.0 目录统一(2026-09-28):** 本仓库与 VSCodeUEHelper 两个真实项目执行 M6(dry-run → 实跑):`.planning/` 整体迁入 `.qiling/planning/`,备份落 `.qiling/planning-backups/`,锚点刷新;同版补丁又把两项目滞后锚点(0.18.1)推进至 0.19.0。

## 本章小结

<!-- manual:summary -->
- 五纪律:确定性优先、先看后改、用户内容不碰、提示不代改、留锚点。
- M1-M6 覆盖 0.14 以来全部格式演进;双路径保证旧项目永远能升级。
- 幂等 + 自动备份 + 20 条自测断言,让"升级"不再是冒险动作。
<!-- /manual:summary -->

## 掌握自检

- [ ] 能说出五条纪律
- [ ] 知道 openapi.yaml 和 decisions.md 在迁移中永远不被触碰
- [ ] 升级后看到"提示 M 项"时,知道提示需要自己决策而不是等待自动处理

## 下一章

<!-- manual:next -->
- 第 11 章 `ql-next`:不确定该做什么时,问它。
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

- 定义:`skills/ql-update/SKILL.md` · 流程:`workflows/update.md` · 引擎:`scripts/migrate.mjs`(M1-M6,自测 20 条)

## 附录 B · 功能演进史

| 版本 | 日期 | 该功能发生了什么 | 证据 |
|------|------|------------------|------|
| 0.19.0 | 2026-09-28 | M6 目录迁移(.planning → .qiling/planning)+ 双路径感知 + 自测 20 条;"无需迁移"分支推进滞后锚点 | CHANGELOG 0.19.0 |
| 0.16.0 | 2026-09-20 | P2:核心工件完整性检查(残缺 .planning 显式警示)+ 决策表两形态,自测 13 → 17 条 | CHANGELOG 0.16.0 P2 |
| 0.15.0 | 2026-09 | 技能引入:migrate.mjs 引擎 + dry-run/备份/锚点,自测 13 条 | CHANGELOG 0.15.0 |

## 附录 C · 数据来源与验证

- **来源:** `skills/ql-update/SKILL.md`、`workflows/update.md`、`scripts/migrate.mjs`(MIGRATIONS 表与 selfTest)、CHANGELOG。
- **变更日志:** 2026-10-06 由教科书汇编初次生成。
