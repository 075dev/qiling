#!/usr/bin/env node
/**
 * Zcode 工作流插件 - 骨架验证脚本
 *
 * 验证:
 * - package.json 合法
 * - .zcode-plugin/capability.json 合法
 * - .zcode-plugin/plugin.json 合法
 * - commands/ 与 skills/ 对应
 * - workflows/ 存在
 * - agents/ 与 templates/ 存在(coordinator + worker)
 * - 子智能体引用一致性
 * - 并行配置存在
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

const errors = [];
const warnings = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
  } catch (e) {
    errors.push(`无法解析 JSON: ${path} - ${e.message}`);
    return null;
  }
}

function listFiles(dir, suffix) {
  const p = join(ROOT, dir);
  if (!existsSync(p)) return [];
  return readdirSync(p).filter(f => f.endsWith(suffix));
}

console.log('🔍 验证 Zcode 工作流插件骨架(讨论驱动 · 骨架先行 · 波次并行)...\n');

// 1. package.json
const pkg = readJson('package.json');
check(pkg !== null, 'package.json 必须存在且合法');
check(pkg?.name, 'package.json 必须有 name');
check(pkg?.version, 'package.json 必须有 version');

// 2. capability.json
const capability = readJson('.zcode-plugin/capability.json');
check(capability !== null, '.zcode-plugin/capability.json 必须存在');
check(capability?.id === 'zcode', 'capability id 必须是 zcode');

// 3. plugin.json
const plugin = readJson('.zcode-plugin/plugin.json');
check(plugin !== null, '.zcode-plugin/plugin.json 必须存在');

// 3a. marketplace.json(Zcode 插件市场识别)
const marketplace = readJson('marketplace.json');
check(marketplace !== null, 'marketplace.json 必须存在(Zcode 插件市场 manifest)');
if (marketplace) {
  check(typeof marketplace.name === 'string', 'marketplace.json 必须有 name 字段');
  check(Array.isArray(marketplace.plugins) && marketplace.plugins.length >= 1, 'marketplace.json 必须有至少 1 个 plugin');
  if (marketplace.plugins && marketplace.plugins.length >= 1) {
    const p = marketplace.plugins[0];
    check(p.name, 'marketplace.json plugins[0] 必须有 name');
    check(p.source === './' || (p.source && p.source.source), 'marketplace.json plugins[0] 必须有 source("./" 或 {source: "..."} 对象)');
  }
}

// 4. commands/ 与 skills/ 一致性
const expectedCommands = ['ql-design', 'ql-build', 'ql-deliver', 'ql-doc', 'ql-scan', 'ql-fix', 'ql-add', 'ql-replace', 'ql-next', 'ql-update', 'ql-init', 'ql-ddd'];
const commandFiles = listFiles('commands', '.md');
console.log(`  → 发现 ${commandFiles.length} 个 commands`);

const skillDirs = existsSync(join(ROOT, 'skills'))
  ? readdirSync(join(ROOT, 'skills'))
  : [];
console.log(`  → 发现 ${skillDirs.length} 个 skills`);

for (const cmd of expectedCommands) {
  if (!commandFiles.includes(`${cmd}.md`)) {
    errors.push(`缺少核心命令: commands/${cmd}.md`);
  }
  if (!skillDirs.includes(cmd)) {
    errors.push(`缺少对应 skill: skills/${cmd}/SKILL.md`);
  }
}

// 5. workflows/ 必须存在核心文件(方案/骨架/填充/评审/交付/章节/扫描/修复/加功能/下一步入口/升级迁移)
const requiredWorkflows = [
  'design.md',
  'build-skeleton.md',
  'build-fill.md',
  'review.md',
  'deliver.md',
  'doc.md',
  'scan.md',
  'fix.md',
  'add.md',
  'next.md',
  'update.md',
  'init.md',
  'ddd.md'
];

const workflowFiles = listFiles('workflows', '.md');
console.log(`  → 发现 ${workflowFiles.length} 个 workflows`);

for (const wf of requiredWorkflows) {
  if (!workflowFiles.includes(wf)) {
    errors.push(`缺少必需工作流: workflows/${wf}`);
  }
}

// 6. agents/ 必须存在 4 个核心子智能体(方案引导 + 协调 + worker + 独立评审)
const requiredAgents = [
  'ql-design-coach.md',
  'ql-builder-coordinator.md',
  'ql-builder-worker.md',
  'ql-reviewer.md'
];

const agentFiles = listFiles('agents', '.md');
console.log(`  → 发现 ${agentFiles.length} 个 agents`);

for (const ag of requiredAgents) {
  if (!agentFiles.includes(ag)) {
    errors.push(`缺少必需子智能体: agents/${ag}`);
  }
}

// 7. templates/ 必须存在核心模板
const requiredTemplates = [
  'openapi-spec.yaml',
  'event-flow.md',
  'state.md',
  'skeleton-plan.md',
  'build-report.md',
  'wave-report.md',
  'verification.md',
  'review.md',
  'bugfix-report.md',
  'constitution.md',
  'config.json',
  'config-schema.json',
  'chapter.md',
  'chapter-index.md'
];

const templateFiles = listFiles('templates', '');
console.log(`  → 发现 ${templateFiles.length} 个 templates`);

for (const t of requiredTemplates) {
  if (!templateFiles.includes(t)) {
    errors.push(`缺少必需模板: templates/${t}`);
  }
}

// 8. 检查子智能体引用一致性(同时覆盖连字符与下划线变体)
for (const wf of workflowFiles) {
  let content;
  try { content = readFileSync(join(ROOT, 'workflows', wf), 'utf8'); }
  catch { errors.push(`工作流文件不可读: workflows/${wf}`); continue; } // 0.25.1:不可读走错误清单而非未捕获异常栈
  // 匹配 ql-<kebab> 与 ql_<snake> 两种命名
  const referenced = content.match(/subagent_type="(ql[-_][a-z_-]+)"/g) || [];
  for (const ref of referenced) {
    const raw = ref.match(/subagent_type="(ql[-_][a-z_-]+)"/)[1];
    // 先按原名找,失败再尝试将下划线转连字符
    let agentName = raw + '.md';
    let exists = agentFiles.includes(agentName);
    if (!exists && raw.includes('_')) {
      const kebab = raw.replace(/_/g, '-') + '.md';
      if (agentFiles.includes(kebab)) {
        warnings.push(`workflows/${wf} 使用下划线命名 ${raw},但仓库中只有连字符文件 ${kebab};派发可能失败`);
        exists = true;
      }
    }
    if (!exists) {
      errors.push(`workflows/${wf} 引用了不存在的子智能体: ${agentName}`);
    }
  }
}

// 9. config.json 必须包含 parallelization 配置
const config = readJson('templates/config.json');
if (config) {
  check(config.parallelization !== undefined, 'templates/config.json 必须定义 parallelization 配置');
  if (config.parallelization) {
    check(config.parallelization.enabled === true, '默认应启用并行');
    check(typeof config.parallelization.max_concurrent === 'number', 'max_concurrent 必须是数字');
    check(['worktree', 'branch', 'none'].includes(config.parallelization.isolation),
      'isolation 必须是 worktree | branch | none');
    check(typeof config.parallelization.wave_timeout_minutes === 'number',
      'parallelization.wave_timeout_minutes 必须是数字');
    check(typeof config.parallelization.worker_timeout_minutes === 'number',
      'parallelization.worker_timeout_minutes 必须是数字');
    check(typeof config.parallelization.worker_retry_count === 'number',
      'parallelization.worker_retry_count 必须是数字');
    check(['merge', 'rebase', 'squash'].includes(config.parallelization.merge_strategy),
      'merge_strategy 必须是 merge | rebase | squash');
  }
}

// 9a. config.json 的 $schema 引用必须存在
if (config?.$schema) {
  const schemaPath = config.$schema.replace(/^\.\//, 'templates/');
  if (!existsSync(join(ROOT, schemaPath))) {
    errors.push(`templates/config.json 引用了不存在的 $schema: ${config.$schema}`);
  }
}

// 9b. capability.json 的 converter 字段必须有对应实现
if (capability?.runtime?.artifactLayout) {
  const layouts = [
    ...(capability.runtime.artifactLayout.global || []),
    ...(capability.runtime.artifactLayout.local || [])
  ];
  // 9b-1: global 与 local 布局不应完全重复(防止安装时重复拷贝)
  const globalLayout = capability.runtime.artifactLayout.global || [];
  const localLayout = capability.runtime.artifactLayout.local || [];
  if (JSON.stringify(globalLayout) === JSON.stringify(localLayout)) {
    errors.push('capability.json 的 artifactLayout.global 与 .local 完全重复,应差异化(global 装到运行时目录,local 装到项目本地目录)');
  }

  for (const item of layouts) {
    if (item.converter) {
      // DDD 蓝图步骤 3:convert* 已归位 scripts/infra/,兼容旧路径回退
      const converterCandidates = [`scripts/infra/${item.converter}.mjs`, `scripts/infra/${item.converter}.js`, `scripts/${item.converter}.mjs`];
      if (!converterCandidates.some((p) => existsSync(join(ROOT, p)))) {
        errors.push(`capability.json 引用了不存在的 converter: ${item.converter} (期望 scripts/infra/${item.converter}.mjs)`);
      }
    }
  }

  // 9b-2: configHome 与 localConfigDir 语义不应相同
  const configHome = capability.runtime.configHome?.name;
  const localConfigDir = capability.runtime.localConfigDir;
  if (configHome && localConfigDir && configHome === localConfigDir) {
    errors.push(`capability.json 的 configHome (${configHome}) 与 localConfigDir (${localConfigDir}) 同名;两者应区分全局与项目本地`);
  }
}

// 9c. commands 的 requires 反向依赖:方案不应依赖构建
for (const cmd of commandFiles) {
  let content;
  try { content = readFileSync(join(ROOT, 'commands', cmd), 'utf8'); }
  catch { errors.push(`命令文件不可读: commands/${cmd}`); continue; } // 0.25.1:不可读走错误清单而非未捕获异常栈
  const requiresMatch = content.match(/requires:\s*\[([^\]]+)\]/);
  if (requiresMatch) {
    const requires = requiresMatch[1].split(',').map(s => s.trim());
    // design 不应依赖 build
    if (cmd === 'ql-design.md' && requires.includes('ql-build')) {
      errors.push(`commands/${cmd} 反向依赖:方案(design)不应依赖构建(ql-build)`);
    }
    // build 不应依赖 deliver(避免循环)
    if (cmd === 'ql-build.md' && requires.includes('ql-deliver')) {
      warnings.push(`commands/${cmd} 依赖 ql-deliver,会形成 design→build→deliver 链;确认是否符合预期`);
    }
  }
}

// 10. 文档
check(existsSync(join(ROOT, 'README.md')), 'README.md 必须存在');
check(existsSync(join(ROOT, 'docs/ARCHITECTURE.md')), 'docs/ARCHITECTURE.md 必须存在');
check(existsSync(join(ROOT, 'docs/WALKING-SKELETON.md')), 'docs/WALKING-SKELETON.md 必须存在');
check(existsSync(join(ROOT, 'docs/PARALLELIZATION.md')), 'docs/PARALLELIZATION.md 必须存在');
check(existsSync(join(ROOT, 'docs/CHAPTER-ARCHITECTURE.md')), 'docs/CHAPTER-ARCHITECTURE.md 必须存在');
check(existsSync(join(ROOT, 'docs/RELEASE-CHECKLIST.md')), 'docs/RELEASE-CHECKLIST.md 必须存在(发版检查单)');
check(existsSync(join(ROOT, 'marketplace.json')), 'marketplace.json 必须存在(Zcode 插件市场 manifest)');

// 11. 验证脚本与内置 Dynamic Workflow 模板
check(existsSync(join(ROOT, 'scripts/docs/chapter-render.mjs')), 'scripts/docs/chapter-render.mjs 必须存在(端到端章节渲染)');
check(existsSync(join(ROOT, 'scripts/docs/docsmap.mjs')), 'scripts/docs/docsmap.mjs 必须存在(文档树渲染)');
check(existsSync(join(ROOT, 'scripts/docs/docsmap-manifest.mjs')), 'scripts/docs/docsmap-manifest.mjs 必须存在(通用清单校验与渲染)');
check(existsSync(join(ROOT, 'scripts/maintenance/migrate.mjs')), 'scripts/maintenance/migrate.mjs 必须存在(升级迁移引擎)');
check(existsSync(join(ROOT, 'scripts/verify/flow-verify.mjs')), 'scripts/verify/flow-verify.mjs 必须存在(验证器观测者目录)');
check(existsSync(join(ROOT, 'scripts/infra/jsonschema-check.mjs')), 'scripts/infra/jsonschema-check.mjs 必须存在');
check(existsSync(join(ROOT, 'scripts/engine/build-prep.mjs')), 'scripts/engine/build-prep.mjs 必须存在(构建前确定性预编译)');
check(existsSync(join(ROOT, 'scripts/engine/review-pack.mjs')), 'scripts/engine/review-pack.mjs 必须存在(评审前确定性预打包与静态预检)');
check(existsSync(join(ROOT, 'scripts/engine/blast-radius.mjs')), 'scripts/engine/blast-radius.mjs 必须存在(爆炸半径影响面分析,D16)');
check(existsSync(join(ROOT, 'scripts/engine/change-delta.mjs')), 'scripts/engine/change-delta.mjs 必须存在(增量规格草案与归并引擎,D17)');
check(existsSync(join(ROOT, 'scripts/maintenance/install-workflows.mjs')), 'scripts/maintenance/install-workflows.mjs 必须存在(ZCode 工作流投放器,D21)');
check(existsSync(join(ROOT, 'scripts/engine/ddd-review.mjs')), 'scripts/engine/ddd-review.mjs 必须存在(DDD 四维度结构审阅,D20)');

// 10b. 工作流投放机制口径(D21):ZCode 只扫描两处目录,插件包不被扫描
{
  const installerSrc = existsSync(join(ROOT, 'scripts/maintenance/install-workflows.mjs'))
    ? readFileSync(join(ROOT, 'scripts/maintenance/install-workflows.mjs'), 'utf8')
    : '';
  check(installerSrc.includes("const STABLE_DIR_NAME = 'qiling'"),
    'install-workflows.mjs 必须实现 ~/.zcode/qiling 稳定入口(避免烘焙含版本号的插件路径)');
  check(/scope = 'global'/.test(installerSrc),
    'install-workflows.mjs 默认作用域必须是 global(ZCode 全局工作流目录,本机所有项目可见)');
  check(installerSrc.includes('--refresh') || installerSrc.includes("'refresh'"),
    'install-workflows.mjs 必须支持 --refresh(插件升级后只重写 root.json)');
  check(installerSrc.includes('plugin_root'),
    'install-workflows.mjs 必须在 root.json 记录 plugin_root(转发器据此定位真实脚本)');
  // plugin.json 的 workflows 字段 ZCode 不识别,必须改名为器灵自定义字段,避免误判已接入
  check(!('workflows' in (plugin || {})),
    'plugin.json 不得声明 ZCode 不识别的 "workflows" 字段(官方只认 commands/skills/hooks/mcpServers)');
  check(typeof plugin?.qilingLoopDocs === 'string',
    'plugin.json 必须以 qilingLoopDocs 声明器灵循环文档目录(自定义字段,不参与宿主发现)');
  check(capability?.runtime?.workflowInstall?.defaultScope === 'global',
    'capability.json runtime.workflowInstall.defaultScope 必须为 global(D21)');
  check(typeof capability?.runtime?.workflowInstall?.stableEntry?.rootFile === 'string',
    'capability.json runtime.workflowInstall.stableEntry.rootFile 必须声明(稳定入口说明)');
}
for (const wf of ['ql-scan.dwf.ts', 'ql-build.dwf.ts', 'ql-deliver.dwf.ts', 'ql-add.dwf.ts', 'ql-replace.dwf.ts', 'ql-fix.dwf.ts', 'ql-ddd.dwf.ts']) {
  const wfPath = join(ROOT, 'templates/workflows', wf);
  check(existsSync(wfPath), `templates/workflows/${wf} 必须存在(ZCode Dynamic Workflow 模板)`);
  if (!existsSync(wfPath)) continue;
  const src = readFileSync(wfPath, 'utf8');
  // 11a. ZCode Dynamic Workflow Facade (§16.2 / §16.3) 静态编译规则校验
  // 元数据只允许 description / whenToUse / args;工作流名由**文件名**决定,
  // 写入 name: 会被宿主判为 invalid_metadata: Unrecognized key "name"(实测)。
  check(src.startsWith('/* zcode-workflow') && /\ndescription:\s*\S+/.test(src) && /\nwhenToUse:\s*\S+/.test(src),
    `templates/workflows/${wf} 缺少合法 /* zcode-workflow 元数据头(description/whenToUse)`);
  const metaBlock = (src.match(/^\/\* zcode-workflow\n([\s\S]*?)\n\*\//) || [])[1] || '';
  check(!/^name\s*:/m.test(metaBlock),
    `templates/workflows/${wf} 的元数据块不得包含 name: 键(工作流名由文件名决定,宿主会判为 Unrecognized key)`);
  // 剥离块注释与单行注释后再检查代码调用,避免注释示例误触发或 \s* 回溯误判
  const codeOnly = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  check(!/\bworld\.read\s*\(/.test(codeOnly),
    `templates/workflows/${wf} 调用了不存在的 world.read()(官方 Facade 应使用 files.read)`);
  check(!/^\s*(import|export|declare)\s+/m.test(codeOnly),
    `templates/workflows/${wf} 不得包含顶层 import/export/declare 语句`);
  check(!/\b(process|require|__dirname|__filename)\b/.test(codeOnly) && !/\bfetch\s*\(/.test(codeOnly),
    `templates/workflows/${wf} 不得引用 Node/Web 禁用全局 API(process/require/fetch)`);

  const firstArgIsLiteral = (re) => {
    let count = 0;
    for (const m of codeOnly.matchAll(re)) {
      count++;
      const ch = m[1];
      if (ch !== '"' && ch !== "'") return { ok: false, count };
    }
    return { ok: true, count };
  };

  const phaseCheck = firstArgIsLiteral(/\bphase\s*\(\s*(\S)/g);
  check(phaseCheck.count >= 1, `templates/workflows/${wf} 必须包含至少一个 phase("...") 标记`);
  check(phaseCheck.ok, `templates/workflows/${wf} 的 phase() 名称必须是编译期字符串字面量(禁止模板字符串或变量)`);

  const runCheck = firstArgIsLiteral(/\bworld\.run\s*\(\s*(\S)/g);
  check(runCheck.ok, `templates/workflows/${wf} 的 world.run() 第一参数必须是编译期字符串字面量`);

  const artCheck = firstArgIsLiteral(/\bartifact\.(?:file|markdown|chart|table|metrics|board)\s*\(\s*(\S)/g);
  check(artCheck.ok, `templates/workflows/${wf} 的 artifact.* id 必须是编译期字符串字面量`);

  check(/\breturn\s+/.test(codeOnly),
    `templates/workflows/${wf} 必须包含最终 return 结果`);
  // 11b. 插件根占位符:投放器据此把 __QL_PLUGIN_ROOT__ 替换为稳定入口/插件根(D21)
  check(src.includes('const QL_PLUGIN_ROOT = "__QL_PLUGIN_ROOT__";'),
    `templates/workflows/${wf} 缺少 const QL_PLUGIN_ROOT = "__QL_PLUGIN_ROOT__"; 占位符(投放器无法替换插件根)`);
  check(!/["'`](?:\.\/)?scripts\/(?:docsmap|build-prep|review-pack|blast-radius|change-delta|ddd-review)\.mjs["'`]/.test(
    codeOnly.split(/\r?\n/).filter(l => !/resolveScript\s*\(/.test(l)).join('\n')),
    `templates/workflows/${wf} 不得硬编码项目相对 scripts/ 路径(应使用 __QL_PLUGIN_ROOT__ 占位符)`);
  // 检查同一文件内字面量 agent("...") 是否重复(动态模板插值除外)
  const literalAgentNames = [...codeOnly.matchAll(/\bagent\s*\(\s*(["'])([^"'`]+)\1/g)].map(m => m[2]);
  const seenAgentNames = new Set();
  for (const name of literalAgentNames) {
    if (seenAgentNames.has(name)) {
      errors.push(`templates/workflows/${wf} 存在重复的字面量 subagent 名称: "${name}"`);
    }
    seenAgentNames.add(name);
  }
}

// 12. 自描述一致性:五处版本号必须一致(0.12→0.14 收尾时 capability.json 曾漏 bump)
{
  const zMarketplace = readJson('.zcode-plugin/marketplace.json');
  const versions = [
    ['package.json', pkg?.version],
    ['marketplace.json', marketplace?.plugins?.[0]?.version],
    ['.zcode-plugin/plugin.json', plugin?.version],
    ['.zcode-plugin/marketplace.json', zMarketplace?.plugins?.[0]?.version],
    ['.zcode-plugin/capability.json', capability?.version]
  ];
  if (versions.every(([, v]) => typeof v === 'string')) {
    const ref = versions[0][1];
    for (const [name, v] of versions) {
      if (v !== ref) errors.push(`版本号不一致: ${name}=${v},应以 package.json 的 ${ref} 为准`);
    }
  } else {
    warnings.push('部分清单缺 version 字段,跳过版本号一致性比对');
  }

  // 13. CHANGELOG 最新条目版本 = package.json 版本
  try {
    const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
    const latest = changelog.match(/^## \[(\d+\.\d+\.\d+)\]/m);
    check(latest !== null, 'CHANGELOG.md 未找到版本条目(## [x.y.z])');
    if (latest) {
      check(latest[1] === pkg?.version,
        `CHANGELOG 最新条目版本(${latest[1]})应等于 package.json 版本(${pkg?.version})`);
    }
  } catch {
    errors.push('CHANGELOG.md 无法读取');
  }

  // 14. README / ARCHITECTURE 目录树清单与实际目录比对(templates / workflows / agents)
  const extractTreeFiles = (mdText, dirName) => {
    const lines = mdText.split(/\r?\n/);
    const startRe = new RegExp(`^[├└]── ${dirName}/`);
    let start = -1;
    for (let i = 0; i < lines.length; i++) {
      if (startRe.test(lines[i])) { start = i; break; }
    }
    if (start < 0) return null;
    const files = new Set();
    for (let i = start + 1; i < lines.length; i++) {
      const line = lines[i];
      if (/^(├──|└──) /.test(line)) break;   // 下一个顶级节点 = 本段结束
      if (!/^[│ ]/.test(line)) break;
      const clean = line.replace(/#.*$/, '');
      for (const m of clean.matchAll(/([\w.-]+)\/(?=\s|$)/g)) files.add(m[1]);
      for (const token of clean.split(/[\/\s|]+/)) {
        if (/^[\w.-]+\.(md|yaml|json|mjs|js)$/.test(token)) files.add(token);
      }
    }
    return files;
  };
  const compareTree = (docName, mdText, dirName, actualFiles) => {
    const declared = extractTreeFiles(mdText, dirName);
    if (declared === null) {
      warnings.push(`${docName} 目录树未找到 ${dirName}/ 段,跳过清单比对`);
      return;
    }
    for (const f of actualFiles) {
      if (!declared.has(f)) errors.push(`${docName} 目录树 ${dirName}/ 漏列: ${f}`);
    }
    for (const f of declared) {
      if (!actualFiles.includes(f)) errors.push(`${docName} 目录树 ${dirName}/ 多列(实际不存在): ${f}`);
    }
  };
  try {
    const readmeMd = readFileSync(join(ROOT, 'README.md'), 'utf8');
    compareTree('README.md', readmeMd, 'templates', templateFiles);
    compareTree('README.md', readmeMd, 'workflows', workflowFiles);
    compareTree('README.md', readmeMd, 'agents', agentFiles);
  } catch {
    errors.push('README.md 无法读取,目录树比对失败');
  }
  try {
    const archMd = readFileSync(join(ROOT, 'docs/ARCHITECTURE.md'), 'utf8');
    compareTree('docs/ARCHITECTURE.md', archMd, 'templates', templateFiles);
    compareTree('docs/ARCHITECTURE.md', archMd, 'workflows', workflowFiles);
    compareTree('docs/ARCHITECTURE.md', archMd, 'agents', agentFiles);
  } catch {
    errors.push('docs/ARCHITECTURE.md 无法读取,目录树比对失败');
  }
}

// 11. UI 面板组件(mcp/ + ui/,0.22.0 契约/流程图交互面板)
console.log('  → 检查 UI 面板组件(mcp/ + ui/)…');
const uiServerPath = join(ROOT, 'mcp/server.mjs');
if (!existsSync(uiServerPath)) {
  errors.push('缺少 MCP 服务: mcp/server.mjs(UI 面板数据源)');
} else {
  const serverSrc = readFileSync(uiServerPath, 'utf8');
  check(serverSrc.includes("require('./vendor/js-yaml.min.cjs')"), 'mcp/server.mjs 必须引用 vendored js-yaml');
}
check(existsSync(join(ROOT, 'mcp/vendor/js-yaml.min.cjs')), '缺少 vendored 依赖: mcp/vendor/js-yaml.min.cjs');
check(existsSync(join(ROOT, 'mcp/vendor/LICENSES.md')), '缺少 vendored 许可说明: mcp/vendor/LICENSES.md');
check(existsSync(join(ROOT, 'ui/src/mermaid.min.js')), '缺少 vendored 依赖: ui/src/mermaid.min.js');
check(existsSync(join(ROOT, 'ui/panel.template.html')), '缺少面板模板: ui/panel.template.html');
check(existsSync(join(ROOT, 'ui/src/panel.js')), '缺少面板源码: ui/src/panel.js');
check(existsSync(join(ROOT, 'ui/src/panel.css')), '缺少面板样式: ui/src/panel.css');

const builtPanel = join(ROOT, 'ui/panel.html');
if (!existsSync(builtPanel)) {
  errors.push('缺少面板构建产物: ui/panel.html(运行 npm run build:ui)');
} else {
  const panelHtml = readFileSync(builtPanel, 'utf8');
  check(!panelHtml.includes('__PANEL_JS__') && !panelHtml.includes('__MERMAID_JS__') && !panelHtml.includes('__PANEL_CSS__'),
    'ui/panel.html 含未替换占位符,请重跑 npm run build:ui');
  check(panelHtml.includes('mermaid'), 'ui/panel.html 未内联 mermaid');
}

if (plugin) {
  const mcpServers = plugin.mcpServers || {};
  check(Boolean(mcpServers['qiling-ui']), 'plugin.json 必须声明 mcpServers["qiling-ui"]');
  const uiServerCfg = mcpServers['qiling-ui'];
  if (uiServerCfg) {
    const args = JSON.stringify(uiServerCfg.args || []);
    check(args.includes('${ZCODE_PLUGIN_ROOT}/mcp/server.mjs'), 'mcpServers[qiling-ui].args 必须指向 ${ZCODE_PLUGIN_ROOT}/mcp/server.mjs');
    check(!args.includes('${CLAUDE_PLUGIN_ROOT}'), 'mcpServers 不得使用 ${CLAUDE_PLUGIN_ROOT}(应使用 ${ZCODE_PLUGIN_ROOT})');
    check(Object.keys(uiServerCfg.env || {}).some((k) => String(uiServerCfg.env[k]).includes('${ZCODE_PROJECT_DIR}')),
      'mcpServers[qiling-ui].env 必须把 ZCODE_WORKSPACE_ROOT 指向 ${ZCODE_PROJECT_DIR}');
  }
  const surfaces = plugin.ui?.surfaces || [];
  const design = surfaces.find((s) => s.id === 'design');
  check(Boolean(design), 'plugin.json 必须声明 ui.surfaces[id=design]');
  if (design) {
    check(design.server === 'qiling-ui', 'ui.surfaces[design].server 必须指向 qiling-ui');
    check(design.resourceUri === 'ui://qiling/panel.html', 'ui.surfaces[design].resourceUri 必须是 ui://qiling/panel.html');
    check(Boolean(design.title && design.title['zh-CN']), 'ui.surfaces[design].title 必须含 zh-CN');
    check(design.availability === 'session', 'ui.surfaces[design].availability 必须是 session(侧栏可手动打开)');
  }
  check(existsSync(join(ROOT, 'ui', 'panel.html')) === Boolean(design), 'ui.surfaces 与 ui/panel.html 产物必须同时存在');
  // 0.24.0 文档面板(docs surface)
  const docsSurface = surfaces.find((s) => s.id === 'docs');
  check(Boolean(docsSurface), 'plugin.json 必须声明 ui.surfaces[id=docs](0.24.0 文档面板)');
  if (docsSurface) {
    check(docsSurface.server === 'qiling-ui', 'ui.surfaces[docs].server 必须指向 qiling-ui');
    check(docsSurface.resourceUri === 'ui://qiling/docs.html', 'ui.surfaces[docs].resourceUri 必须是 ui://qiling/docs.html');
    check(Boolean(docsSurface.title && docsSurface.title['zh-CN']), 'ui.surfaces[docs].title 必须含 zh-CN');
    check(docsSurface.availability === 'session', 'ui.surfaces[docs].availability 必须是 session');
  }
  check(existsSync(join(ROOT, 'ui', 'docs.html')) === Boolean(docsSurface), 'ui.surfaces[docs] 与 ui/docs.html 产物必须同时存在');
  check(serverSrcMustHaveDocs(), 'mcp/server.mjs 必须注册 ql_docs_panel 与 ql_docs_data 工具及 ql://docs/data.json 资源');
}

function serverSrcMustHaveDocs() {
  if (!existsSync(uiServerPath)) return false;
  const src = readFileSync(uiServerPath, 'utf8');
  return src.includes("name: 'ql_docs_panel'") && src.includes("name: 'ql_docs_data'") && src.includes('ql://docs/data.json');
}

// 总结
console.log('\n📊 验证结果:');
console.log(`  错误: ${errors.length}`);
console.log(`  警告: ${warnings.length}`);

if (errors.length > 0) {
  console.log('\n❌ 错误:');
  errors.forEach(e => console.log(`  - ${e}`));
}

if (warnings.length > 0) {
  console.log('\n⚠️ 警告:');
  warnings.forEach(w => console.log(`  - ${w}`));
}

if (errors.length === 0) {
  console.log('\n✅ 骨架验证通过!');
  console.log('\n📋 设计概览:');
  console.log(`  • 核心循环:3 步(方案 → 构建 → 交付)+ 旁路(修 Bug / 加功能 / 替换功能)`);
  console.log(`  • 命令:${commandFiles.length} 个(ql-design、ql-build、ql-deliver、ql-doc、ql-scan、ql-fix、ql-add、ql-replace、ql-ddd、ql-next、ql-update、ql-init)`);
  console.log(`  • 工作流:${workflowFiles.length} 个`);
  console.log(`  • 子智能体:${agentFiles.length} 个(design-coach + coordinator + worker + reviewer)`);
  console.log(`  • 工件模板:${templateFiles.length} 个(OpenAPI + Mermaid 流程图 + 波次报告 + 评审/修 Bug 报告)`);
  console.log(`  • 方法:Walking Skeleton(骨架先行)`);
  console.log(`  • 并行:全自动波次并行 + Git Worktree 隔离`);
  if (config?.parallelization) {
    console.log(`  • 并行度:max_concurrent=${config.parallelization.max_concurrent}, isolation=${config.parallelization.isolation}`);
  }
  process.exit(0);
} else {
  console.log('\n❌ 骨架验证失败。');
  process.exit(1);
}