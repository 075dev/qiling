#!/usr/bin/env node
/**
 * 器灵爆炸半径影响面分析脚本(add-006,决策 D16,借鉴 OMC blast-radius)。
 *
 * 目标:在 /ql-replace(功能替换)与 /ql-fix(公共接口/跨文件修复)改代码之前,
 * 确定性扫描全仓两跳依赖,将受影响文件分为:
 *   - certain   直接导入、调用、引用目标符号/端点/路径的文件
 *   - likely    通过 re-export / 导出模块第 2 跳传递受影响、或同模块消费该类型的文件
 *   - unlikely  仅同目录相邻或仅在注释/历史文档(CHANGELOG)中被提及的文件
 * 并基于 package.json scripts 与命中的测试文件输出必须执行证明的验证清单
 * (未执行的项一律诚实标为 unverified,杜绝"应该没问题")。
 *
 * 严格零 npm 运行时依赖(仅使用 node: 内置模块),符合宪法技术栈红线。
 *
 * 用法:
 *   node scripts/blast-radius.mjs --targets <符号/路径/端点,逗号分隔> [--root <dir>] [--out <file>] [--json]
 *   node scripts/blast-radius.mjs --self-test
 */

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname, basename, extname, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const IGNORE_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'build', 'coverage', '.tmp', '.next', '.nuxt',
  '__pycache__', '.venv', 'venv', 'target', 'vendor',
]);

const IGNORE_FILES = new Set([
  'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'Cargo.lock', 'poetry.lock', 'Gemfile.lock',
]);

const TEXT_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts',
  '.py', '.go', '.rs', '.java', '.kt', '.cs', '.cpp', '.cc', '.c', '.h', '.hpp',
  '.rb', '.php', '.swift', '.vue', '.svelte', '.sh', '.ps1',
  '.md', '.yaml', '.yml', '.json', '.toml',
]);

const CODE_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts',
  '.py', '.go', '.rs', '.java', '.kt', '.cs', '.cpp', '.cc', '.c', '.h', '.hpp',
  '.rb', '.php', '.swift', '.vue', '.svelte', '.sh',
]);

const DOC_ONLY_RE = /(^|\/)(CHANGELOG\.md|LICENSE|README\.md|docs\/|.*\.bak$)/i;
const TEST_FILE_RE = /(^|\/)(tests?|__tests__|spec)\/|(\.(test|spec)\.|[-_]test\.)/i;
const VALIDATION_KEYS = ['test', 'typecheck', 'tsc', 'lint', 'build', 'validate'];

function toAbsDir(p) {
  return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p);
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 递归枚举文本源码文件(跳过构建目录、锁文件与超 512KB 大文件) */
function collectProjectFiles(root) {
  const out = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (IGNORE_DIRS.has(ent.name)) continue;
      const abs = join(dir, ent.name);
      const rel = relative(root, abs).replace(/\\/g, '/');
      if (rel.startsWith('.qiling/planning/build/') || rel.startsWith('.qiling/scan/')) continue;
      if (rel === 'ui/panel.html' || rel === 'ui/docs.html') continue;

      if (ent.isDirectory()) {
        walk(abs);
      } else if (ent.isFile()) {
        if (IGNORE_FILES.has(ent.name)) continue;
        const ext = extname(ent.name).toLowerCase();
        if (!TEXT_EXTS.has(ext)) continue;
        try {
          if (statSync(abs).size > 512 * 1024) continue;
        } catch {
          continue;
        }
        out.push({ abs, rel, ext });
      }
    }
  };
  walk(root);
  return out;
}

/** 为目标字符串构造精确匹配正则(符号使用词边界;路径/命令使用字面匹配) */
function buildTargetMatcher(rawTarget) {
  const target = rawTarget.trim();
  const isIdentifier = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(target);
  const re = isIdentifier
    ? new RegExp(`\\b${escapeRegExp(target)}\\b`)
    : new RegExp(escapeRegExp(target));
  return { raw: target, isIdentifier, re };
}

/** 判断某行代码是否是 re-export / 导出包装(触发第 2 跳扫描) */
function isReExportOrPublicWrapper(line, target) {
  return /\bexport\b/.test(line)
    || /\bmodule\.exports\b/.test(line)
    || /\b__all__\b/.test(line)
    || (line.includes(target) && /\b(export|public|pub\s+fn|func\s+[A-Z])\b/.test(line));
}

