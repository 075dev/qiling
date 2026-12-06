/* zcode-workflow
description: 器灵跨语言通用项目解析工作流——并行拆解任意语言项目的功能、模块与 API，经 docsmap.mjs 实盘证据门控与自动修复后产出教科书式文档树(.qiling/docs/)。
whenToUse: 接手任意语言已有项目、全面拆解功能/模块/API，或结构大改后用工作流并行重扫文档树时使用。
args:
  docsmapScript:
    type: string
    description: 器灵 docsmap.mjs 脚本路径（缺省指向插件自带脚本）
    default: __QL_PLUGIN_ROOT__/scripts/docs/docsmap.mjs
  force:
    type: boolean
    description: 是否强制覆盖已存在的起步章（manual 保护区自动保留）
    default: false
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

interface ModuleTarget {
  /** 模块唯一标识（短英文 slug） */
  id: string;
  /** 模块中文名称 */
  name: string;
  /** 模块所在目录路径（相对仓库根） */
  path: string;
  /** 一句话说明该模块的职责 */
  hint: string;
}

interface ProjectSurvey {
  /** 项目名称 */
  name: string;
  /** 项目 slug */
  slug: string;
  /** 项目形态（如 Python 服务 / Go CLI / Unreal 插件 / 多语言 Monorepo） */
  type: string;
  /** 一句话说明项目定位 */
  description: string;
  /** 构建系统 */
  build_system: string;
  /** 包管理器 */
  package_manager: string;
  /** 识别出的核心模块清单 */
  modules: ModuleTarget[];
}

interface ApiItem {
  /** 接口类型 */
  kind: "http" | "rpc" | "cli" | "sdk" | "event" | "command" | "hook" | "other";
  /** 接口或能力名称 */
  name: string;
  /** 所属功能 slug */
  feature: string;
  /** 所属模块 id */
  module: string;
  /** 一句话说明 */
  summary: string;
  /** 真实存在的相对路径:行号 */
  evidence: string;
}

interface FeatureItem {
  /** 功能 slug */
  feature: string;
  /** 功能中文标题 */
  title: string;
  /** 职责简述 */
  description: string;
  /** 归属模块 id 列表 */
  modules: string[];
  /** 核心文件路径列表 */
  files: string[];
  /** 真实存在的相对路径:行号 */
  evidence: string;
}

interface ModuleDetail {
  /** 模块 id */
  id: string;
  /** 模块中文名称 */
  name: string;
  /** 目录路径 */
  path: string;
  /** 职责边界 */
  responsibility: string;
  /** 依赖的其他模块 id 列表 */
  depends_on: string[];
  /** 真实存在的相对路径:行号 */
  evidence: string;
  /** 该模块承载的功能域 */
  features: FeatureItem[];
  /** 该模块暴露的 API / 接口清单 */
  apis: ApiItem[];
}

const docsmapScript = resolveScript(String(args.docsmapScript ?? ""), "./scripts/docsmap.mjs");
const forceFlag = Boolean(args.force);

artifact.board("module-progress", {
  title: "模块并行拆解进度",
  key: "id",
  status: "status",
  columns: ["拆解中", "已完成"],
  cardTitle: "name",
  detail: [
    { field: "path", label: "目录" },
    { field: "apiCount", label: "API数" },
  ],
});

phase("勘察项目生态与模块边界");
log("正在跨语言勘察项目目录结构、构建配置与核心模块边界...");
const surveyor = agent(
  "项目勘察员",
  "你是跨语言项目架构勘察员。支持任意语言生态（Python/Go/Rust/Java/C++/C#/Unreal/Node/Monorepo）。只读代码，不修改任何文件。请用中文回答。",
);
const survey = await surveyor.ask<ProjectSurvey>(
  "请勘察当前工作区项目，识别语言生态、构建系统、包管理器与定位，并划分出核心顶层模块（3-6 个）。不要修改任何文件。",
);
log(`勘察完成：${survey.name}（${survey.type}），共识别 ${survey.modules.length} 个核心模块`);

phase("并行拆解各模块的功能与 API");
const allModuleIds = survey.modules.map((m) => m.id).join(", ");
const moduleDetails = await Promise.all(
  survey.modules.map(async (mod) => {
    report(
      { id: mod.id, name: mod.name, path: mod.path, status: "拆解中", apiCount: 0 },
      "module-progress",
    );
    const analyst = agent(
      `模块分析员·${mod.name}(${mod.id})`,
      "你是严谨的代码分析员。只读源码，不修改任何文件。所有 evidence 必须是你亲眼读到的真实相对路径与有效行号，严禁猜测行号。若某目录不可读或结构无法归类，请直接升级说明。请用中文回答。",
    );
    const detail = await analyst.ask<ModuleDetail>(
      `请深入阅读目录 "${mod.path}" 下的核心源码，拆解模块 "${mod.id}"（${mod.name}：${mod.hint}）的：\n` +
        `1. 真实职责边界与依赖关系（depends_on 只能从 [${allModuleIds}] 中选择真实依赖，无依赖则为空数组）；\n` +
        `2. 承载的功能域（features）；\n` +
        `3. 对外暴露的关键 API / 命令 / 工具 / 导出符号（apis）。\n` +
        `硬性要求：每条 evidence 必须是你实际读取过的 "相对路径:行号"，且行号在文件实际行数内。不要修改任何文件。`,
    );
    report(
      {
        id: mod.id,
        name: mod.name,
        path: mod.path,
        status: "已完成",
        apiCount: detail.apis.length,
      },
      "module-progress",
    );
    return detail;
  }),
);

