/* zcode-workflow
description: 器灵交付双门工作流——检查工作区洁净度与在途增量变更（change-delta），串行执行确定性验证门与预打包独立评审门，双门全绿后产出交付决策报告。
whenToUse: 构建完成后准备交付收尾，需要严格执行「工作区干净 + 验证通过 + 独立评审通过」交付门控并核查在途增量草案时使用。
args:
  verifyScript:
    type: string
    description: 验证门运行的 npm script 名称（默认 validate）
    default: validate
  reviewDepth:
    type: string
    description: 独立评审深度（quick | standard | deep；安全与核心架构路径自动升档 deep）
    default: standard
  reviewPackScript:
    type: string
    description: 器灵 review-pack.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/review-pack.mjs
  changeDeltaScript:
    type: string
    description: 器灵 change-delta.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/change-delta.mjs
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

interface ChangeListResult {
  active_changes?: { id: string; type: string; status: string; conflicts?: string[] }[];
  conflicts?: string[];
}

interface DeliverFinding {
  /** 相对工作区的文件与行号 */
  where: string;
  /** 一句话说明阻断或待关注问题 */
  what: string;
  /** 代码或命令实证 */
  evidence: string;
  /** 严重度 */
  severity: "low" | "medium" | "high";
}

interface DeliverReview {
  /** 是否批准交付（存在高置信度阻断项时必须为 false） */
  approved: boolean;
  /** 契约符合性结论 */
  contractCheck: string;
  /** 正确性与边界结论 */
  correctnessCheck: string;
  /** 代码库一致性结论 */
  consistencyCheck: string;
  /** 阻断项清单（空数组表示无阻断） */
  blockers: DeliverFinding[];
  /** 供人工参考的非阻断观察 */
  notes: string[];
}

interface DeliverWorkflowReport {
  /** 交付放行总结 */
  conclusion: string;
  /** 交付前仍存在的阻断发现 */
  findings: {
    where: string;
    what: string;
    evidence: string;
    status: "verified" | "unconfirmed";
    severity: "low" | "medium" | "high";
  }[];
  /** 已核实的门控项 */
  verified: string[];
  /** 未通过或待人工确认的项 */
  notCovered: string[];
}

const verifyScript = typeof args.verifyScript === "string" && args.verifyScript.length > 0
  ? args.verifyScript
  : "validate";
const reviewDepth =
  typeof args.reviewDepth === "string" &&
  (args.reviewDepth === "quick" || args.reviewDepth === "standard" || args.reviewDepth === "deep")
    ? args.reviewDepth
    : "standard";
const reviewPackScript = resolveScript(String(args.reviewPackScript ?? ""), "./scripts/review-pack.mjs");
const changeDeltaScript = resolveScript(String(args.changeDeltaScript ?? ""), "./scripts/change-delta.mjs");

const verifiedChecks: string[] = [];
const notCoveredChecks: string[] = [];

phase("检查工作区状态、在途变更与验证门");
let branchName = "detached";
let treeClean = false;
let changedSummary = "";
try {
  const status = await git.status();
  branchName = status.branch ?? "detached";
  treeClean = status.clean;
  changedSummary = [...status.staged, ...status.unstaged, ...status.untracked].join(", ");
} catch {
  notCoveredChecks.push("当前目录不是 git 仓库，无法校验工作区洁净度");
}

if (treeClean) {
  verifiedChecks.push(`工作区干净（分支：${branchName}）`);
} else if (changedSummary.length > 0) {
  notCoveredChecks.push(`工作区存在未提交变更（宪法 C3 交付前需先提交）：${changedSummary.slice(0, 300)}`);
}

// 检查是否存在待归档的在途增量变更草案（changes/）
let pendingChanges: string[] = [];
let changeConflicts: string[] = [];
const deltaList = await world.run("node", [changeDeltaScript, "list", "--root", ".", "--json"], {
  output: { tail: 16_384 },
});
if (deltaList.exitCode === 0 && deltaList.stdout.trim().length > 0) {
  try {
    const parsed = JSON.parse(deltaList.stdout) as ChangeListResult;
    pendingChanges = (parsed.active_changes ?? []).map((c) => `${c.id} [${c.type}/${c.status}]`);
    changeConflicts = parsed.conflicts ?? [];
    if (pendingChanges.length > 0) {
      log(`发现在途增量草案 ${pendingChanges.length} 个：${pendingChanges.join("、")}`);
    }
    if (changeConflicts.length > 0) {
      notCoveredChecks.push(`在途增量草案存在路径冲突：${changeConflicts.join("；")}`);
    }
  } catch {
    /* 忽略非 JSON 输出 */
  }
}