/** 提取某文件对外暴露的模块标识(用于第 2 跳追踪谁 import 了第 1 跳文件) */
function moduleImportNeedles(relPath) {
  const noExt = relPath.replace(/\.[^.]+$/, '');
  const base = basename(noExt);
  const needles = new Set();
  if (base && base !== 'index' && base.length >= 3) needles.add(base);
  const tail2 = noExt.split('/').slice(-2).join('/');
  if (tail2 && tail2.length >= 4) needles.add(tail2);
  return [...needles];
}

/** 执行两跳爆炸半径分析 */
export function analyzeBlastRadius({ root, targets }) {
  const absRoot = toAbsDir(root || process.cwd());
  const cleanedTargets = (targets || []).map((t) => String(t).trim()).filter(Boolean);
  if (cleanedTargets.length === 0) {
    throw new Error('必须通过 --targets 至少提供一个目标(符号名、文件路径、API 端点或命令名)');
  }

  const matchers = cleanedTargets.map(buildTargetMatcher);
  const files = collectProjectFiles(absRoot);
  const fileContents = new Map();

  for (const f of files) {
    try {
      fileContents.set(f.rel, readFileSync(f.abs, 'utf8'));
    } catch {
      /* 忽略不可读文件 */
    }
  }

  // 目标自身若为项目内相对路径,记住其目录(用于识别同目录 unlikely 邻居)
  const targetSelfFiles = new Set();
  const targetDirs = new Set();
  for (const t of cleanedTargets) {
    const norm = t.replace(/\\/g, '/').replace(/^\.\//, '');
    if (fileContents.has(norm)) {
      targetSelfFiles.add(norm);
      targetDirs.add(dirname(norm));
    }
  }

  const certain = new Map();   // rel -> { file, hits: [{ line, target, snippet }], isTest, kind }
  const likely = new Map();
  const unlikely = new Map();
  const hop1Forwarders = new Map(); // rel -> needles[]

  // === 第 1 跳:直接命中 ===
  for (const f of files) {
    const raw = fileContents.get(f.rel);
    if (raw === undefined) continue;
    const lines = raw.split(/\r?\n/);
    const hits = [];
    let hasForwarding = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const m of matchers) {
        if (m.re.test(line)) {
          hits.push({ line: i + 1, target: m.raw, snippet: line.trim().slice(0, 110) });
          if (CODE_EXTS.has(f.ext) && isReExportOrPublicWrapper(line, m.raw)) {
            hasForwarding = true;
          }
          break;
        }
      }
    }

    if (hits.length === 0) continue;

    // 区分文档历史提及(unlikely) vs 真实源码/工作流/配置/测试直接依赖(certain)
    const isDocOnly = DOC_ONLY_RE.test(f.rel);
    const isTest = TEST_FILE_RE.test(f.rel);
    const entry = {
      file: f.rel,
      is_self: targetSelfFiles.has(f.rel),
      is_test: isTest,
      reason: isDocOnly
        ? '历史/说明文档提及(建议同步文档,一般不致运行时中断)'
        : isTest
          ? '测试文件直接引用目标(变更后必须同步验证或改写)'
          : '直接导入/调用/引用目标变更面',
      hits: hits.slice(0, 6),
    };

    if (isDocOnly) {
      unlikely.set(f.rel, entry);
    } else {
      certain.set(f.rel, entry);
      if (hasForwarding || targetSelfFiles.has(f.rel)) {
        const needles = moduleImportNeedles(f.rel);
        if (needles.length > 0) hop1Forwarders.set(f.rel, needles);
      }
    }
  }

  // === 第 2 跳:沿第 1 跳转发/导出模块多追一跳(re-export / 间接消费者) ===
  if (hop1Forwarders.size > 0) {
    for (const f of files) {
      if (certain.has(f.rel)) continue;
      const raw = fileContents.get(f.rel);
      if (raw === undefined) continue;
      const lines = raw.split(/\r?\n/);
      const indirectHits = [];

      for (const [viaFile, needles] of hop1Forwarders.entries()) {
        if (viaFile === f.rel) continue;
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (!/(import|require|from|export|include|use\s+)/.test(line)) continue;
          const matchedNeedle = needles.find((n) => line.includes(n));
          if (matchedNeedle) {
            indirectHits.push({
              line: i + 1,
              target: `via ${viaFile}`,
              snippet: line.trim().slice(0, 110),
            });
            break;
          }
        }
      }

      if (indirectHits.length > 0) {
        unlikely.delete(f.rel);
        likely.set(f.rel, {
          file: f.rel,
          is_self: false,
          is_test: TEST_FILE_RE.test(f.rel),
          reason: `第 2 跳传递依赖(导入了直接受影响/导出转发模块 ${indirectHits[0].target.replace(/^via /, '')})`,
          hits: indirectHits.slice(0, 4),
        });
      }
    }
  }

  // === 同目录相邻源码归入 unlikely ===
  for (const f of files) {
    if (certain.has(f.rel) || likely.has(f.rel) || unlikely.has(f.rel)) continue;
    if (CODE_EXTS.has(f.ext) && targetDirs.has(dirname(f.rel))) {
      unlikely.set(f.rel, {
        file: f.rel,
        is_self: false,
        is_test: TEST_FILE_RE.test(f.rel),
        reason: '与目标文件同目录(未检出直接引用)',
        hits: [],
      });
    }
  }

  // === 推导必须跑通的验证命令清单(全部先标 unverified,由执行方跑通证明) ===
  const checks = [];
  const pkgPath = join(absRoot, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      const scripts = pkg.scripts || {};
      for (const key of VALIDATION_KEYS) {
        if (typeof scripts[key] === 'string' && scripts[key].trim()) {
          checks.push(key === 'test' ? 'npm test' : `npm run ${key}`);
        }
      }
    } catch { /* 忽略 */ }
  }
  const affectedTests = [...certain.values(), ...likely.values()]
    .filter((x) => x.is_test)
    .map((x) => x.file);

  return {
    root: absRoot,
    targets: cleanedTargets,
    scanned_files: files.length,
    certain_count: certain.size,
    likely_count: likely.size,
    unlikely_count: unlikely.size,
    certain: [...certain.values()].sort((a, b) => a.file.localeCompare(b.file)),
    likely: [...likely.values()].sort((a, b) => a.file.localeCompare(b.file)),
    unlikely: [...unlikely.values()].sort((a, b) => a.file.localeCompare(b.file)),
    affected_tests: affectedTests,
    unverified_checks: checks,
  };
}

