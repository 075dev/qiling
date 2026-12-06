/* zcode-workflow
description: 器灵功能替换工作流——确定性两跳爆炸半径分析（blast-radius）、增量草案检查（change-delta）、并行完成新实现与调用方改写、全量回归门控及旧痕迹残留专项独立评审。
whenToUse: 需要用新行为置换既有功能、必须完整改写全部调用方且严防旧痕迹残留时使用。
args:
  targets:
    type: string
    required: true
    description: 待替换的旧端点、命令、符号或文件路径（多个用逗号分隔，传给 blast-radius.mjs）
  requirement:
    type: string
    required: true
    description: 新功能的目标行为与替换策略说明（deprecated 过渡或 remove 移除）
  changeId:
    type: string
    description: 可选：已创建的 .qiling/planning/changes/<id> 增量草案 ID
    default: ""
  testCmd:
    type: string
    description: 全量回归验证的 npm script 名称（默认 validate）
    default: validate
  blastScript:
    type: string
    description: 器灵 blast-radius.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/engine/blast-radius.mjs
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

interface BlastItem {
  file: string;
  reason: string;
  is_test: boolean;
}

interface BlastReport {
  targets: string[];
  scanned_files: number;
  certain_count: number;
  likely_count: number;
  unlikely_count: number;
  certain: BlastItem[];
  likely: BlastItem[];
  affected_tests: string[];
  unverified_checks: string[];
}

interface ReplaceReview {
  /** 是否批准（存在旧痕迹残留或契约缺陷时为 false） */
  approved: boolean;
  /** 发现的孤儿引用、旧测试双跑或文档残留清单 */
  leftoverTraces: string[];
  /** 其他高置信度阻断缺陷 */
  criticalIssues: string[];
  /** 一句话总结 */
  summary: string;
}

