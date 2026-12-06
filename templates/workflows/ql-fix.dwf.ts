/* zcode-workflow
description: 器灵缺陷修复工作流——严格执行复现优先、根因分析、爆炸半径预估（blast-radius）、最小修复与回归验证门控，再由预打包独立评审确认真正解决根因。
whenToUse: 缺陷定位复杂、涉及公共接口或跨文件回归风险，希望用工作流强制把关「复现→根因→影响面→最小修复→回归评审」全链路时使用。
args:
  bug:
    type: string
    required: true
    description: Bug 现象、报错原文或复现线索
  testCmd:
    type: string
    description: 回归测试命令的 npm script 名称（默认 test）
    default: test
  blastScript:
    type: string
    description: 器灵 blast-radius.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/blast-radius.mjs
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

interface RootCauseDiagnosis {
  /** 是否已稳定复现（未复现禁止进入修复） */
  reproduced: boolean;
  /** 固化复现的测试文件或命令 */
  reproEvidence: string;
  /** 一句话根因结论：X 是根因，因为 Y */
  rootCause: string;
  /** 计划修改的公共符号或文件路径（供爆炸半径扫描） */
  targetSymbols: string[];
  /** 最小修复计划 */
  minimalFixPlan: string;
}

interface FixReview {
  /** 是否真正解决了根因且无新回归 */
  approved: boolean;
  /** 阻断项 */
  criticalIssues: string[];
  /** 非阻断观察 */
  notes: string[];
  /** 一句话总结 */
  summary: string;
}

