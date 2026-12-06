/* zcode-workflow
description: 器灵波次并行构建工作流——先由确定性脚本 scripts/build-prep.mjs 零探索生成波次与单任务切片 briefs/（含孤儿 worktree 清扫与 Safe Resume Gate），波次并行实现加绿基线门控，再由 scripts/review-pack.mjs 预打包静态预检并独立评审，阻断项走单修复员批修与增量复审。
whenToUse: 契约已冻结，需要按波次并行实现多个端点并强制经过确定性预编译、测试门控与预打包独立评审时使用。
args:
  testCmd:
    type: string
    description: 绿基线验证命令的 npm script 名称（例如 test 或 validate）
    default: validate
  reviewDepth:
    type: string
    description: 独立评审深度（quick | standard | deep；命中安全或核心架构路径自动升档 deep）
    default: standard
  singlePass:
    type: boolean
    description: 是否单阶段直接实现（跳过骨架阶段，棕地推荐 true）
    default: true
  prepScript:
    type: string
    description: 器灵 build-prep.mjs 脚本路径（缺省指向插件自带脚本；跨项目使用时保持默认即可）
    default: __QL_PLUGIN_ROOT__/scripts/engine/build-prep.mjs
  reviewPackScript:
    type: string
    description: 器灵 review-pack.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/review-pack.mjs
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

interface CoverageEntry {
  /** 任务唯一标识 */
  id: string;
  /** 端点或事件目标描述 */
  target: string;
  /** 简要说明 */
  summary: string;
  /** 规划状态 */
  status: string;
  /** 所属波次编号 */
  wave: number | null;
  /** 严格度级别 */
  strictness: string | null;
  /** 单任务切片路径 */
  brief: string | null;
}

interface ResumeAnomaly {
  /** 检测到异常的任务 ID */
  task_id: string;
  /** 相关提交列表 */
  commits: string[];
}

interface PrepPlan {
  /** 实现基线（greenfield | brownfield） */
  baseline: string;
  /** 是否单阶段直填 */
  single_pass: boolean;
  /** 派发建议模式 */
  dispatch_mode: string;
  /** 共享接口清单 */
  shared_interfaces: { name: string; consumer_count: number }[];
  /** Kahn 拓扑排序波次列表 */
  waves: { wave: number; parallel: boolean; tasks: string[] }[];
  /** 全量覆盖矩阵 */
  coverage_matrix: CoverageEntry[];
  /** 安全续跑门检出的潜在重复任务 */
  resume_anomalies?: ResumeAnomaly[];
  /** 已清扫的残留孤儿 worktree */
  reaped_worktrees?: string[];
}

interface FallbackTask {
  /** 任务唯一标识（英文短 slug） */
  id: string;
  /** 端点或模块中文名称 */
  title: string;
  /** 具体实现指令与验收标准 */
  instruction: string;
}

interface FallbackPlan {
  /** 按依赖顺序划分的构建波次 */
  waves: { wave: number; tasks: FallbackTask[] }[];
}

interface ReviewFinding {
  /** 相对工作区的文件与行号，例如 src/app.ts:42 */
  where: string;
  /** 一句话说明缺陷内容 */
  what: string;
  /** 亲眼读到的代码或命令证据 */
  evidence: string;
  /** 严重度 */
  severity: "low" | "medium" | "high";
  /** 置信度：仅 high 阻断交付 */
  confidence: "low" | "medium" | "high";
}

interface ReviewVerdict {
  /** 是否批准（仅存在高置信度阻断项时为 false） */
  approved: boolean;
  /** 高置信度阻断性缺陷（空数组表示无阻断） */
  criticalFindings: ReviewFinding[];
  /** 中低置信度疑虑与非阻断建议（供人工确认，不阻断交付） */
  openQuestions: string[];
  /** 一句话评审总结 */
  summary: string;
}