/** 将爆炸半径分析渲染为可读 Markdown 报告 */
export function renderBlastRadiusMarkdown(report) {
  const lines = [
    '# 爆炸半径影响面分析（Blast Radius）',
    '',
    `- **变更目标：** ${report.targets.map((t) => `\`${t}\``).join(', ')}`,
    `- **扫描文件总数：** ${report.scanned_files}`,
    `- **分级统计：** \`certain\` **${report.certain_count}** · \`likely\` **${report.likely_count}** · \`unlikely\` **${report.unlikely_count}**`,
    '',
    '> **证据纪律（D16）：** “应该没问题”不是结论；下方全部 `certain` 与 `likely` 依赖方必须在改动后由真实命令输出证明无破坏，未能执行检查的项须如实记为 `unverified`。',
    '',
    '## 1. Certain（直接依赖 / 调用方 — 必须同步核查或改写）',
  ];

  const renderGroup = (items) => {
    if (items.length === 0) {
      lines.push('- （无命中）');
      return;
    }
    lines.push('| 文件 | 分类说明 | 关键位置（file:line） |', '|------|----------|------------------------|');
    for (const item of items) {
      const locs = item.hits.length > 0
        ? item.hits.map((h) => `\`L${h.line}\` (${h.target})`).join(', ')
        : '—';
      lines.push(`| \`${item.file}\`${item.is_self ? ' (目标本身)' : ''} | ${item.reason} | ${locs} |`);
    }
  };

  renderGroup(report.certain);
  lines.push('', '## 2. Likely（第 2 跳传递依赖 — 变更签名/契约后必须验证）');
  renderGroup(report.likely);
  lines.push('', '## 3. Unlikely（同目录或文档提及 — 低风险参考）');
  renderGroup(report.unlikely);

  lines.push('', '## 4. 待执行验证清单（当前状态：`unverified`）');
  if (report.unverified_checks.length > 0) {
    for (const cmd of report.unverified_checks) lines.push(`- [ ] \`${cmd}\`（unverified）`);
  } else {
    lines.push('- [ ] 未检测到 package.json scripts，请按项目生态补充定向回归命令（unverified）');
  }
  if (report.affected_tests.length > 0) {
    lines.push('', '### 命中的相关测试文件');
    for (const tf of report.affected_tests) lines.push(`- \`${tf}\``);
  }
  lines.push('');
  return lines.join('\n');
}