phase("汇总写入通用解析清单");
const assembler = agent(
  "清单汇总员",
  "你负责将各模块拆解结果整理为合法的 .qiling/scan/manifest.json。只写 .qiling/scan/manifest.json，不修改其他文件。",
);
const manifestDraft = {
  schema_version: "1.0",
  project: {
    name: survey.name,
    slug: survey.slug,
    type: survey.type,
    description: survey.description,
    build_system: survey.build_system,
    package_manager: survey.package_manager,
  },
  modules: moduleDetails.map((m) => ({
    id: m.id,
    name: m.name,
    path: m.path,
    responsibility: m.responsibility,
    depends_on: m.depends_on,
    evidence: m.evidence,
  })),
  features: moduleDetails.flatMap((m) => m.features),
  apis: moduleDetails.flatMap((m) => m.apis),
  not_detected: [],
};
await assembler.ask(
  `请将以下 JSON 规范地写入 .qiling/scan/manifest.json（确保 JSON 格式合法、去重、无语法错误）：\n${JSON.stringify(manifestDraft, null, 2)}`,
);

phase("实盘证据门控与文档树渲染");
const fixer = agent(
  "证据校验修复员",
  "你是严谨的源码核对员。根据 docsmap.mjs 的实盘校验报错读取真实源码修正 .qiling/scan/manifest.json 中的错误路径或行号，绝不编造行号，不修改源码文件。",
);

const runArgs = [docsmapScript, "--root", ".", "--manifest", ".qiling/scan/manifest.json"];
if (forceFlag) runArgs.push("--force");

let gatePassed = false;
let fixRounds = 0;
let lastOutput = "";
for (let round = 1; round <= 3; round++) {
  const check = await world.run("node", runArgs, { output: { tail: 32_768 } });
  if (check.exitCode === 0) {
    gatePassed = true;
    lastOutput = check.stdout.trim();
    log("docsmap.mjs 实盘证据校验与文档树渲染全部通过！");
    break;
  }
  fixRounds = round;
  lastOutput = (check.stderr + "\n" + check.stdout).trim();
  log(`第 ${round} 轮校验未通过，正在核对源码自动修复 manifest.json...`);
  await fixer.ask(
    `docsmap.mjs 校验失败，输出如下：\n${lastOutput}\n请核对真实源码修正 .qiling/scan/manifest.json。`,
  );
}

const totalFeatures = manifestDraft.features.length;
const totalApis = manifestDraft.apis.length;
const reportMd = [
  `# ${survey.name} · 通用项目解析报告`,
  "",
  `- **项目形态：** ${survey.type}`,
  `- **构建系统：** ${survey.build_system} / ${survey.package_manager}`,
  `- **拆解规模：** ${moduleDetails.length} 个模块 · ${totalFeatures} 个功能域 · ${totalApis} 条 API/接口`,
  `- **门控结果：** ${gatePassed ? `通过（自动修复 ${fixRounds} 轮）` : "未通过（请检查 .qiling/scan/manifest.json）"}`,
  "",
  "## 模块拆解一览",
  "",
  "| 模块 ID | 名称 | 目录 | API 数 | 证据锚点 |",
  "|--------|------|------|--------|---------|",
  ...moduleDetails.map(
    (m) => `| \`${m.id}\` | ${m.name} | \`${m.path}\` | ${m.apis.length} | \`${m.evidence}\` |`,
  ),
].join("\n");

await artifact.markdown("ql-scan-report", reportMd, {
  title: "项目解析与文档树报告",
  description: `拆解 ${moduleDetails.length} 个模块、${totalFeatures} 个功能域、${totalApis} 条 API，门控${gatePassed ? "通过" : "未通过"}。`,
  primary: true,
});

return {
  conclusion: gatePassed
    ? `跨语言解析完成：共拆解 ${moduleDetails.length} 个模块、${totalFeatures} 个功能域与 ${totalApis} 条 API，文档树已生成并通过全部实盘门控（自动修复 ${fixRounds} 轮）。`
    : `拆解已完成，但 3 轮自动修复后 docsmap 门控仍未通过。`,
  findings: [],
  verified: gatePassed ? [`node ${runArgs.join(" ")} 退出码 0`] : [],
  notCovered: gatePassed ? [] : ["docsmap 实盘门控未通过，需人工核查 manifest.json"],
};
