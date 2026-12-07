/* zcode-workflow
description: 器灵 DDD 结构审阅工作流——确定性四维度体检（限界上下文边界/分层依赖/战术建模/通用语言，含跨模块绕过 public/ 直连私有实现的依赖铁律护栏），产出机读报告与审阅章节，独立评审员复核重构方案；**七主题讨论会引导（D26/D28）由主会话接手执行**。
whenToUse: 需要确定性体检 DDD 结构健康度并产出可执行重构方案时使用；体检与方案由本工作流完成，后续讨论会（报告解读与逐主题收敛）由主会话按 /ql-ddd 流程继续。
args:
  dimensions:
    type: string
    description: 限定检测维度（逗号分隔：boundaries,layering,tactical,ubiquitous；留空全查）
    default: ""
  noPlan:
    type: boolean
    description: 只产出审阅报告，跳过重构方案文档
    default: false
  dddScript:
    type: string
    description: 器灵 ddd-review.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/ddd-review.mjs
*/

const QL_PLUGIN_ROOT = "__QL_PLUGIN_ROOT__";

/**
 * 脚本路径解析:安装到 .zcode/workflows/ 后,占位符已被替换为插件绝对路径;
 * 若直接从插件模板运行(占位符未替换),回退到项目相对路径(器灵自身 dogfooding)。
 */
function resolveScript(configured: string, fallback: string): string {
  if (configured.length === 0) return fallback;
  const marker: string = "__QL_PLUGIN_ROOT__";
  if (configured.startsWith(marker)) {
    const rel = configured.slice(marker.length);
    return QL_PLUGIN_ROOT === marker ? "." + rel : QL_PLUGIN_ROOT + rel;
  }
  return configured;
}

interface DddFinding {
  /** 所属审阅维度 */
  dimension: string;
  /** 命中的规则标识 */
  rule: string;
  /** 严重度 */
  severity: "critical" | "warning" | "info";
  /** 位置(file:line 或模块路径) */
  where: string;
  /** 一句话说明问题 */
  what: string;
  /** 改进方向 */
  suggestion: string;
}

interface DddReport {
  /** 综合得分(0-100) */
  total_score: number;
  /** 等级 A/B/C/D */
  grade: string;
  /** 各维度得分 */
  scores: Record<string, number>;
  /** 问题总数 */
  finding_count: number;
  /** 按严重度统计 */
  severity_counts: { critical: number; warning: number; info: number };
  /** 问题清单 */
  findings: DddFinding[];
  /** 实际检测的维度 */
  dimensions_checked: string[];
  /** 无法确定性判定的项 */
  unverified: string[];
}

interface PlanReview {
  /** 重构方案是否可执行且对症 */
  approved: boolean;
  /** 阻断性问题 */
  criticalIssues: string[];
  /** 非阻断建议 */
  notes: string[];
  /** 一句话总结 */
  summary: string;
}

interface DddWorkflowReport {
  conclusion: string;
  findings: {
    where: string;
    what: string;
    evidence: string;
    status: "verified" | "unconfirmed";
    severity: "low" | "medium" | "high";
  }[];
  verified: string[];
  notCovered: string[];
}

const dddScript = resolveScript(String(args.dddScript ?? ""), "./scripts/ddd-review.mjs");
const rawDimensions = typeof args.dimensions === "string" ? args.dimensions.trim() : "";
const noPlan = Boolean(args.noPlan);

artifact.metrics("ddd-scores", {
  title: "DDD 四维度得分",
  metrics: [
    { field: "boundaries", label: "限界上下文边界" },
    { field: "layering", label: "分层与依赖" },
    { field: "tactical", label: "战术建模" },
    { field: "ubiquitous", label: "通用语言" },
  ],
});

phase("运行确定性 DDD 四维度审阅");
log("正在用 ddd-review.mjs 做确定性结构体检（零 LLM 探索开销）...");
const dddArgs = [dddScript, "--root", ".", "--json"];
if (rawDimensions.length > 0) dddArgs.push("--dimensions", rawDimensions);

const reviewRun = await world.run("node", dddArgs, { output: { tail: 65_536 } });
const verifiedChecks: string[] = [];
const notCoveredChecks: string[] = [];

if (reviewRun.exitCode !== 0) {
  const blocked: DddWorkflowReport = {
    conclusion: `DDD 审阅未能执行：${reviewRun.stderr.slice(0, 500)}。请先确认 .qiling/scan/manifest.json 存在（可运行 /ql-scan 产出）。`,
    findings: [],
    verified: [],
    notCovered: ["确定性审阅脚本执行失败，未产生任何审阅结果"],
  };
  return blocked;
}

const ddd = JSON.parse(reviewRun.stdout) as DddReport;
report({ ...ddd.scores, total: ddd.total_score }, "ddd-scores");
verifiedChecks.push(`node ${dddArgs.join(" ")} 退出码 0`);
verifiedChecks.push(`确定性四维度审阅完成（得分 ${ddd.total_score}/100，等级 ${ddd.grade}）`);
for (const u of ddd.unverified) notCoveredChecks.push(u);

phase("按严重度整理问题清单");
const severityRank: Record<string, number> = { critical: 0, warning: 1, info: 2 };
const ordered = [...ddd.findings].sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
log(`共检出 ${ddd.finding_count} 个结构问题（严重 ${ddd.severity_counts.critical} / 警告 ${ddd.severity_counts.warning} / 提示 ${ddd.severity_counts.info}）`);