interface ReplaceWorkflowReport {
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

const targets = String(args.targets ?? "").trim();
const requirement = String(args.requirement ?? "").trim();
const changeId = typeof args.changeId === "string" ? args.changeId.trim() : "";
const testScript = typeof args.testCmd === "string" && args.testCmd.length > 0 ? args.testCmd : "validate";
const blastScript = resolveScript(String(args.blastScript ?? ""), "./scripts/blast-radius.mjs");
const reviewPackScript = resolveScript(String(args.reviewPackScript ?? ""), "./scripts/review-pack.mjs");
const changeDeltaScript = resolveScript(String(args.changeDeltaScript ?? ""), "./scripts/change-delta.mjs");

artifact.table("blast-table", {
  title: "受影响调用方清单（爆炸半径）",
  key: "file",
  columns: [
    { field: "tier", label: "风险分级" },
    { field: "file", label: "受影响文件" },
    { field: "reason", label: "原因" },
  ],
});

const verifiedChecks: string[] = [];
const notCoveredChecks: string[] = [];

phase("扫描两跳爆炸半径与增量草案");
const blastRun = await world.run("node", [blastScript, "--root", ".", "--targets", targets, "--json"], {
  output: { tail: 65_536 },
});
let blast: BlastReport = {
  targets: targets.split(",").map((s) => s.trim()).filter(Boolean),
  scanned_files: 0,
  certain_count: 0,
  likely_count: 0,
  unlikely_count: 0,
  certain: [],
  likely: [],
  affected_tests: [],
  unverified_checks: [],
};

if (blastRun.exitCode === 0 && blastRun.stdout.trim().length > 0) {
  blast = JSON.parse(blastRun.stdout) as BlastReport;
  for (const item of blast.certain) {
    report({ tier: "certain", file: item.file, reason: item.reason }, "blast-table");
  }
  for (const item of blast.likely) {
    report({ tier: "likely", file: item.file, reason: item.reason }, "blast-table");
  }
  verifiedChecks.push(
    `爆炸半径两跳扫描完成（扫 ${blast.scanned_files} 文件：certain=${blast.certain_count}、likely=${blast.likely_count}）`,
  );
  log(`爆炸半径定位完成：直接依赖 ${blast.certain_count} 处，传递依赖 ${blast.likely_count} 处`);
} else {
  notCoveredChecks.push("blast-radius.mjs 未执行成功，改由实现员现场核对调用方");
}

let deltaPreviewNote = "";
if (changeId.length > 0) {
  const prev = await world.run("node", [changeDeltaScript, "preview", changeId, "--root", ".", "--json"], {
    output: { tail: 16_384 },
  });
  if (prev.exitCode === 0) {
    deltaPreviewNote = `已关联增量草案 ${changeId}，预览输出：\n${prev.stdout}`;
    verifiedChecks.push(`增量草案 ${changeId} 冲突预览通过`);
  }
}

phase("实施新功能、旧端点处置与调用方改写");
const certainFiles = blast.certain.map((x) => x.file);
const likelyFiles = blast.likely.map((x) => x.file);

const implementer = agent(
  "功能替换实现员",
  "你是器灵功能替换实现员。必须在同一批次内完成「新能力实现 + 旧能力按策略处置 + 全部 certain/likely 调用方引用改写 + 改写旧测试（禁止新旧双跑）」。遇到无法解决的策略冲突请升级询问。请用中文回答。",
);
await implementer.ask(
  [
    `待替换旧目标：${targets}`,
    `新行为与替换要求：${requirement}`,
    deltaPreviewNote,
    `直接受影响文件（certain，共 ${certainFiles.length} 个）：${certainFiles.join(", ") || "无"}`,
    `传递受影响文件（likely，共 ${likelyFiles.length} 个）：${likelyFiles.join(", ") || "无"}`,
    "请严格按要求完成新实现、旧功能处置、全部调用方改写与测试更新，不顺手重构无关模块。",
  ].join("\n\n"),
);

phase("运行全量回归验证门控");
const fixer = agent(
  "替换回归修复员",
  "你负责根据回归验证失败日志做最小修复，不弱化或删掉有效断言。请用中文回答。",
);

let regPassed = false;
for (let round = 1; round <= 3; round++) {
  const check = await world.run("npm", ["run", testScript], { output: { tail: 16_384 } });
  if (check.exitCode === 0) {
    regPassed = true;
    log(`全量回归验证通过（npm run ${testScript}）`);
    break;
  }
  log(`全量回归未通过，正在进行第 ${round} 轮修复`);
  await fixer.ask(`回归验证 npm run ${testScript} 失败：\n${check.stderr}\n${check.stdout}\n请定位根因并修复。`);
}
if (regPassed) verifiedChecks.push(`npm run ${testScript} 全量回归退出码 0`);
else notCoveredChecks.push(`全量回归在 3 轮修复后仍未通过 npm run ${testScript}`);

phase("专项复核旧痕迹残留与代码质量");
const packRun = await world.run(
  "node",
  [reviewPackScript, "--root", ".", "--depth", "standard", "--round", "1", "--json"],
  { output: { tail: 16_384 } },
);
const reviewTargetText =
  packRun.exitCode === 0
    ? "请先一次性读取 .qiling/planning/build/review-package.md 完成评审，不要重跑整套测试。"
    : "请直接查看本次 git 改动完成评审，不要重跑整套测试。";

const reviewer = agent(
  "旧痕迹专项评审员",
  "你是器灵功能替换独立评审员（全新上下文）。只读不改文件。除常规正确性外，必须专项排查：旧孤儿引用、文档旧用法残留、新旧测试双跑、deprecated 指向错误。请用中文回答。",
);
const review = await reviewer.ask<ReplaceReview>(
  [
    reviewTargetText,
    `本次替换旧目标：${targets}`,
    `爆炸半径受影响文件：${[...certainFiles, ...likelyFiles].join(", ") || "无"}`,
    "请检查是否存在任何旧痕迹残留或破坏性漏洞，并给出裁定。",
  ].join("\n"),
);

const allIssues = [...review.leftoverTraces, ...review.criticalIssues];
if (review.approved && allIssues.length === 0) {
  verifiedChecks.push("旧痕迹残留专项独立评审通过（0 残留）");
} else {
  notCoveredChecks.push(`独立评审检出 ${allIssues.length} 项残留或阻断问题`);
}

await artifact.markdown(
  "ql-replace-report",
  [
    "# 器灵功能替换与爆炸半径报告",
    "",
    `- **替换目标：** \`${targets}\``,
    `- **爆炸半径：** certain=${blast.certain_count} · likely=${blast.likely_count} · unlikely=${blast.unlikely_count}`,
    `- **全量回归：** ${regPassed ? `✅ 通过（npm run ${testScript}）` : "❌ 未通过"}`,
    `- **旧痕迹专项评审：** ${review.approved ? "✅ 通过" : "❌ 发现残留或缺陷"} — ${review.summary}`,
    "",
    "## 旧痕迹残留检查",
    ...(review.leftoverTraces.length > 0 ? review.leftoverTraces.map((x) => `- ${x}`) : ["- 未发现旧痕迹残留"]),
    "",
    "## 其他阻断项",
    ...(review.criticalIssues.length > 0 ? review.criticalIssues.map((x) => `- ${x}`) : ["- 无"]),
  ].join("\n"),
  {
    title: "功能替换与爆炸半径报告",
    description: `影响面 certain=${blast.certain_count} / likely=${blast.likely_count}，回归${regPassed ? "通过" : "未通过"}，旧痕迹评审${review.approved ? "通过" : "有残留"}。`,
    primary: true,
  },
);

const result: ReplaceWorkflowReport = {
  conclusion: `功能替换完成：爆炸半径覆盖 ${blast.certain_count} 处直接依赖与 ${blast.likely_count} 处传递依赖，回归门控${regPassed ? "通过" : "未通过"}，旧痕迹专项评审${review.approved ? "通过" : "有待处理项"}。`,
  findings: allIssues.map((text) => ({
    where: targets,
    what: text,
    evidence: "旧痕迹专项评审报告",
    status: "verified",
    severity: "high",
  })),
  verified: verifiedChecks,
  notCovered: notCoveredChecks,
};
return result;