interface FixWorkflowReport {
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

const bugDesc = String(args.bug ?? "").trim();
const testScript = typeof args.testCmd === "string" && args.testCmd.length > 0 ? args.testCmd : "test";
const blastScript = resolveScript(String(args.blastScript ?? ""), "./scripts/blast-radius.mjs");
const reviewPackScript = resolveScript(String(args.reviewPackScript ?? ""), "./scripts/review-pack.mjs");

const verifiedChecks: string[] = [];
const notCoveredChecks: string[] = [];

phase("复现缺陷并定位唯一根因");
const investigator = agent(
  "缺陷根因分析员",
  "你是严谨的缺陷根因分析员。必须先复现并核对 decisions.md 区分缺陷与有意设计。本阶段严禁修改生产代码（可新增失败测试固化复现）。无法复现请诚实标记 reproduced=false。请用中文回答。",
);
const diagnosis = await investigator.ask<RootCauseDiagnosis>(
  `请复现并定位以下缺陷的根因（不要修改生产代码）：\n${bugDesc}\n\n` +
    "请返回：是否已稳定复现、复现证据、唯一根因结论（X 是根因，因为 Y）、拟修改的符号/文件路径清单以及最小修复计划。",
);
log(`根因分析结论：reproduced=${diagnosis.reproduced} — ${diagnosis.rootCause}`);

if (!diagnosis.reproduced) {
  await artifact.markdown(
    "ql-fix-report",
    [
      "# 器灵缺陷修复报告（已中止：尚未复现）",
      "",
      `- **缺陷描述：** ${bugDesc}`,
      `- **排查结论：** ${diagnosis.rootCause}`,
      `- **证据与排除项：** ${diagnosis.reproEvidence}`,
    ].join("\n"),
    { title: "缺陷修复报告（待补充复现信息）", primary: true },
  );
  const blocked: FixWorkflowReport = {
    conclusion: `未能稳定复现该缺陷，按根因铁律未修改生产代码：${diagnosis.rootCause}`,
    findings: [],
    verified: [],
    notCovered: ["未能建立稳定复现路径，需要补充日志或环境信息"],
  };
  return blocked;
}
verifiedChecks.push(`已建立复现并定位根因：${diagnosis.reproEvidence}`);

phase("评估修改爆炸半径并实施最小修复");
let blastNote = "未识别到跨文件公共目标，按局部最小修复处理。";
if (diagnosis.targetSymbols.length > 0) {
  const blastRun = await world.run(
    "node",
    [blastScript, "--root", ".", "--targets", diagnosis.targetSymbols.join(","), "--json"],
    { output: { tail: 32_768 } },
  );
  if (blastRun.exitCode === 0 && blastRun.stdout.trim().length > 0) {
    blastNote = `爆炸半径分析结果（certain/likely 必须确认无回归）：\n${blastRun.stdout.slice(0, 8000)}`;
    verifiedChecks.push(`爆炸半径扫描完成（目标：${diagnosis.targetSymbols.join(", ")}）`);
  }
}

const fixer = agent(
  "最小修复实现员",
  "你是器灵缺陷修复实现员。严格按根因结论做最小修复并补齐锁定该 bug 的回归测试，绝不搭车重构无关代码，绝不弱化测试断言。请用中文回答。",
);
await fixer.ask(
  [
    `缺陷描述：${bugDesc}`,
    `根因结论：${diagnosis.rootCause}`,
    `最小修复计划：${diagnosis.minimalFixPlan}`,
    blastNote,
    "请完成最小修复与回归测试（确保改回旧代码时该测试必红），完成后由工作流统一跑全量回归。",
  ].join("\n\n"),
);

phase("运行全量回归验证门控");
let regPassed = false;
for (let round = 1; round <= 2; round++) {
  const check = await world.run("npm", ["run", testScript], { output: { tail: 16_384 } });
  if (check.exitCode === 0) {
    regPassed = true;
    log(`回归测试通过（npm run ${testScript}）`);
    break;
  }
  log(`回归未通过，正在进行第 ${round} 轮修正`);
  await fixer.ask(`回归测试 npm run ${testScript} 失败：\n${check.stderr}\n${check.stdout}\n请检查是否破坏其他调用方并修正。`);
}
if (regPassed) verifiedChecks.push(`npm run ${testScript} 回归通过`);
else notCoveredChecks.push(`2 轮修复后 npm run ${testScript} 仍未通过（可能属于设计层问题，建议升级 /ql-design）`);

phase("预打包变更并做根因独立评审");
const packRun = await world.run(
  "node",
  [reviewPackScript, "--root", ".", "--depth", "quick", "--round", "1", "--json"],
  { output: { tail: 16_384 } },
);
const reviewer = agent(
  "修复独立评审员",
  "你是器灵缺陷修复独立评审员（全新上下文）。只读不改文件。重点确认：1. 是否修复了真根因而非掩盖症状；2. 回归测试是否真正锁定该 bug；3. 是否引入新回归。请用中文回答。",
);
const review = await reviewer.ask<FixReview>(
  [
    packRun.exitCode === 0
      ? "请一次性读取 .qiling/planning/build/review-package.md 完成评审（不要重跑整套测试）。"
      : "请检查当前修复 diff 完成评审（不要重跑整套测试）。",
    `原缺陷：${bugDesc}`,
    `声明的根因：${diagnosis.rootCause}`,
  ].join("\n"),
);

if (review.approved && review.criticalIssues.length === 0) {
  verifiedChecks.push("修复独立评审通过");
} else {
  notCoveredChecks.push(`独立评审指出 ${review.criticalIssues.length} 项待修问题`);
}

await artifact.markdown(
  "ql-fix-report",
  [
    "# 器灵缺陷修复与评审报告",
    "",
    `- **缺陷描述：** ${bugDesc}`,
    `- **根因结论：** ${diagnosis.rootCause}`,
    `- **复现证据：** ${diagnosis.reproEvidence}`,
    `- **回归测试：** ${regPassed ? `✅ 通过（npm run ${testScript}）` : "❌ 未通过"}`,
    `- **独立评审：** ${review.approved ? "✅ 通过" : "❌ 需修改"} — ${review.summary}`,
    "",
    "## 阻断问题",
    ...(review.criticalIssues.length > 0 ? review.criticalIssues.map((x) => `- ${x}`) : ["- 无"]),
    "",
    "## 补充观察",
    ...(review.notes.length > 0 ? review.notes.map((x) => `- ${x}`) : ["- 无"]),
  ].join("\n"),
  {
    title: "缺陷修复与评审报告",
    description: `根因：${diagnosis.rootCause}；回归${regPassed ? "通过" : "未通过"}，评审${review.approved ? "通过" : "待修订"}。`,
    primary: true,
  },
);

const result: FixWorkflowReport = {
  conclusion: `缺陷修复结束：根因「${diagnosis.rootCause}」，回归测试${regPassed ? "通过" : "未通过"}，独立评审${review.approved ? "通过" : "存在问题"}。`,
  findings: review.criticalIssues.map((item) => ({
    where: diagnosis.targetSymbols[0] ?? "修复区域",
    what: item,
    evidence: "修复独立评审报告",
    status: "verified",
    severity: "high",
  })),
  verified: verifiedChecks,
  notCovered: notCoveredChecks,
};
return result;
