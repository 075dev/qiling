---
chapter_id: "chapter-04"
title: "ql-build · 波次并行构建"
feature: "ql-build"
part: "第二篇 · 主线循环"
generated_at: "2026-10-06T12:58:46Z"
generated_by: "器灵工作流 v0.20.0 / 教科书汇编"
ql_version: "0.20.0"
last_mapped_commit: "5c37f001ae2f639ef9a219e8ad80fcf1a70f1eac"
status: "current"
---

# 第 04 章 · ql-build(波次并行构建)

> 本章是技能 `ql-build` 的功能章,正文永远反映**最新状态**;历史变更见附录 B。
> `<!-- manual -->` 块欢迎人工润色(重扫自动保留);其余机器节不要手改。

**一句话:** 把 ql-design 产出的契约**全自动变成可工作的代码**——先决定"要不要走编排",再 Walking Skeleton 骨架先行、波次并行填充、双门验证;小活一律内联。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** 派发前三问与内联阈值;Walking Skeleton 为什么"骨架先行";波次怎么划分;共享依赖面分析与双基线(绿地/棕地);验证与评审双门。
- **前置章节:** 第 03 章(必须有契约)。
- **读法:** 构建中断要续跑的 → 直接看 §三 台账与 §五 故障排查。
<!-- /manual:syllabus -->

## 一、这个功能是什么

ql-build 是主线循环的第二步,**三阶段全自动**:

```
阶段 0  派发决策门   —— 先决定"要不要走编排"(三问 + 内联阈值)
阶段 1  Walking Skeleton —— 并行骨架:每端点/事件一个任务,mock 数据 + 消息连通
阶段 2  填充真实逻辑 —— 同一依赖图波次,替换 mock、加错误处理与测试
阶段 3  自动验证     —— 契约符合性 + fresh evidence + 独立评审
```

在循环中的位置:消费 `ql-design` 的契约,产出可工作代码 + 构建报告,交给 `ql-deliver` 交付。

## 二、快速上手

1. 确认契约存在(`.qiling/planning/context/openapi.yaml`)
2. 运行 `/ql-build`
3. 看阶段 0 的判定:小项目(端点+事件 ≤ `inline_threshold`,默认 2)→ 主会话内联构建;大项目 → 派发协调器,进度看 `.qiling/planning/build/progress.md` 台账
4. 中断后重跑 `/ql-build` 即从台账断点续跑

## 三、使用说明

