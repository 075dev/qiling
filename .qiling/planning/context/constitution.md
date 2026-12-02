---
constitution_version: 1.2.0
ratified: 2026-09-20
last_amended: 2026-12-03
---

# 项目宪法

> 跨阶段的持久约束层。构建波次划分、实现取舍、评审裁定都以此为准。
> 违反 MUST 原则 = CRITICAL;违反 SHOULD 原则 = 必须书面论证(见豁免表)。
> 本宪法条文全部提炼自仓库既有纪律(README / CHANGELOG / workflows 门控 / scripts 行为 / 发版检查单),非本轮新发明。

## 核心原则

### C1 非 HTTP 契约纪律(MUST)
本仓库为 ZCode 插件(非 HTTP 型),契约字段一律按 workflows/design.md 步骤 3 转译表理解;禁止发明 HTTP 假地址、端口、分页、速率限制——不适用即省略。

### C2 决策账本 append-only(MUST)
decisions.md 只允许追加;推翻旧决策必须走"取代 D-N"流程(旧行标 superseded + 新行注明取代者);禁止删改旧行或另起炉灶。

### C3 交付双门(MUST)
/ql-deliver 前置双门:验证全绿(test/typecheck/lint/build 存在即跑)+ 独立评审 approved;工作树脏 = 阻断交付。

### C4 派发铁律(MUST)
子代理派发通道不可用时,协调器唯一合法动作 = 停止 + 报告 DISPATCH_CHANNEL_UNAVAILABLE;禁止降级外部 CLI 派发(--yolo 类无人值守通道尤其禁止),禁止改为亲自实现。

### C5 验证完整性(MUST)
package.json scripts 中存在的 test / typecheck / lint / build 必须全部执行且全绿——存在而没跑 = 未完成,整波回炉。

### C6 中文产出(MUST)
commit message、PR 描述、变更说明、文档(README/CHANGELOG/章节文档/代码注释)一律中文。

### C7 发版五处同步(SHOULD)
版本号变更须同步五处:package.json、marketplace.json、.zcode-plugin/plugin.json、.zcode-plugin/marketplace.json、.zcode-plugin/capability.json(与 validate 断言 12 / RELEASE-CHECKLIST §四 执行口径一致);CHANGELOG.md 最新条目版本与 README 计数同步属梳理层检查项,不计入五处。

### C8 契约与决策永不触碰(MUST)
任何迁移/重构(scripts/migrate.mjs 及后续工具)不得修改 .qiling/planning/context/openapi.yaml 与 decisions.md 的既有内容。

### C9 存量与兼容垫片不误伤(SHOULD)
存量现行行为与仍处于过渡期的兼容垫片属"不回归"对象:增量改造只做加法与对齐,未经用户显式确认不得擅自删除、mock 化或重写既有能力(原 0.6 旧别名命令已按 D19 经用户显式指令正式退役移除)。

## 技术栈红线

- Node ≥ 20(package.json engines 锁定),纯 ESM(`"type": "module"`)
- 纯 ZCode 插件格式:`.zcode-plugin/plugin.json` 为唯一入口;commands/ skills/ workflows/ agents/ templates/ 目录结构不变
- **零 npm 运行时依赖**:scripts/ 只允许 `node:` 内置模块(package.json 无 dependencies,保持安装即用);引入任何运行时依赖须先修订本宪法
- 脚本形态:`.mjs` 直跑,不引入构建/编译步骤

## 豁免表(违规必须登记)

| # | 违反原则 | 为什么需要 | 更简单方案为何被否 | 批准人 |
|---|----------|-----------|-------------------|--------|
| 1 | | | | |

## 修订记录

| 版本 | 日期 | 变更 | 理由 |
|------|------|------|------|
| 1.0.0 | 2026-09-20 | 初版(9 条原则 + 技术栈红线,提炼自仓库既有纪律) | - |
| 1.1.0 | 2026-11-02 | C7 五处名单修正为执行口径(package.json / marketplace.json / .zcode-plugin 三清单);C8 路径 .planning/ → .qiling/planning/ | 原 C7 名单含 README 与 RELEASE-CHECKLIST,但两文件全文无裸版本号,"README 同步版本号"无从落地,且与 validate 断言 12 实际断言的名单不一致(1.0.0 文本按字面不可满足);C8 为布局迁移后的事实性路径修正。出处:2026-11-02 同类项目调研轮的本地自检发现 |
| 1.2.0 | 2026-12-03 | C9 移除已正式退役的 0.6 旧别名命令列举,保留"未经用户显式确认不误伤存量与过渡期兼容垫片"原则 | 用户显式指示删除 4 个已更名旧别名命令(ql-chapter/ql-discuss/ql-docsmap/ql-ship),按决策 D19 完成退役并升契约主版本至 1.0.0 |