const gate = await world.run("npm", ["run", verifyScript], { output: { tail: 16_384 } });
const verifyPassed = gate.exitCode === 0;
log(`确定性验证门（npm run ${verifyScript}）：${verifyPassed ? "通过" : "失败"}`);
if (verifyPassed) {
  verifiedChecks.push(`npm run ${verifyScript} 退出码 0`);
} else {
  notCoveredChecks.push(`npm run ${verifyScript} 失败（退出码 ${gate.exitCode}）`);
}

phase("预打包变更并执行独立交付评审");
const packRun = await world.run(
  "node",
  [reviewPackScript, "--root", ".", "--depth", reviewDepth, "--round", "1", "--json"],
  { output: { tail: 16_384 } },
);

let reviewPrompt: string;
if (packRun.exitCode === 0) {
  log(`交付评审预打包完成（档位：${reviewDepth}）`);
  reviewPrompt = [
    `请一次性读取 .qiling/planning/build/review-package.md 评审待交付变更（分支：${branchName}）。`,
    "请重点检查会破坏交付的真实问题（契约合规、逻辑正确性、代码库一致性），不要全仓漫游，不要重跑已通过的验证命令。",
    "仅将有确凿证据的高置信度缺陷写入 blockers 并令 approved=false；其余写入 notes。",
  ].join("\n");
} else {
  let diffText = "";
  try {
    diffText = await git.diff();
  } catch {
    diffText = "(无 git diff)";
  }
  reviewPrompt =
    `请评审当前待交付变更（分支：${branchName}），给出契约符合性、正确性与一致性结论，不要修改文件：\n` +
    diffText.slice(0, 60_000);
}

const reviewer = agent(
  "独立交付评审员",
  "你是器灵独立交付评审员（全新上下文）。只读评审包、代码与契约，绝不修改任何文件。给出契约符合性、正确性、代码库一致性三项独立结论。请用中文回答。",
);
const review = await reviewer.ask<DeliverReview>(reviewPrompt);
for (const b of review.blockers) {
  report(b);
}

if (review.approved && review.blockers.length === 0) {
  verifiedChecks.push(`独立交付评审通过（档位=${reviewDepth}）`);
} else {
  notCoveredChecks.push(`独立交付评审存在 ${review.blockers.length} 项阻断问题`);
}

const canDeliver = treeClean && verifyPassed && review.approved && review.blockers.length === 0 && changeConflicts.length === 0;

await artifact.markdown(
  "ql-deliver-report",
  [
    "# 器灵交付双门报告",
    "",
    `- **最终放行结论：** ${canDeliver ? "✅ 全部门控通过，可确认推送或创建 PR" : "❌ 存在阻断项，暂不可交付"}`,
    `- **工作区状态：** ${treeClean ? `✅ 干净（分支：\`${branchName}\`）` : `⚠️ 存在未提交改动`}`,
    `- **验证门：** ${verifyPassed ? `✅ 通过（\`npm run ${verifyScript}\`）` : `❌ 失败（exit=${gate.exitCode}）`}`,
    `- **独立评审门（${reviewDepth} 档）：** ${review.approved ? "✅ 通过" : "❌ 拒审"}`,
    `- **在途增量草案（changes/）：** ${pendingChanges.length > 0 ? `${pendingChanges.join("、")}（交付前请确认是否执行 change-delta archive）` : "无"}`,
    "",
    "## 三项独立评审结论",
    `- **契约符合性：** ${review.contractCheck}`,
    `- **正确性：** ${review.correctnessCheck}`,
    `- **代码库一致性：** ${review.consistencyCheck}`,
    "",
    "## 阻断项",
    ...(review.blockers.length > 0
      ? review.blockers.map((b) => `- \`${b.where}\` [${b.severity}] ${b.what}（证据：${b.evidence}）`)
      : ["- 无"]),
    "",
    "## 供人工参考的非阻断观察",
    ...(review.notes.length > 0 ? review.notes.map((n) => `- ${n}`) : ["- 无"]),
  ].join("\n"),
  {
    title: "交付双门报告",
    description: canDeliver ? "工作区干净、验证门与独立评审门全部通过，可继续交付。" : "存在未满足的交付门控项，请查看阻断清单。",
    primary: true,
  },
);

const result: DeliverWorkflowReport = {
  conclusion: canDeliver
    ? `分支 ${branchName} 已通过工作区洁净度、确定性验证门与独立评审门，可以由人工确认后推送或创建 PR。`
    : `分支 ${branchName} 尚未满足全部交付门控（工作区干净=${treeClean}、验证=${verifyPassed}、评审=${review.approved}），请先处理阻断项。`,
  findings: review.blockers.map((b) => ({
    where: b.where,
    what: b.what,
    evidence: b.evidence,
    status: "verified",
    severity: b.severity,
  })),
  verified: verifiedChecks,
  notCovered: notCoveredChecks,
};
return result;
