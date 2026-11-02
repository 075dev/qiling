---
chapter_id: "chapter-05"
title: "ql-deliver · 交付与合并"
feature: "ql-deliver"
part: "第二篇 · 主线循环"
generated_at: "2026-10-06T12:58:46Z"
generated_by: "器灵工作流 v0.20.0 / 教科书汇编"
ql_version: "0.20.0"
last_mapped_commit: "5c37f001ae2f639ef9a219e8ad80fcf1a70f1eac"
status: "current"
---

# 第 05 章 · ql-deliver(交付与合并)

> 本章是技能 `ql-deliver` 的功能章,正文永远反映**最新状态**;历史变更见附录 B。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 把本地完成的工作交付到合并的 PR,**关闭**讨论 → 构建 → 交付循环——推送是对外动作,必须经用户确认,绝不自动收尾。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 交付的四项前置检查;"不自动收尾"为什么是铁律;waived 评审的留痕规则;worktree 陷阱。
- **前置章节:** 第 04 章(verification passed + review approved 才有资格交付)。
- **读法:** 首次交付 → 通读;日常 → 只看 §三 检查清单。
<!-- /manual:syllabus -->

## 一、这个功能是什么

ql-deliver 是主线循环的收口:验证与评审都绿之后,把工作变成合并的 PR,并推进 STATE 到下一阶段。它刻意做得很"薄"——**所有质量门在它之前**(构建的验证双门),它只负责"安全地对外"。

## 二、快速上手

1. 运行 `/ql-deliver`
2. 它自动检查四项前置(不满足即停):`verification.md` status === passed;`review.md` verdict === approved 或 waived(带留痕);工作区干净;不在主分支
3. 通过后它**停下来问你**(AskUserQuestion 三选):创建 PR(推荐)/ 仅推送 / 保留本地
4. 选择后执行,PR 正文自动生成;STATE 标记已交付并推进下一阶段

## 三、使用说明

- **PR 正文五要素:** 端点列表、验证摘要、评审裁定、遗留 non-critical、经验教训(≤5 条)。
- **waived 评审:** 豁免必须带 `waived_by` + `waive_reason`,被豁免的 critical 写入交付记录——豁免是**记录在案的决策**,不是静默跳过。
- **Worktree 陷阱:** merge 与 `gh pr merge` 必须从主仓库 checkout 执行;清理只允许删 `.git/ql/worktrees/` 下的路径。
- **交付后:** 有下一阶段 → `/ql-design`;全部交付 → 新里程碑或归档。交付成功后自动触发 `/ql-doc` 更新项目书(见第 09 章)。

## 四、工作原理

1. **为什么推送必须确认:** 对外动作不可撤销(PR 会通知订阅者、触发 CI、进入团队视野)——器灵把"创建 PR / 仅推送 / 保留本地"的决定权留给用户,机器只呈现事实(分支、base/head SHA、文档路径)。
2. **为什么 review 是交付前置:** 独立评审的全新上下文是公正性的来源(缓存"不命中"恰是功能);approved 才交付,waived 必须留痕——质量门的豁免权在用户手里,但每一次豁免都记账。

## 五、原理与设计取舍

| 决策 | 为什么 | 代价 |
|------|--------|------|
| 不自动收尾(呈现 + 询问) | 推送/建 PR 是 outward-facing 动作;自动化到最后一公里反而剥夺用户否决权 | 多一次交互(换来对外安全) |
| review approved 作为交付前置 | 验证证明"符合契约",评审证明"没有契约外的问题";两门缺一不可 | waived 流程需要额外留痕字段 |

## 六、实战案例

**vscode-ue-helper(2026-09):** 构建双门全绿后交付,PR 正文含 36 端点清单与验证摘要,评审首轮 approved 无豁免;交付后 `/ql-doc` 自动更新项目书。

## 本章小结

<!-- manual:summary -->
- 交付四前置:验证 passed、评审 approved(或留痕 waived)、工作区干净、不在主分支。
- 不自动收尾:对外动作三选一,决定权在用户。
- 交付即关循环:STATE 推进,项目书同步更新。
<!-- /manual:summary -->

## 掌握自检

- [ ] 能背出四项前置检查
- [ ] 能解释 waived 与"静默跳过评审"的区别
- [ ] 知道 merge 必须从哪里执行

## 下一章

<!-- manual:next -->
- 主线走完了。第 06 章讲旁路技能 `ql-fix`:出了 Bug 怎么修才不会复发。
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

- 定义:`skills/ql-deliver/SKILL.md` · 流程:`workflows/deliver.md`(内含 `/ql-doc` 跳接)· 模板:`templates/build-report.md`、`review.md`

## 附录 B · 功能演进史

| 版本 | 日期 | 该功能发生了什么 | 证据 |
|------|------|------------------|------|
| 0.17.0 | 2026-09-27 | 交付后自动触发 `/ql-doc` 从"追加新章"升级为"更新对应功能章"(0.20.0 起一章 = 一个功能单元) | CHANGELOG 0.17.0/0.20.0 |
| 0.6-0.11 | 2026-09 | 独立评审门与"不自动收尾"纪律成形 | CHANGELOG 历史段 |

## 附录 C · 数据来源与验证

- **来源:** `skills/ql-deliver/SKILL.md`、`workflows/deliver.md`、CHANGELOG。
- **变更日志:** 2026-10-06 由教科书汇编初次生成。