/** 临时目录端到端自测(--self-test) */
function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ql-blast-radius-test-'));
  const failures = [];
  const assert = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  try {
    mkdirSync(join(sandbox, 'src', 'core'), { recursive: true });
    mkdirSync(join(sandbox, 'src', 'api'), { recursive: true });
    mkdirSync(join(sandbox, 'tests'), { recursive: true });

    // 目标模块
    writeFileSync(join(sandbox, 'src', 'core', 'authToken.js'), 'export function verifyToken(raw) { return Boolean(raw); }\n', 'utf8');
    // 同目录无关模块(应为 unlikely)
    writeFileSync(join(sandbox, 'src', 'core', 'helper.js'), 'export const noop = () => {};\n', 'utf8');
    // 第 1 跳:直接导入并 re-export(certain)
    writeFileSync(join(sandbox, 'src', 'core', 'index.js'), 'export { verifyToken } from "./authToken.js";\n', 'utf8');
    // 第 1 跳:直接包装并导出(certain)
    writeFileSync(join(sandbox, 'src', 'core', 'sessionGate.js'), 'import { verifyToken } from "./authToken.js";\nexport function guardRequest(req) { return verifyToken(req.token); }\n', 'utf8');
    // 第 2 跳:仅导入 sessionGate,未直接写 verifyToken(应被追踪为 likely!)
    writeFileSync(join(sandbox, 'src', 'api', 'ordersRoute.js'), 'import { guardRequest } from "../core/sessionGate.js";\nexport function handleOrders(req) { return guardRequest(req); }\n', 'utf8');
    // 测试文件直接调用(certain + affected_tests)
    writeFileSync(join(sandbox, 'tests', 'auth.test.js'), 'import { verifyToken } from "../src/core/authToken.js";\nverifyToken("ok");\n', 'utf8');
    // 文档历史提及(unlikely)
    writeFileSync(join(sandbox, 'CHANGELOG.md'), '- 新增 verifyToken 接口\n', 'utf8');
    writeFileSync(join(sandbox, 'package.json'), JSON.stringify({ scripts: { test: 'node --test', lint: 'eslint .' } }), 'utf8');

    const report = analyzeBlastRadius({ root: sandbox, targets: ['verifyToken', 'src/core/authToken.js'] });
    const certainFiles = report.certain.map((x) => x.file);
    const likelyFiles = report.likely.map((x) => x.file);
    const unlikelyFiles = report.unlikely.map((x) => x.file);

    assert(report.scanned_files >= 7, `期望扫描 ≥7 个文件,实际 ${report.scanned_files}`);
    assert(certainFiles.includes('src/core/sessionGate.js'), '第 1 跳直接调用者 sessionGate.js 应归为 certain');
    assert(certainFiles.includes('src/core/index.js'), '第 1 跳 re-export 文件 index.js 应归为 certain');
    assert(certainFiles.includes('tests/auth.test.js'), '直接测试文件应归为 certain');
    assert(likelyFiles.includes('src/api/ordersRoute.js'), '第 2 跳传递调用者 ordersRoute.js 应被追踪为 likely');
    assert(unlikelyFiles.includes('CHANGELOG.md'), 'CHANGELOG 历史提及应归为 unlikely');
    assert(unlikelyFiles.includes('src/core/helper.js'), '同目录未引用文件应归为 unlikely');
    assert(report.affected_tests.includes('tests/auth.test.js'), 'affected_tests 应包含命中的测试文件');
    assert(report.unverified_checks.includes('npm test') && report.unverified_checks.includes('npm run lint'), '应提取 package.json 待验证命令');

    const md = renderBlastRadiusMarkdown(report);
    assert(md.includes('Certain') && md.includes('Likely') && md.includes('unverified'), 'Markdown 报告应包含分级与 unverified 纪律');

    // 校验命令行缺失 targets 时显式报错
    let threw = false;
    try { analyzeBlastRadius({ root: sandbox, targets: [] }); } catch { threw = true; }
    assert(threw, '空 targets 必须抛错');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    console.log('✅ scripts/blast-radius.mjs 自测全部通过(11 项断言)');
    process.exit(0);
  } else {
    console.error('❌ scripts/blast-radius.mjs 自测失败:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

function parseCliArgs(argv) {
  const opts = { targets: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (a === '--targets' && argv[i + 1]) {
      opts.targets.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a === '-h' || a === '--help') opts.help = true;
  }
  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('用法: node scripts/blast-radius.mjs --targets <目标1,目标2> [--root <dir>] [--out <file>] [--json] [--self-test]');
    process.exit(0);
  }
  if (opts.selfTest) runSelfTest();
  try {
    const report = analyzeBlastRadius(opts);
    if (opts.out) {
      const outAbs = toAbsDir(opts.out);
      mkdirSync(dirname(outAbs), { recursive: true });
      writeFileSync(outAbs, renderBlastRadiusMarkdown(report), 'utf8');
    }
    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(renderBlastRadiusMarkdown(report));
    }
    process.exit(0);
  } catch (err) {
    console.error(`❌ 爆炸半径分析失败: ${err.message}`);
    process.exit(1);
  }
}