let planReview: PlanReview | null = null;
if (!noPlan && ddd.finding_count > 0) {
  phase("撰写重构方案并独立复核");
  const planner = agent(
    "DDD 重构方案撰写员",
    "你是资深 DDD 架构师。基于审阅报告撰写可执行的重构方案，只写方案文档，绝不修改任何业务代码。每条建议必须能追溯到报告中的具体问题，不凭空扩大改造范围。若某问题的修复方式在报告中证据不足，请明确标注需人工确认。请用中文回答。",
  );
  const planText = await planner.ask<string>(
    [
      "请基于以下 DDD 审阅结果撰写重构方案文档，写入 .qiling/scan/ddd-refactor-plan.md：",
      JSON.stringify(
        {
          total_score: ddd.total_score,
          grade: ddd.grade,
          scores: ddd.scores,
          severity_counts: ddd.severity_counts,
          findings: ordered,
          unverified: ddd.unverified,
        },
        null,
        2,
      ),
      "文档结构：①现状评分与主要病灶（附位置证据）②目标结构（限界上下文划分 + 分层示意，可用 mermaid）③分步改造任务清单（每步含目标/涉及文件/验收标准/风险与回滚，并标注该步用 /ql-add 还是 /ql-replace）④复核方式（改造后重跑 /ql-ddd 的预期变化）。",
    ].join("\n\n"),
  );
  log(`重构方案已生成（${planText.length} 字符）`);

  const reviewer = agent(
    "重构方案复核员",
    "你是独立架构评审员（全新上下文）。只读方案与审阅报告，不修改任何文件。请核查：方案是否对症（每条建议是否对应真实问题）、步骤是否可独立执行与验证、是否遗漏 critical 问题、是否擅自扩大改造范围。请用中文回答。",
  );
  planReview = await reviewer.ask<PlanReview>(
    `请复核以下重构方案是否可执行且对症：\n${planText.slice(0, 20_000)}\n\n原始审阅结论：综合 ${ddd.total_score}/100，严重问题 ${ddd.severity_counts.critical} 条。`,
  );

  if (planReview.approved) {
    verifiedChecks.push("重构方案通过独立复核");
  } else {
    notCoveredChecks.push(`重构方案存在 ${planReview.criticalIssues.length} 项待完善问题`);
  }
} else if (noPlan) {
  log("已按 --no-plan 跳过重构方案生成");
} else {
  log("未检出结构问题，跳过重构方案生成");
}

const findingsForReport = ordered.map((f) => ({
  where: f.where,
  what: f.what,
  evidence: `规则 ${f.rule}（${f.dimension}）`,
  status: "verified" as const,
  severity: (f.severity === "critical" ? "high" : f.severity === "warning" ? "medium" : "low") as
    | "low"
    | "medium"
    | "high",
}));

const reportMd = [
  "# 器灵 DDD 结构审阅报告",
  "",
  `- **综合得分：** **${ddd.total_score} / 100**（等级 **${ddd.grade}**）`,
  `- **问题统计：** 严重 ${ddd.severity_counts.critical} / 警告 ${ddd.severity_counts.warning} / 提示 ${ddd.severity_counts.info}`,
  `- **审阅维度：** ${ddd.dimensions_checked.join("、")}`,
  "",
  "## 分维度得分",
  "",
  "| 维度 | 得分 |",
  "|------|------|",
  ...Object.entries(ddd.scores).map(([k, v]) => `| ${k} | ${v} |`),
  "",
  "## 问题清单（按严重度）",
  "",
  ...(ordered.length > 0
    ? ordered.map((f) => `- **[${f.severity}]** ${f.what}\n  - 位置：\`${f.where}\`\n  - 方向：${f.suggestion}`)
    : ["- 未发现结构性问题"]),
  "",
  "## 未验证项（诚实边界）",
  "",
  ...(ddd.unverified.length > 0 ? ddd.unverified.map((u) => `- ${u}`) : ["- 无"]),
  "",
  "## 重构方案复核",
  "",
  ...(planReview
    ? [
        `- 结论：${planReview.approved ? "通过" : "待完善"} — ${planReview.summary}`,
        ...(planReview.criticalIssues.length > 0 ? planReview.criticalIssues.map((x) => `- 待完善：${x}`) : []),
      ]
    : ["- 未生成重构方案（--no-plan 或无结构问题）"]),
].join("\n");

await artifact.markdown("ql-ddd-report", reportMd, {
  title: "DDD 结构审阅报告",
  description: `综合得分 ${ddd.total_score}/100（等级 ${ddd.grade}），检出 ${ddd.finding_count} 个结构问题。`,
  primary: true,
});

const result: DddWorkflowReport = {
  conclusion: `DDD 四维度审阅完成：综合得分 ${ddd.total_score}/100（等级 ${ddd.grade}），检出 ${ddd.finding_count} 个结构问题（严重 ${ddd.severity_counts.critical} 条）${
    planReview ? `；重构方案${planReview.approved ? "已通过独立复核" : "待完善"}` : ""
 }。审阅只做诊断，未修改任何业务代码。**下一步（主会话必做）**：按 /ql-ddd 的 D26/D28 讨论会流程继续——报告解读（findings 翻译业务语言）→ AskUserQuestion 确认进入讨论会 → T1-T7 逐主题收敛（含领域契约与目录依赖铁律）→ 冻结前自检清单全绿 → 冻结《DDD 改造蓝图》（工作流不覆盖 AskUserQuestion 交互段）。`,
  findings: findingsForReport,
  verified: verifiedChecks,
  notCovered: notCoveredChecks,
};
return result;