interface BuildWorkflowReport {
  /** 两到三句话总结构建、验证与评审最终结果 */
  conclusion: string;
  /** 留存的阻断性或待关注发现 */
  findings: {
    where: string;
    what: string;
    evidence: string;
    status: "verified" | "unconfirmed";
    severity: "low" | "medium" | "high";
  }[];
  /** 已通过确定性命令或独立评审核实的检查 */
  verified: string[];
  /** 未覆盖或未能执行的检查及原因 */
  notCovered: string[];
}

const testScript = typeof args.testCmd === "string" && args.testCmd.length > 0 ? args.testCmd : "validate";
const reviewDepth =
  typeof args.reviewDepth === "string" &&
  (args.reviewDepth === "quick" || args.reviewDepth === "standard" || args.reviewDepth === "deep")
    ? args.reviewDepth
    : "standard";
const singlePass = args.singlePass !== false;
const prepScript = resolveScript(String(args.prepScript ?? ""), "./scripts/build-prep.mjs");
const reviewPackScript = resolveScript(String(args.reviewPackScript ?? ""), "./scripts/review-pack.mjs");

artifact.board("build-board", {
  title: "波次构建任务看板",
  key: "id",
  status: "status",
  columns: ["构建中", "已完成"],
  cardTitle: "title",
  detail: [{ field: "wave", label: "波次" }],
});

phase("预编译契约并划分构建波次");
const prepArgs = [prepScript, "--root", ".", "--reap-orphans", "--json"];
if (singlePass) prepArgs.push("--single-pass");

const prepRun = await world.run("node", prepArgs, { output: { tail: 32_768 } });
let waves: { wave: number; tasks: { id: string; title: string; instruction: string }[] }[] = [];
const verifiedChecks: string[] = [];
const notCoveredChecks: string[] = [];

if (prepRun.exitCode === 0) {
  const planRaw = await files.read(".qiling/planning/build/plan.json");
  const plan = JSON.parse(planRaw) as PrepPlan;
  if (plan.reaped_worktrees && plan.reaped_worktrees.length > 0) {
    log(`已自动清扫 ${plan.reaped_worktrees.length} 个残留孤儿 worktree`);
  }
  if (plan.resume_anomalies && plan.resume_anomalies.length > 0) {
    log(`续跑核对提醒：${plan.resume_anomalies.map((x) => x.task_id).join("、")} 已有提交但缺少波次报告，请确认不重复实现`);
  }
  const covMap = new Map<string, CoverageEntry>();
  for (const c of plan.coverage_matrix) covMap.set(c.id, c);

  waves = plan.waves.map((w) => ({
    wave: w.wave,
    tasks: w.tasks.map((id) => {
      const cov = covMap.get(id);
      const briefPath = cov?.brief ?? `.qiling/planning/build/briefs/${id}.md`;
      return {
        id,
        title: cov ? `${cov.target} · ${cov.summary || id}` : id,
        instruction:
          `请先读取单任务切片 ${briefPath}（不要通读整份 openapi.yaml），` +
          `严格按切片中的契约片段、Schema 闭包、存量锚点与设计决策完成实现与测试。` +
          `脚本会在本波结束后统一跑全套验证，请只跑与你改动直接相关的单点测试。`,
      };
    }),
  }));
  verifiedChecks.push(`确定性预编译完成（${waves.length} 个波次，基线=${plan.baseline}）`);
  log(`预编译完成：共 ${waves.length} 个波次（基线=${plan.baseline}，单阶段=${plan.single_pass ? "是" : "否"}）`);
} else {
  log("未检测到预编译脚本，改由规划员读取契约划分波次");
  const planner = agent(
    "构建规划员",
    "你是器灵构建规划员。只读 .qiling/planning/context/openapi.yaml 与项目源码，不修改任何文件。若契约不可用或存在矛盾，请直接升级询问而不是猜测。请用中文回答。",
  );
  const fallback = await planner.ask<FallbackPlan>(
    "请读取 .qiling/planning/context/openapi.yaml，按依赖关系划分为若干构建波次（waves），每波列出可并行的任务。",
  );
  waves = fallback.waves;
  log(`波次规划完成：共 ${waves.length} 个波次`);
}