- **配置**(`.qiling/planning/config.json` 的 `parallelization`):`inline_threshold`(内联阈值,默认 2,0 = 总是派发)、`max_concurrent`(并行度,默认 5)、`isolation`(worktree/branch/none)、`wave_timeout_minutes`、`worker_retry_count`、`merge_strategy`。
- **任务卡:** 协调器派发给 worker 的自包含任务卡,含契约切片、基线声明(绿地/棕地)、验证清单(第 9 项 = 从 package.json scripts 探测 test/typecheck/lint/build,**存在即必须跑**)。
- **产出:** `.qiling/planning/build/` 下 skeleton-report / fill-report / waves/*.md / verification.md / review.md / progress.md(断点续跑台账)。
- **反触发:** 单文件小修用 `/ql-fix`;单功能追加用 `/ql-add`;"一次专注执行就能完成"的活不搭协调机制。

## 四、工作原理

1. **派发前三问:** 产物体积大吗(细节要隔离)→ 派;需要独立上下文吗(评审/验证)→ 必须派;需要人工交互吗 → 留主对话。**派发的理由是上下文隔离与并行加速,不是"流程规定要派"。**
2. **Walking Skeleton:** 每个端点 + 每个事件 = 一个任务;Kahn 拓扑排序划波次(同波并行无冲突);每任务独立 git worktree,完成后合并并验证连通性——骨架阶段**不写任何业务逻辑**,只让"形"先立起来。
3. **共享依赖面分析:** 波次划分后,被 ≥2 个后续任务消费的共享接口(如 dispatch 签名)前移 Wave 1 显式定稿——防多个 worker 各自 `as unknown as` 绕行。
4. **验证双门:** 契约符合性(端点/事件逐一对照 OpenAPI)+ fresh evidence(每条验证命令记 PASS/FAIL/PRE-EXISTING)+ 独立评审(`ql-reviewer` 全新上下文,三结论:契约合规/正确性/一致性,附带 8 条 AI 套路反扫描:mock 冒充实现、吞错误、契约字段未消费等)。
5. **派发通道门控:** 协调器启动先探测 worker 子代理类型是否真实可用;不可用立即报 `DISPATCH_CHANNEL_UNAVAILABLE` 停止——**绝不自行降级外部 CLI/子进程**(`--yolo` 类尤禁),由主会话改内联或换宿主。

## 五、原理与设计取舍

| 决策 | 为什么 | 代价 |
|------|--------|------|
| **内联阈值**(0.14.0 引入) | 子代理冷启动 = 主对话上下文全部重读 + 摘要有损回流;小活编排的固定开销超过收益。四个同类项目(superpowers/gsd-core/OmO/OmC)从四个方向收敛到同一条规则:"小活一律内联" | 大项目仍需付派发开销(换来上下文隔离) |
| **双基线:绿地 mock / 棕地 spec-as-is**(0.16.0 P3,D4) | 棕地项目(契约项在存量代码已有实现)若按绿地"骨架=mock"推进,worker 会把存量实现当障碍物清掉;spec-as-is 基线 = 存量不回归 + 契约缺口补齐,**禁止借构建之名重构** | 棕地构建不能顺手改善存量代码 |
| **派发通道门控**(0.16.0 P1) | 真实事故:协调器在子代理不可用时自行降级外部 CLI,浪费约 1 小时;唯一合法动作是停止 + 报告,由主会话决策 | 极端情况下宁可停也不将就 |

## 六、实战案例

- **vscode-ue-helper(2026-09):** 非 HTTP 的 VSCode 插件(27 命令 + 9 MCP 工具)按棕地基线全链路走通:36/36 端点对齐契约,测试 1249 → 1312 全绿,独立评审首轮 approved。
- **器灵自身(2026-09-20):** 子代理通道不可用 → 协调器按门控返回 `DISPATCH_CHANNEL_UNAVAILABLE` → 主会话改内联构建;棕地零码场景内联无损失。

## 本章小结

<!-- manual:summary -->
- 阶段 0 先问"要不要编排":三问 + 内联阈值,小活一律内联。
- 骨架先行 + 拓扑波次 + worktree 隔离 + 共享依赖面前移,是多任务并行不互相践踏的四件套。
- 双门(契约符合性 + 独立评审)与 fresh evidence 是"完成"的唯一标准;中断靠台账续跑。
<!-- /manual:summary -->

## 掌握自检

- [ ] 能复述派发前三问,并举一个"不该派发"的例子
- [ ] 能解释 Walking Skeleton 阶段为什么禁止写业务逻辑
- [ ] 构建中断后知道去哪个文件看断点

## 下一章

<!-- manual:next -->
- 代码与验证齐了,进入第 05 章 `ql-deliver`:交付合并。
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

- 定义:`skills/ql-build/SKILL.md` · 流程:`workflows/build-skeleton.md`、`build-fill.md` · 子智能体:`agents/ql-builder-coordinator.md`、`ql-builder-worker.md`、`ql-reviewer.md`
- 配置契约:`templates/config.json` + `config-schema.json`(`npm run verify:schema` 校验)

## 附录 B · 功能演进史

| 版本 | 日期 | 该功能发生了什么 | 证据 |
|------|------|------------------|------|
| 0.16.0 | 2026-09-20 | P1 派发通道门控(禁自行降级);P3 双基线(棕地 spec-as-is);P4 worker 验证清单自动探测 + 共享依赖面分析 | CHANGELOG 0.16.0 |
| 0.14.0 | 2026-09 | 派发决策门(三问 + 内联阈值默认 2),五项目调研结论落地 | CHANGELOG 0.14.0 |
| 0.6-0.11 | 2026-09 | Walking Skeleton 三阶段与 worktree 隔离成形 | CHANGELOG 历史段 |

## 附录 C · 数据来源与验证

- **来源:** `skills/ql-build/SKILL.md`、`workflows/build-skeleton.md`、`build-fill.md`、`docs/PARALLELIZATION.md`、decisions.md D4、CHANGELOG 0.14/0.16。
- **变更日志:** 2026-10-06 由教科书汇编初次生成。
