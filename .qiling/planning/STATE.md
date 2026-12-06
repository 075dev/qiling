---
ql_state_version: '1.0'
ql_version: '0.36.0'
current_phase: 1
status: shipped
api_endpoints_count: 33
event_messages_count: 7(+agents.synced,+change.staged)
last_activity: >-
  workflow-invocation-fixed completed(/ql-*,* 动态工作流默认调起修复:7 个 skill 联动段
  从「用户显式要求才启动」改为「默认优先按名调用 saved」(免加载 dynamic-workflows、
  免占位符,path 方式降为回退);ql-ddd.dwf.ts 对齐 D26(结论带主会话讨论会指引);
  <process> 段补工作流分支;12 个 skill 清理 ZCode 不解析的 allowed-tools/argument-hint
  frontmatter;实跑三轮暴露并修复稳定入口两处运行层 bug(镜像子目录结构 + root.json
  向上查找)与审阅器自扫描误报(自身文件不参与自扫描并标注 unverified);按名实跑全链路
  打通;契约 1.9.1 / 33 端点)
work_branch: ql/phase-1-spec-as-is-baseline
base_sha: cc77cf49861d7d762bce7653463b953fd10337cf
implementation_baseline: brownfield(spec-as-is,D4)
verified_at: 2026-10-11T00:00:00+08:00
delivered_at: 2026-10-11
replaced_by_delivery: add-003(39c62c2..HEAD 推送 origin/main)
build_mode: inline(实现内联;评审走 ql-reviewer 子代理派发成功)
review_verdict: approved(round 2 独立复审,criticals 清零)
review_rounds: 2
reviewed_range: add-003 全量变更(round 1:critical ×2 + major ×1 + minor ×8;修复后 round 2 独立复审 approved)
waves_executed: 0(内联单轮)
---

# 项目状态

## 当前位置
阶段: 1(add-001 → add-003 均 shipped → fix-001 shipped,0.25.1 修复轮 → 0.26.0 发版 → add-008 DDD 结构审阅,0.27.0 → add-009 动态工作流接入 ZCode 发现机制,D21)→ 下一步:按需发版/推送;后续改进候选(契约 linter verify:contract / 多任务在途状态机 / 宿主 hooks 自动校验)见 CHANGELOG 0.25.1 留档

bugfix-002(2026-12-05):动态工作流 7 套模板占位符守卫补 `: string` 注解,修复渲染后 TS2367 编译失败(saved 调用不可用而 `--check` 无漂移的静默缺陷);`install-workflows.mjs` 自测新增全模板回归锁定断言。

ddd-audit(2026-12-05):综合 90/100(等级 A),问题 1 条(critical 0);唯一 finding 为 info 级 no-layer-structure(插件形态非 DDD 分层应用,属预期);unverified:依赖方向检查未执行;方案见 .qiling/scan/ddd-refactor-plan.md。

## Clarity Breakdown(冻结门评分,2026-09-20)

| 维度 | 分 | 依据 |
|------|----|------|
| 目标清晰度 | 9 | 全量 spec-as-is;20 端点与存量 13 命令 + 7 脚本一一对应,清单无"或/待定" |
| 约束清晰度 | 8 | 错误码六值 + 双展示通道(提示警示块/退出码)齐;spec-as-is 与非 HTTP 转译规则明确。扣分:CommandResult/ScriptResult 为描述性归纳,未经机器 schema 校验 |
| 验收清晰度 | 9 | 验收 = 契约描述与存量实现一致;每端点描述来自 frontmatter / 脚本头注释,可观察 |

**ambiguity = 1 − (9×0.4 + 8×0.3 + 9×0.3)/10 = 0.13 ≤ 0.2 → 冻结通过**
实体收敛:首轮讨论,全部实体名来自存量(命令/脚本/STATE 枚举/工件名),零新造 → 判定收敛。
决策轨迹:6 条 active(含棕地 spec-as-is 强制决策 D4)。

## Assumptions Exposed(默认假设,勘察自答未提问)

1. 调用方 = 使用 Zcode 的开发者(命令面)+ 插件维护者(脚本面)——README 理念节
2. 数据模型 = .planning/ 工件族 + .qiling/docs/ 文档树——目录事实
3. "事件" = 工件文件驱动(STATE 流转/报告追加/账本追加),无消息队列——仓库无消息依赖
4. STATE.status 九值状态机及转换 —— 自 workflows 全量 grep
5. npm scripts 参数面(docsmap 8 参、migrate 5 参,其余零参)——自 scripts 源码 grep
6. 命令参数面来自各 frontmatter argument-hint(构建期修正:ql-scan 实为 --path/--refresh/--merge,设计时误记 --force——docsmap 脚本才有 --force;STATE 枚举实为 skeleton_complete)
7. 发版五处同步纪律入宪法 C7 —— docs/RELEASE-CHECKLIST.md 与既往发版实践

## 备注
- 项目形态判定:非 HTTP 型(ZCode 插件仓库,棕地,契约按 workflows/design.md 转译表落字段)
- 本轮为仓库自身首次走器灵主线(此前无 .planning/)
- 宪法 constitution v1.0.0 已批准(9 原则 + 技术栈红线)