const fixer = agent(
  "批量修复员",
  "你负责根据测试失败日志或评审阻断清单做最小范围修复，不顺手重构无关文件。如果某条检查客观无法通过或指令互相矛盾，请直接升级说明，不要篡改测试断言。请用中文回答。",
);

let allGreen = true;
for (const wave of waves) {
  phase("按波次并行实现功能代码");
  log(`正在执行第 ${wave.wave} 波，共 ${wave.tasks.length} 个并行任务`);
  await Promise.all(
    wave.tasks.map(async (task) => {
      report({ id: task.id, title: task.title, wave: wave.wave, status: "构建中" }, "build-board");
      const worker = agent(
        `构建员·W${wave.wave}-${task.id}`,
        "你是器灵构建实现员。遵循精简读取纪律（优先读任务切片 briefs/*.md，大文件局部读），只改边界内文件，不绕过类型检查。遇到无法满足的契约矛盾时直接升级询问。请用中文回答。",
      );
      await worker.ask(`请实现任务「${task.title}」：\n${task.instruction}`);
      report({ id: task.id, title: task.title, wave: wave.wave, status: "已完成" }, "build-board");
    }),
  );

  phase("确认本波变更通过测试门控");
  let wavePassed = false;
  for (let round = 1; round <= 3; round++) {
    const check = await world.run("npm", ["run", testScript], { output: { tail: 16_384 } });
    if (check.exitCode === 0) {
      wavePassed = true;
      log(`第 ${wave.wave} 波验证通过（npm run ${testScript}）`);
      break;
    }
    log(`第 ${wave.wave} 波验证未通过，正在进行第 ${round} 轮定向修复`);
    await fixer.ask(
      `验证命令 npm run ${testScript} 失败（退出码 ${check.exitCode}）：\n${check.stderr}\n${check.stdout}\n请定位根因并做最小修复。`,
    );
  }
  if (!wavePassed) {
    allGreen = false;
    notCoveredChecks.push(`第 ${wave.wave} 波在 3 轮修复后仍未通过 npm run ${testScript}`);
    break;
  }
}

if (allGreen) {
  verifiedChecks.push(`npm run ${testScript} 退出码 0`);
}

phase("预打包变更并请独立评审员核查");
const packRun = await world.run(
  "node",
  [reviewPackScript, "--root", ".", "--depth", reviewDepth, "--round", "1", "--json"],
  { output: { tail: 16_384 } },
);

let reviewInstructions: string;
if (packRun.exitCode === 0) {
  log(`评审预打包与静态预检完成（档位：${reviewDepth}）`);
  reviewInstructions = [
    "请一次性读取 .qiling/planning/build/review-package.md 完成独立评审，重点寻找什么会破坏正确性、遗漏了什么契约要求。",
    "严格遵守以下纪律：",
    "1. 不要重跑 git diff / git log，也不要全仓漫游；仅在 hunk 被截断或你能点名具体跨文件风险时做定向读取；",
    `2. 绿基线验证（npm run ${testScript}）已由工作流统一执行（结果：${allGreen ? "通过" : "未通过"}），不要重跑整套测试；`,
    "3. 仅高置信度阻断缺陷写入 criticalFindings 并令 approved=false；中低置信度疑虑与风格建议写入 openQuestions。",
  ].join("\n");
} else {
  let fallbackDiff = "";
  try {
    fallbackDiff = await git.diff();
  } catch {
    fallbackDiff = "(无法获取 git diff，请直接检查本次修改的文件)";
  }
  reviewInstructions =
    "请对照 .qiling/planning/context/openapi.yaml 核查以下变更，重点指出契约遗漏与逻辑缺陷（不要重跑整套测试）：\n" +
    fallbackDiff.slice(0, 60_000);
}

const reviewer = agent(
  "独立评审员",
  "你是器灵独立评审员（全新上下文）。只读代码、评审包与契约，绝不修改任何文件。请站在挑刺视角用实证指出真实缺陷，无法证实的疑虑标为低置信度。请用中文回答。",
);
let review = await reviewer.ask<ReviewVerdict>(reviewInstructions);
for (const f of review.criticalFindings) {
  report({ round: 1, ...f });
}

