<!-- ql:loop-host
step: ddd
points: ddd:pre, ddd:post
agent-roles: ql-reviewer(可选,方案复核)
produces: .qiling/scan/ddd-report.json, .qiling/docs/chapters/chapter-NN-ddd-audit.md, .qiling/scan/ddd-refactor-plan.md
consumes: .qiling/scan/manifest.json, 模块源码, .qiling/planning/config.json(可选)
-->

<purpose>
**DDD 结构审阅 —— 四维度确定性体检 + AI 重构方案（不改代码）。**

项目按领域驱动设计组织时，最容易出问题的四类结构病灶：**限界上下文被技术层切碎**（`services/`、`controllers/`）、**分层依赖倒置**（domain 反向依赖 infrastructure）、**贫血领域模型**（业务逻辑全在服务层）、**通用语言漂移**（同一概念多种叫法）。本工作流用确定性脚本一次性量化这四类问题，再由 AI 把问题翻译成可执行的重构方案。

**铁律：只诊断与建议，绝不修改业务代码。** 落地改造走 `/ql-add` 或 `/ql-replace`。
</purpose>

<available_agent_types>
- **ql-reviewer** —— 可选：对生成的重构方案做独立复核（方案是否对症、步骤是否可执行、风险是否遗漏）
</available_agent_types>

<process>

## 步骤 0: 前置检查（数据源门控）

```bash
test -f .qiling/scan/manifest.json || {
  echo "错误: 未找到扫描清单。请先运行 /ql-scan（跨语言解析项目并产出 manifest.json），再执行 DDD 审阅。"
  exit 1
}
```

`manifest.json` 是审阅的唯一数据源，包含模块职责（`responsibility`）、模块依赖边（`depends_on`）、功能域（`features`）、API 清单（`apis`）与每条 `file:line` 实盘证据。若该文件缺失或过期（源码已大改），先跑 `/ql-scan`（必要时 `--force`）。

**可选配置扩展：** `.qiling/planning/config.json` 的 `ddd.synonyms` 可追加自定义同义词组（覆盖行业术语），格式：

```json
{
  "ddd": {
    "synonyms": [["结算单", "对账单", "settlement", "reconciliation"]]
  }
}
```

## 步骤 1: 确定性四维度审阅

```bash
node <插件路径>/scripts/ddd-review.mjs --root . [--dimensions boundaries,layering,tactical,ubiquitous] [--out-dir <dir>]
```

产出：

- **`.qiling/scan/ddd-report.json`** —— 机读报告：
  - `total_score` / `grade`（A/B/C/D）/ `scores`（四维度分项）
  - `findings[]`：每条含 `dimension` / `rule` / `severity`（critical/warning/info）/ `where`（`file:line` 或模块路径）/ `what` / `suggestion`
  - `dimension_stats[]`：各维度统计（如战术建模扫描文件数与要素计数）
  - `unverified[]`：**无法确定性判定的项必须显式列出**（如未识别分层目录时依赖方向未检查）
- **`.qiling/docs/chapters/chapter-NN-ddd-audit.md`** —— 人读审阅章（frontmatter 带 `feature: "ddd-audit"`，可在文档面板阅读）

**主会话须亲自核对：**

- [ ] 脚本退出码为 0，两份产出文件均存在
- [ ] `report.findings` 中每条都带 `where` 与 `suggestion`（缺证据的条目应剔除或标 `unverified`）
- [ ] `report.unverified` 非空时，如实向用户说明哪些维度未真正验证（不得含糊成“全绿”）

## 步骤 2: 生成重构方案文档（除非 `--no-plan`）

派发一个全新的方案撰写子代理（或主会话直接撰写，视上下文压力而定），输入**只有** `ddd-report.json` 与必要的模块源码路径：

```
你的任务：基于 DDD 审阅报告撰写重构方案文档。

输入：
- .qiling/scan/ddd-report.json（问题清单与评分）
- 契约：.qiling/planning/context/openapi.yaml（若存在，用于确认业务能力边界）

产出：.qiling/scan/ddd-refactor-plan.md，结构如下：
1. 现状评分与主要病灶（按 severity 降序，每条附 where 证据）
2. 目标结构（限界上下文划分建议 + 分层示意，可用 mermaid）
3. 分步改造任务清单（每步：目标 / 涉及文件 / 验收标准 / 风险与回滚）
   - 步骤必须可独立验证，优先“先建新结构再迁移调用方”
   - 明确标注哪些步骤可用 /ql-add（纯追加），哪些必须 /ql-replace（结构替换）
4. 复核方式（改造后重跑 /ql-ddd，预期评分变化）

约束：
- 只写方案，不修改任何业务代码
- 每条建议必须能追溯到报告中的具体 finding，不凭空扩大范围
- 对 unverified 项明确标注“需人工确认”，不假设其健康
```

写完后可选派发 `ql-reviewer` 做方案复核（全新上下文，只读），重点核对：**方案是否对症、步骤是否可执行、是否遗漏 critical 项、是否擅自扩大改造范围**。

## 步骤 3: 呈现结果

向用户呈现：

```text
🔍 DDD 结构审阅完成

综合得分：<total_score>/100（等级 <grade>）
分项得分：边界 <n> · 分层 <n> · 战术建模 <n> · 通用语言 <n>
问题统计：严重 <n> / 警告 <n> / 提示 <n>

主要问题（按严重度）：
- [严重] <what> —— <where>
- [警告] <what> —— <where>

未验证项（诚实边界）：
- <unverified 条目，无则省略>

产出：
- 机读报告：.qiling/scan/ddd-report.json
- 审阅章节：.qiling/docs/chapters/chapter-NN-ddd-audit.md（可打开文档面板阅读）
- 重构方案：.qiling/scan/ddd-refactor-plan.md

下一步：
- 需要落地改造 → 按方案走 /ql-add 或 /ql-replace
- 只想先看结构全景 → /ql-scan（文档树）或打开文档面板
- 契约层面的边界问题 → /ql-design 重审
```

## 步骤 4: 更新 STATE（可选）

若 `.qiling/planning/STATE.md` 存在，可在备注追加一行审阅记录（**不改变 `status` 与 `current_phase`**——审阅是只读旁路）：

```text
- [YYYY-MM-DD] ddd-audit: 综合 <score>/100（等级 <grade>），问题 <n> 条（critical <n>）
```

## 复核闭环

改造落地后重跑本工作流，对比 `total_score` 与 `severity_counts` 变化，确认结构健康度真实提升而非仅移动了问题位置。

</process>
