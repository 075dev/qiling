---
name: ql:build
description: AI 波次并行构建——确定性预编译(plan.json + briefs/)、按基线走骨架或单阶段直填、单次新鲜验证、预打包独立评审
argument-hint: "[--skeleton-only | --fill-only | --single-pass] [--review-depth=quick|standard|deep]"
allowed-tools:
  - Read
  - Write
  - Bash
  - Glob
  - Grep
  - Agent
  - CreateWorkflow
  - TodoWrite
---

<objective>
**AI 波次并行构建（极速预编译版）**——基于 `/ql-design` 冻结契约：

1. **阶段 0 确定性预编译**：运行 `node <插件路径>/scripts/build-prep.mjs`，一次生成 `plan.json`（依赖图、共享接口、Kahn 波次、覆盖矩阵、验证命令）与单任务切片 `briefs/<task-id>.md`
2. **阶段 1 Walking Skeleton（按需）**：绿地项目默认先跑并行 mock 骨架；棕地项目或 `--single-pass` 自动跳过骨架直入阶段 2
3. **阶段 2 填充真实逻辑（波次并行）**：复用 `plan.json`，worker 仅读自己的 `briefs/<task-id>.md`（禁止全量 `cat openapi.yaml`），同形 LIGHT 小任务可合批派发
4. **阶段 3 单次新鲜验证**：主会话直接跑完探测到的 `test/typecheck/lint/build/validate` 并将 `verified_at_commit: <HEAD>` 写入 `verification.md`（取消第三次协调器冷启动）
5. **阶段 4 预打包独立评审**：先运行 `node <插件路径>/scripts/review-pack.mjs` 打包过滤噪音 diff 与静态 S3/S7 预检，再派 `ql-reviewer` 一次读取评审；`criticals_found` 时由单 Fixer 批修 + 增量复审包复审（最多 2 轮）

**标志：**
- `--skeleton-only` —— 仅执行阶段 1（绿地骨架）
- `--fill-only` —— 仅执行阶段 2（假设骨架已存在）
- `--single-pass` —— 强制跳过骨架阶段，单阶段直接实现（棕地缺省启用）
- `--review-depth=quick|standard|deep` —— 覆盖独立评审深度（命中安全/核心架构路径时自动升档 `deep`）

**产出：**
- 实际代码
- `.qiling/planning/build/plan.json` 与 `briefs/<task-id>.md`
- `.qiling/planning/build/skeleton-report.md`（双阶段时）
- `.qiling/planning/build/fill-report.md`
- `.qiling/planning/build/verification.md`
- `.qiling/planning/build/review-package.md` 与 `review.md`
- `.qiling/planning/build/waves/<wave-id>-<task>.md`

**下一步：** `/ql-deliver`
</objective>

<execution_context>
@../workflows/build-skeleton.md
@../workflows/build-fill.md
@../workflows/review.md
@../docs/PARALLELIZATION.md
</execution_context>

<process>
端到端执行。
保留所有工作流门控（确定性预编译、波次并行、单次新鲜验证、预打包独立评审）。
</process>
