/* zcode-workflow
description: 器灵增量加功能工作流——支持增量草案冲突预览（change-delta）、聚焦新增范围实现与测试、确定性验证门控与预打包独立评审。
whenToUse: 在已有器灵契约的项目上纯追加新功能，需要严格限定增量范围并走预打包评审与回归验证时使用。
args:
  feature:
    type: string
    required: true
    description: 本次要追加的功能描述与验收目标
  changeId:
    type: string
    description: 可选：已创建的 .qiling/planning/changes/<id> 增量草案 ID
    default: ""
  testCmd:
    type: string
    description: 验证与回归命令的 npm script 名称（默认 validate）
    default: validate
  reviewDepth:
    type: string
    description: 独立评审深度（quick | standard | deep）
    default: standard
  changeDeltaScript:
    type: string
    description: 器灵 change-delta.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/change-delta.mjs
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

interface AddReview {
  /** 是否批准 */
  approved: boolean;
  /** 高置信度阻断项 */
  criticalIssues: string[];
  /** 非阻断观察 */
  openQuestions: string[];
  /** 一句话总结 */
  summary: string;
}

interface AddWorkflowReport {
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

const feature = String(args.feature ?? "").trim();
const changeId = typeof args.changeId === "string" ? args.changeId.trim() : "";
const testScript = typeof args.testCmd === "string" && args.testCmd.length > 0 ? args.testCmd : "validate";
const reviewDepth =
  typeof args.reviewDepth === "string" &&
  (args.reviewDepth === "quick" || args.reviewDepth === "standard" || args.reviewDepth === "deep")
    ? args.reviewDepth
    : "standard";
const changeDeltaScript = resolveScript(String(args.changeDeltaScript ?? ""), "./scripts/change-delta.mjs");
const reviewPackScript = resolveScript(String(args.reviewPackScript ?? ""), "./scripts/review-pack.mjs");

const verifiedChecks: string[] = [];
const notCoveredChecks: string[] = [];

phase("检查增量草案与实现功能代码");
let deltaContext = "";
if (changeId.length > 0) {
  const prev = await world.run("node", [changeDeltaScript, "preview", changeId, "--root", ".", "--json"], {
    output: { tail: 16_384 },
  });
  if (prev.exitCode === 0) {
    deltaContext = `关联增量草案 ${changeId}（请以 .qiling/planning/changes/${changeId}/delta.yaml 为增量规格来源）：\n${prev.stdout}`;
    verifiedChecks.push(`增量草案 ${changeId} 冲突检查通过`);
    log(`增量草案 ${changeId} 预览完成`);
  } else {
    notCoveredChecks.push(`增量草案 ${changeId} 预览失败，请检查 delta.yaml`);
  }
}

const builder = agent(
  "增量功能实现员",
  "你是器灵增量加功能实现员。只实现本次新增功能与配套测试，严格复用既有 schema/工具/风格，不重构或破坏已有能力。遇到契约冲突请直接升级询问。请用中文回答。",
);
await builder.ask(
  [
    `本次新增功能：${feature}`,
    deltaContext,
    "请对照契约/增量草案完成代码实现、错误处理与单元测试，不要修改无关文件。",
  ].join("\n\n"),
);

phase("执行全量验证与回归门控");
const fixer = agent(
  "验证修复员",
  "你负责根据验证失败日志定位根因并做最小修复，不弱化测试断言。请用中文回答。",
);
let passed = false;
for (let round = 1; round <= 3; round++) {
  const check = await world.run("npm", ["run", testScript], { output: { tail: 16_384 } });
  if (check.exitCode === 0) {
    passed = true;
    log(`验证与回归通过（npm run ${testScript}）`);
    break;
  }
  log(`验证未通过，正在进行第 ${round} 轮定向修复`);
  await fixer.ask(`npm run ${testScript} 失败：\n${check.stderr}\n${check.stdout}\n请做最小修复。`);
}
if (passed) verifiedChecks.push(`npm run ${testScript} 退出码 0`);
else notCoveredChecks.push(`3 轮修复后 npm run ${testScript} 仍失败`);

phase("预打包变更并执行独立评审");
const packRun = await world.run(
  "node",
  [reviewPackScript, "--root", ".", "--depth", reviewDepth, "--round", "1", "--json"],
  { output: { tail: 16_384 } },
);
const reviewer = agent(
  "增量独立评审员",
  "你是器灵独立评审员（全新上下文）。只读不改文件。遵循单包优先、禁全仓漫游、禁重跑已绿测试、仅高置信度阻断项拒审纪律。请用中文回答。",
);
const review = await reviewer.ask<AddReview>(
  packRun.exitCode === 0
    ? `请一次性读取 .qiling/planning/build/review-package.md，核查新增功能「${feature}」是否契约一致、无回归且测试真实有效。`
    : `请核查新增功能「${feature}」的当前代码变更是否契约一致、无回归且测试真实有效（不要重跑整套测试）。`,
);

if (review.approved && review.criticalIssues.length === 0) {
  verifiedChecks.push(`独立评审通过（档位=${reviewDepth}）`);
} else {
  notCoveredChecks.push(`独立评审发现 ${review.criticalIssues.length} 项阻断问题`);
}

await artifact.markdown(
  "ql-add-report",
  [
    "# 器灵增量功能构建报告",
    "",
    `- **新增功能：** ${feature}`,
    `- **关联草案：** ${changeId || "无（主契约就地修订）"}`,
    `- **验证门控：** ${passed ? `✅ 通过（npm run ${testScript}）` : "❌ 未通过"}`,
    `- **独立评审（${reviewDepth} 档）：** ${review.approved ? "✅ 通过" : "❌ 需修改"} — ${review.summary}`,
    "",
    "## 阻断发现",
    ...(review.criticalIssues.length > 0 ? review.criticalIssues.map((x) => `- ${x}`) : ["- 无"]),
    "",
    "## 待人工确认与非阻断观察",
    ...(review.openQuestions.length > 0 ? review.openQuestions.map((x) => `- ${x}`) : ["- 无"]),
  ].join("\n"),
  {
    title: "增量功能构建与评审报告",
    description: `验证门控${passed ? "通过" : "未通过"}，独立评审${review.approved ? "通过" : "有阻断项"}。`,
    primary: true,
  },
);

const result: AddWorkflowReport = {
  conclusion: `增量功能「${feature}」已实现：验证门控${passed ? "通过" : "未通过"}，独立评审${review.approved ? "通过" : "存在阻断项"}。${review.summary}`,
  findings: review.criticalIssues.map((item) => ({
    where: changeId || "新增改动",
    what: item,
    evidence: "增量独立评审报告",
    status: "verified",
    severity: "high",
  })),
  verified: verifiedChecks,
  notCovered: notCoveredChecks,
};
return result;
