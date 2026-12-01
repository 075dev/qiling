/* zcode-workflow
name: ql-deliver
description: 器灵交付双门工作流——串行执行确定性验证门（world.run）与独立评审门（全新上下文评审员），双门全绿后产出交付报告卡片。
whenToUse: 构建完成后准备交付收尾，需要严格执行「验证通过 + 独立评审 approved」双门控时使用。
args:
  verifyScript:
    type: string
    description: 验证门运行的 npm script 名称（默认 validate）
    default: validate
*/

interface DeliverReview {
  /** 是否批准交付 */
  approved: boolean;
  /** 契约符合性结论 */
  contractCheck: string;
  /** 正确性与边界结论 */
  correctnessCheck: string;
  /** 代码库一致性结论 */
  consistencyCheck: string;
  /** 阻断项（空数组表示无阻断） */
  blockers: string[];
}

const verifyScript = typeof args.verifyScript === "string" && args.verifyScript.length > 0
  ? args.verifyScript
  : "validate";

phase("执行确定性验证门");
const gate = await world.run("npm", ["run", verifyScript]);
const verifyPassed = gate.exitCode === 0;
log(`验证门（npm run ${verifyScript}）：${verifyPassed ? "通过" : "失败"}`);

phase("独立评审门（全新上下文）");
const status = await git.status();
const diff = await git.diff();
const reviewer = agent(
  "独立交付评审员",
  "你是器灵独立交付评审员。只读代码与契约，绝不修改任何文件。给出契约符合性、正确性、代码库一致性三项独立结论。",
);
const review = await reviewer.ask<DeliverReview>(
  `请评审当前待交付变更（分支：${status.branch ?? "detached"}）：\n` +
    `改动文件：${[...status.staged, ...status.unstaged].join(", ")}\n\n` +
    `Diff 摘要：\n${diff.slice(0, 60000)}`,
);

const canDeliver = verifyPassed && review.approved && review.blockers.length === 0;
await artifact.markdown(
  "ql-deliver-report",
  [
    "# 器灵交付双门报告",
    "",
    `- **交付放行结论：** ${canDeliver ? "✅ 双门通过，可交付" : "❌ 阻断，不可交付"}`,
    `- **门控 1（验证门）：** ${verifyPassed ? `通过（npm run ${verifyScript}）` : `失败（exit=${gate.exitCode}）`}`,
    `- **门控 2（独立评审门）：** ${review.approved ? "approved" : "rejected"}`,
    "",
    "## 三项评审结论",
    `- **契约符合性：** ${review.contractCheck}`,
    `- **正确性：** ${review.correctnessCheck}`,
    `- **一致性：** ${review.consistencyCheck}`,
    "",
    "## 阻断项",
    ...(review.blockers.length > 0 ? review.blockers.map((b) => `- ${b}`) : ["- 无"]),
  ].join("\n"),
  { title: "交付双门报告", primary: true },
);

return {
  conclusion: canDeliver
    ? "交付双门（验证门 + 独立评审门）全部通过，可以执行发布/合并。"
    : "交付双门未全部通过，请根据交付报告修复阻断项。",
  verified: verifyPassed ? [`npm run ${verifyScript} 退出码 0`, "独立评审员已完成三项核查"] : [],
  notCovered: verifyPassed ? [] : [`npm run ${verifyScript} 失败`],
};
