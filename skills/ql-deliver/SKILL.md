---
name: ql-deliver
description: "交付——提交 PR、归档构建产物、推进到下一阶段"
---

<runtime_note>
**Zcode:**
- **ZCode Dynamic Workflow 联动（默认启用）**：用户调用本技能即视为授权启动动态工作流——**优先按名调用** `CreateWorkflow({ saved: { name: "ql-deliver", args: { verifyScript, reviewDepth } } })`（saved 免加载 dynamic-workflows 技能、免占位符渲染，最稳）；仅当按名调用失败时回退 `CreateWorkflow({ path: "<插件路径>/templates/workflows/ql-deliver.dwf.ts", args: { verifyScript, reviewDepth } })`（path 方式须先加载 dynamic-workflows 技能）。强制工作区洁净度检查、在途变更冲突检查、双门与交付报告卡片。
</runtime_note>

<objective>
将本地完成的工作交付到合并的 PR。

**关闭** 讨论 → 构建 → 交付循环。

**前置检查:**
- `.qiling/planning/build/verification.md` 状态 === "passed"
- `.qiling/planning/build/review.md` verdict === "approved" 或 "waived"(waived 必须带 waived_by + waive_reason,被豁免 critical 写入交付记录)
- 工作区干净
- 不在主分支上

**不自动收尾:**
- 呈现:特性分支、base/head SHA、文档路径
- `AskUserQuestion` 让用户选:创建 PR(推荐)/ 仅推送 / 保留本地
- 推送与创建 PR 是对外动作,必须确认后执行
- PR 正文含:端点列表、验证摘要、评审裁定、遗留 non-critical、经验教训(≤5 条)

**Worktree 陷阱:**
- merge / `gh pr merge` 从主仓库 checkout 执行
- 清理只允许删 `.git/ql/worktrees/` 下的路径

**更新 STATE:**
- 标记当前阶段为已交付
- 推进到下一阶段

**下一步:**
- `/ql-design`(若有下一阶段)
- 新里程碑或项目归档(若所有阶段交付)
</objective>

<execution_context>
@../../workflows/deliver.md
</execution_context>

<process>
**优先走动态工作流（默认）**：按名调用 `CreateWorkflow({ saved: { name: "ql-deliver", args: { verifyScript, reviewDepth } } })`——工作流执行确定性双门（工作区洁净度 + 在途变更冲突检查、验证门、预打包独立评审门）并产出交付决策报告卡片。
**主会话接交互段**：双门全绿后，提交 / 推送 / 章节（`/ql-doc`）等**外发与落盘动作必须经用户确认**后由主会话按 `workflows/deliver.md` 执行；双门任一红灯则向用户转述阻断项，不进入交付动作。
**回退（内联执行）**：按名调用失败或用户明确要求内联时，端到端执行，保留所有工作流门控。
</process>