if (!review.approved && review.criticalFindings.length > 0) {
  phase("批量修复阻断项并做增量复审");
  const baseRun = await world.run("git", ["rev-parse", "HEAD"], { output: { tail: 1024 } });
  const fixBase = baseRun.exitCode === 0 ? baseRun.stdout.trim() : "";

  const issueText = review.criticalFindings
    .map((f, i) => `${i + 1}. [${f.where}] ${f.what}（证据：${f.evidence}）`)
    .join("\n");
  await fixer.ask(
    `独立评审发现以下高置信度阻断项，请一次性批量修复（不要破坏既有测试）：\n${issueText}`,
  );

  const recheck = await world.run("npm", ["run", testScript], { output: { tail: 16_384 } });
  allGreen = recheck.exitCode === 0;
  if (!allGreen) {
    notCoveredChecks.push(`修复阻断项后 npm run ${testScript} 仍失败（退出码 ${recheck.exitCode}）`);
  }

  let repackOk = false;
  if (fixBase.length > 0) {
    const repack = await world.run(
      "node",
      [reviewPackScript, "--root", ".", "--base", fixBase, "--round", "2", "--json"],
      { output: { tail: 16_384 } },
    );
    repackOk = repack.exitCode === 0;
  }

  const reReviewer = agent(
    "独立复审员",
    "你是器灵独立复审员（全新上下文）。绝不修改任何文件。只核对上轮阻断项是否真正解决以及本次修复是否引入新破坏，不重新审查未改动代码。请用中文回答。",
  );
  review = await reReviewer.ask<ReviewVerdict>(
    repackOk
      ? `请读取增量复审包 .qiling/planning/build/review-package-r2.md，逐条确认以下阻断项是否已解决且未引入新破坏：\n${issueText}`
      : `请检查最近一次修复变更，确认以下阻断项是否已解决且未引入新破坏：\n${issueText}`,
  );
}

if (review.approved) {
  verifiedChecks.push(`独立评审通过（档位=${reviewDepth}）`);
} else {
  notCoveredChecks.push("独立评审仍有未闭环的高置信度阻断项，需人工介入或显式豁免");
}

await artifact.markdown(
  "ql-build-report",
  [
    "# 器灵波次构建与评审报告",
    "",
    `- **测试门控：** ${allGreen ? `通过（npm run ${testScript}）` : "未通过"}`,
    `- **评审档位：** \`${reviewDepth}\``,
    `- **独立评审结论：** ${review.approved ? "通过" : "存在阻断项"} — ${review.summary}`,
    "",
    "## 高置信度阻断项",
    ...(review.criticalFindings.length > 0
      ? review.criticalFindings.map((f) => `- \`${f.where}\` [${f.severity}] ${f.what}（证据：${f.evidence}）`)
      : ["- 无阻断性问题"]),
    "",
    "## 待人工确认与非阻断观察",
    ...(review.openQuestions.length > 0 ? review.openQuestions.map((q) => `- ${q}`) : ["- 无"]),
  ].join("\n"),
  {
    title: "波次构建与评审报告",
    description: `${waves.length} 个波次构建完成，测试门控${allGreen ? "通过" : "未通过"}，独立评审${review.approved ? "通过" : "需修改"}。`,
    primary: true,
  },
);

const result: BuildWorkflowReport = {
  conclusion: `本次共执行 ${waves.length} 个波次：测试门控${allGreen ? "通过" : "未通过"}，独立评审${review.approved ? "通过" : "仍有阻断项"}。${review.summary}`,
  findings: review.criticalFindings.map((f) => ({
    where: f.where,
    what: f.what,
    evidence: f.evidence,
    status: f.confidence === "high" ? "verified" : "unconfirmed",
    severity: f.severity,
  })),
  verified: verifiedChecks,
  notCovered: notCoveredChecks,
};
return result;
