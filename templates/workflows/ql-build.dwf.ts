/* zcode-workflow
name: ql-build
description: 器灵波次并行构建工作流——按契约 openapi.yaml 分波次并行实现，每波强制执行绿基线测试门控，最后独立评审全量 diff。
whenToUse: 契约已冻结，需要按波次并行实现多个端点并强制经过测试门控与独立评审时使用。
args:
  testCmd:
    type: string
    description: 绿基线验证命令的 npm script 名称（例如 test 或 validate）
    default: validate
*/

interface BuildTask {
  /** 任务唯一标识 */
  id: string;
  /** 对应契约端点或模块名称 */
  title: string;
  /** 详细实现指令与验收标准 */
  instruction: string;
}

interface BuildPlan {
  /** 按依赖顺序划分的构建波次，每波内任务可并行 */
  waves: { wave: number; tasks: BuildTask[] }[];
}

interface ReviewVerdict {
  /** 是否批准 */
  approved: boolean;
  /** 发现的问题清单 */
  issues: string[];
  /** 一句话总结 */
  summary: string;
}

const testScript = typeof args.testCmd === "string" && args.testCmd.length > 0 ? args.testCmd : "validate";

artifact.board("build-board", {
  title: "波次构建任务看板",
  key: "id",
  status: "status",
  columns: ["构建中", "已完成"],
  cardTitle: "title",
  detail: [{ field: "wave", label: "波次" }],
});

phase("读取契约并规划构建波次");
const coordinator = agent(
  "构建协调器",
  "你是器灵构建协调器。只读 .qiling/planning/context/openapi.yaml 与项目源码，不修改任何文件。请用中文回答。",
);
const plan = await coordinator.ask<BuildPlan>(
  "请读取 .qiling/planning/context/openapi.yaml 与当前代码，识别待实现或待更新的端点，按依赖关系划分为若干构建波次（waves），每波包含可并行的具体任务。",
);
log(`波次规划完成：共 ${plan.waves.length} 个波次`);

const fixer = agent(
  "测试门控修复员",
  "你负责根据测试失败日志定位并修复构建引入的缺陷，保持最小改动。请用中文回答。",
);

let allGreen = true;
for (const wave of plan.waves) {
  phase("波次并行实现与绿基线门控");
  log(`开始执行第 ${wave.wave} 波（${wave.tasks.length} 个并行任务）...`);
  await Promise.all(
    wave.tasks.map(async (task) => {
      report({ id: task.id, title: task.title, wave: wave.wave, status: "构建中" }, "build-board");
      const worker = agent(
        `构建员·${task.id}`,
        "你是器灵构建 worker，严格按契约实现指定任务，不触碰无关文件。请用中文回答。",
      );
      await worker.ask(`请实现任务「${task.title}」：\n${task.instruction}`);
      report({ id: task.id, title: task.title, wave: wave.wave, status: "已完成" }, "build-board");
    }),
  );

  let wavePassed = false;
  for (let round = 1; round <= 3; round++) {
    const check = await world.run("npm", ["run", testScript]);
    if (check.exitCode === 0) {
      wavePassed = true;
      log(`第 ${wave.wave} 波绿基线门控通过（npm run ${testScript}）`);
      break;
    }
    log(`第 ${wave.wave} 波门控失败，启动第 ${round} 轮修复...`);
    await fixer.ask(`npm run ${testScript} 失败：\n${check.stderr}\n${check.stdout}\n请修复。`);
  }
  if (!wavePassed) {
    allGreen = false;
    break;
  }
}

phase("独立评审全量变更");
const diff = await git.diff();
const reviewer = agent(
  "独立评审员",
  "你是器灵独立评审员（全新上下文）。只读代码与 diff，绝不修改任何文件。请重点检查契约符合性、正确性与潜在回归。",
);
const review = await reviewer.ask<ReviewVerdict>(
  `请对照 .qiling/planning/context/openapi.yaml 评审当前全量变更：\n${diff.slice(0, 60000)}`,
);

await artifact.markdown(
  "ql-build-report",
  [
    "# 器灵波次构建报告",
    "",
    `- **绿基线门控：** ${allGreen ? `通过（npm run ${testScript}）` : "未通过"}`,
    `- **独立评审结论：** ${review.approved ? "approved" : "changes_requested"} — ${review.summary}`,
    "",
    "## 评审发现",
    ...(review.issues.length > 0 ? review.issues.map((i) => `- ${i}`) : ["- 无阻断性问题"]),
  ].join("\n"),
  { title: "波次构建与评审报告", primary: true },
);

return {
  conclusion: `构建完成：绿基线门控${allGreen ? "通过" : "失败"}，独立评审结论为 ${review.approved ? "approved" : "需修改"}。`,
  verified: allGreen ? [`npm run ${testScript} 退出码 0`] : [],
  notCovered: [],
};
