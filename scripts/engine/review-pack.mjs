#!/usr/bin/env node
/**
 * 器灵评审前确定性预打包与静态预检脚本(add-005,决策 D14)。
 *
 * 目标:消除 ql-reviewer 冷启动后耗费 15~30 轮工具调用的重复劳动:
 *   1. 过滤非源码噪音(锁文件、构建产物、规划中间报告),仅保留有效变更;
 *   2. 一次性打包 commits + stat + git diff -U8,评审者 1 次 Read 拿齐视图;
 *   3. 前置运行确定性静态预检(S3 空 catch、S7 占位残留、调试语句、硬编码密钥、类型逃逸),
 *      精确到新文件 file:line,让大模型把精力聚焦在契约语义与逻辑正确性上;
 *   4. 校验 verification.md 的 verified_at_commit 是否与当前 HEAD 一致(FRESH/STALE/MISSING),
 *      消除重复跑测试套件开销并防假绿;
 *   5. 按变更体量与敏感路径自动定档(quick / standard / deep),安全路径永不降档;
 *   6. 支持复审轮次(--round >= 2 / --base <FIX_BASE>)生成增量复审包。
 *
 * 严格零 npm 运行时依赖(仅使用 node: 内置模块),符合宪法技术栈红线。
 *
 * 用法:
 *   node scripts/review-pack.mjs [--root <dir>] [--base <sha>] [--head <sha>]
 *                                [--depth quick|standard|deep] [--round <N>]
 *                                [--max-diff-bytes <N>] [--out <file>] [--json]
 *   node scripts/review-pack.mjs --self-test
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const SENSITIVE_PATH_RE = /(^|\/)(auth|security|crypto|secret|permission|rbac|oauth|jwt|middleware|migration|migrations|schema|\.env)/i;

const EXCLUDE_PATTERNS = [
  /^package-lock\.json$/,
  /^yarn\.lock$/,
  /^pnpm-lock\.yaml$/,
  /^Cargo\.lock$/,
  /^poetry\.lock$/,
  /^Gemfile\.lock$/,
  /^\.qiling\/planning\/build\//,
  /^\.qiling\/scan\//,
  /^dist\//,
  /^build\//,
  /^ui\/(panel|docs)\.html$/,
  /\.min\.(js|css)$/,
  /\.bundle\.js$/,
];

const STATIC_RULES = [
  {
    id: 'S3-EMPTY-CATCH',
    severity: 'high',
    desc: '可疑空 catch / 吞错误',
    re: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\bexcept\s*:\s*pass\b/,
  },
  {
    id: 'S7-PLACEHOLDER',
    severity: 'medium',
    desc: '占位符或未清理标记残留(TODO/FIXME/placeholder/示例数据)',
    re: /\b(TODO|FIXME|XXX|HACK|placeholder|lorem\s+ipsum)\b|示例数据/,
  },
  {
    id: 'SECRET-LITERAL',
    severity: 'high',
    desc: '疑似硬编码密钥或凭证字面量',
    re: /\b(?:api[_-]?key|secret|password|passwd|private[_-]?key|access[_-]?token)\s*[:=]\s*['"](?!(?:mock|test|example|dummy|placeholder|changeme|xxx))[A-Za-z0-9_\-./+]{8,}['"]/i,
  },
  {
    id: 'TYPE-ESCAPE',
    severity: 'medium',
    desc: '类型逃逸(as any / as unknown as / @ts-ignore)',
    re: /\bas\s+any\b|\bas\s+unknown\s+as\b|@ts-ignore\b|@ts-nocheck\b/,
  },
  {
    id: 'DEBUG-ARTIFACT',
    severity: 'low',
    desc: '疑似调试语句残留(debugger / console.debug)',
    re: /\bdebugger\s*;|\bconsole\.debug\s*\(/,
  },
];

function toAbsDir(p) {
  return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p);
}

function readSafe(filePath) {
  try {
    return existsSync(filePath) ? readFileSync(filePath, 'utf8') : null;
  } catch {
    return null;
  }
}

function readJsonSafe(filePath) {
  const raw = readSafe(filePath);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function runGit(root, args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch (err) {
    if (allowFail) return null;
    const stderr = err.stderr ? String(err.stderr).trim() : err.message;
    throw new Error(`git ${args.join(' ')} 执行失败: ${stderr}`);
  }
}

function isExcludedPath(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  return EXCLUDE_PATTERNS.some((re) => re.test(norm));
}

/** 扫描 unified diff 中的新增行('+'),返回精确的 file:line 命中列表 */
export function scanDiffStaticFindings(diffText) {
  const findings = [];
  let currentFile = null;
  let currentLine = 0;

  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6).trim();
      continue;
    }
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      currentLine = Number(hunk[1]) - 1;
      continue;
    }
    if (!currentFile || line.startsWith('--- ')) continue;

    if (line.startsWith('+') && !line.startsWith('+++')) {
      currentLine++;
      const code = line.slice(1);
      // 跳过纯 Markdown 文档和脚本自身的规则定义行
      const isDoc = /\.md$/i.test(currentFile);
      for (const rule of STATIC_RULES) {
        if (isDoc && rule.id !== 'SECRET-LITERAL') continue;
        // 避免把 HTML 表单属性 placeholder="..." 或 CSS 类名 class: 'placeholder' 误判为 S7 占位代码
        if (rule.id === 'S7-PLACEHOLDER' && (/\bplaceholder\s*[:=]\s*['"]/.test(code) || /\bclass(?:Name)?\s*[:=]\s*['"][^'"]*\bplaceholder\b/.test(code))) {
          continue;
        }
        if (rule.re.test(code)) {
          findings.push({
            rule: rule.id,
            severity: rule.severity,
            file: currentFile,
            line: currentLine,
            desc: rule.desc,
            snippet: code.trim().slice(0, 120),
          });
        }
      }
    } else if (!line.startsWith('-')) {
      currentLine++;
    }
  }
  return findings;
}

/** 解析 verification.md 提取状态、验证提交锚点与 PASS/FAIL 行 */
function inspectVerification(planningDir, headSha) {
  const verPath = join(planningDir, 'build', 'verification.md');
  const raw = readSafe(verPath);
  if (raw === null) {
    return { freshness: 'MISSING', status: null, verifiedAtCommit: null, commandLines: [] };
  }
  const status = (raw.match(/^status:\s*(\S+)/m) || [])[1] || null;
  const verifiedAtCommit = (raw.match(/^verified_at_commit:\s*(\S+)/m) || [])[1] || null;

  let freshness = 'STALE';
  if (verifiedAtCommit && headSha) {
    const a = verifiedAtCommit.toLowerCase();
    const b = headSha.toLowerCase();
    if (b.startsWith(a) || a.startsWith(b)) freshness = 'FRESH';
  }

  const commandLines = raw
    .split(/\r?\n/)
    .filter((l) => /\b(PASS|FAIL|PRE-EXISTING)\b/.test(l))
    .slice(0, 20);

  return { freshness, status, verifiedAtCommit, commandLines };
}

/** 复审轮次提取上一轮 review.md 的未闭环 critical 段落 */
function extractPrevReviewCriticals(planningDir) {
  const reviewPath = join(planningDir, 'build', 'review.md');
  const raw = readSafe(reviewPath);
  if (!raw) return null;
  const match = raw.match(/###\s*Critical\s*发现[\s\S]*?(?=\n###\s|\n##\s|$)/i);
  return match ? match[0].trim() : null;
}

/** 根据文件数、净增删行数与敏感路径决定生效评审档位 */
function resolveReviewDepth({ requestedDepth, configDepth, sourceFiles, churnLines }) {
  const sensitiveHits = sourceFiles.filter((f) => SENSITIVE_PATH_RE.test(f));
  const reasons = [];

  if (sensitiveHits.length > 0) {
    reasons.push(`命中安全/架构敏感路径(${sensitiveHits.slice(0, 3).join(', ')})，按红线强制升档 deep`);
    return { depth: 'deep', escalated: true, reasons };
  }
  if (sourceFiles.length > 20 || churnLines > 800) {
    reasons.push(`变更体量较大(${sourceFiles.length} 文件 / ${churnLines} 行)，自动升档 deep`);
    return { depth: 'deep', escalated: true, reasons };
  }

  const valid = new Set(['quick', 'standard', 'deep']);
  if (requestedDepth && valid.has(requestedDepth)) {
    reasons.push(`显式指定 --depth=${requestedDepth}`);
    return { depth: requestedDepth, escalated: false, reasons };
  }
  if (sourceFiles.length <= 5 && churnLines <= 150) {
    const preferred = configDepth === 'deep' ? 'deep' : 'quick';
    reasons.push(`小范围变更(${sourceFiles.length} 文件 / ${churnLines} 行)，采用 ${preferred} 档`);
    return { depth: preferred, escalated: false, reasons };
  }

  const fallback = valid.has(configDepth) ? configDepth : 'standard';
  reasons.push(`标准范围变更(${sourceFiles.length} 文件 / ${churnLines} 行)，采用 ${fallback} 档`);
  return { depth: fallback, escalated: false, reasons };
}

/** 生成评审预打包文件 */
export function runReviewPack(options = {}) {
  const root = toAbsDir(options.root || process.cwd());
  const planningDir = join(root, '.qiling', 'planning');
  const buildDir = join(planningDir, 'build');
  const config = readJsonSafe(join(planningDir, 'config.json')) || {};
  const stateRaw = readSafe(join(planningDir, 'STATE.md'));

  const headRef = options.head || 'HEAD';
  const headSha = runGit(root, ['rev-parse', headRef]);

  let baseRef = options.base;
  if (!baseRef && stateRaw) {
    const m = stateRaw.match(/^base_sha:\s*(\S+)/m);
    if (m) baseRef = m[1];
  }
  if (!baseRef) {
    const parent = runGit(root, ['rev-parse', '--verify', '--quiet', `${headSha}~1`], { allowFail: true });
    baseRef = parent || headSha;
  }
  const baseSha = runGit(root, ['rev-parse', baseRef]);

  // 校验区间合法性
  const isAncestor = runGit(root, ['merge-base', '--is-ancestor', baseSha, headSha], { allowFail: true });
  if (isAncestor === null) {
    throw new Error(`HEAD(${headSha.slice(0, 7)}) 不是 BASE(${baseSha.slice(0, 7)}) 的后代提交，请显式传入 --base`);
  }

  const round = Math.max(1, Number(options.round || 1));
  const dirtyOutput = runGit(root, ['status', '--porcelain'], { allowFail: true }) || '';
  const dirtyWorktree = dirtyOutput.trim().length > 0;

  const commitLog = baseSha === headSha
    ? '(无区间提交，检查工作区变更)'
    : runGit(root, ['log', '--oneline', `${baseSha}..${headSha}`]) || '(空提交区间)';

  const changedRaw = baseSha === headSha
    ? runGit(root, ['diff', '--name-only'])
    : runGit(root, ['diff', '--name-only', `${baseSha}..${headSha}`]);
  const allChangedFiles = changedRaw ? changedRaw.split(/\r?\n/).filter(Boolean) : [];

  const sourceFiles = [];
  const excludedFiles = [];
  for (const f of allChangedFiles) {
    if (isExcludedPath(f)) excludedFiles.push(f);
    else sourceFiles.push(f);
  }

  let statText = '(无源码变更)';
  let diffText = '';
  let churnLines = 0;

  if (sourceFiles.length > 0) {
    const rangeArgs = baseSha === headSha ? [] : [`${baseSha}..${headSha}`];
    statText = runGit(root, ['diff', '--stat', ...rangeArgs, '--', ...sourceFiles]);
    const numstat = runGit(root, ['diff', '--numstat', ...rangeArgs, '--', ...sourceFiles]);
    for (const row of numstat.split(/\r?\n/)) {
      const cols = row.split('\t');
      if (cols.length >= 2) {
        churnLines += (parseInt(cols[0], 10) || 0) + (parseInt(cols[1], 10) || 0);
      }
    }
    diffText = runGit(root, ['diff', '-U8', ...rangeArgs, '--', ...sourceFiles]);
  }

  const staticFindings = scanDiffStaticFindings(diffText);
  const verification = inspectVerification(planningDir, headSha);
  const depthDecision = resolveReviewDepth({
    requestedDepth: options.depth,
    configDepth: config?.build?.review_depth || 'standard',
    sourceFiles,
    churnLines,
  });

  const maxDiffBytes = Number(options.maxDiffBytes || 80000);
  let truncated = false;
  let emittedDiff = diffText;
  if (Buffer.byteLength(diffText, 'utf8') > maxDiffBytes) {
    emittedDiff = diffText.slice(0, maxDiffBytes) + '\n\n... [diff 超过字节预算已截断，请仅对可疑文件局部 Read]';
    truncated = true;
  }

  const prevCriticals = round >= 2 ? extractPrevReviewCriticals(planningDir) : null;
  const defaultName = round >= 2 ? `review-package-r${round}.md` : 'review-package.md';
  const outPath = options.out ? toAbsDir(options.out) : join(buildDir, defaultName);
  mkdirSync(dirname(outPath), { recursive: true });

  const lines = [
    '---',
    `package_version: "1.0"`,
    `mode: "${round >= 2 ? 're-review' : 'initial'}"`,
    `round: ${round}`,
    `base_sha: "${baseSha}"`,
    `head_sha: "${headSha}"`,
    `depth: "${depthDecision.depth}"`,
    `escalated: ${depthDecision.escalated}`,
    `dirty_worktree: ${dirtyWorktree}`,
    `verification_freshness: "${verification.freshness}"`,
    `verification_status: "${verification.status || 'none'}"`,
    `source_files_count: ${sourceFiles.length}`,
    `excluded_files_count: ${excludedFiles.length}`,
    `churn_lines: ${churnLines}`,
    `static_findings_count: ${staticFindings.length}`,
    `diff_truncated: ${truncated}`,
    '---',
    '',
    `# 独立评审预打包（第 ${round} 轮 · ${depthDecision.depth.toUpperCase()} 档）`,
    '',
    '## 评审速通纪律（必读）',
    '1. **单次读取此包即完整视角**：本文件已包含过滤噪音后的提交清单、`--stat`、`git diff -U8`、静态预检与验证摘要，**禁止重复跑 `git diff` / `git log`**。',
    '2. **禁止全仓爬虫**：除非某段 hunk 截断在函数中间或存在具名跨文件风险（须在报告中点名该风险），否则不额外 `Read` 整文件或全仓 `Grep`。',
    verification.freshness === 'FRESH' && verification.status === 'passed'
      ? '3. **新鲜绿灯禁重跑**：下方验证摘要已锚定当前 `HEAD` 且 `passed`，**严禁重跑整套测试/构建**；仅在读 diff 产生具体怀疑时跑单点检查。'
      : `3. **验证新鲜度注意**：当前验证摘要状态为 \`${verification.freshness}\`（status=${verification.status || 'missing'}），若缺证据请补跑最廉价命令核实。`,
    '4. **置信度与批准偏置**：仅**高置信度 CRITICAL** 阻断交付；低置信度疑虑记入「待人工确认（Open Questions）」不触发返工循环。',
    round >= 2
      ? '5. **增量复审边界（RE-REVIEW MODE）**：本包仅含本轮修复区间 `FIX_BASE..HEAD`，只裁定上轮 finding 是否解决及修复 diff 是否引入新破坏；区间外问题只作非阻断观察。'
      : '5. **档位说明**：' + depthDecision.reasons.join('；'),
    '',
    '## 元数据与范围',
    `- **Diff 区间：** \`${baseSha.slice(0, 7)}..${headSha.slice(0, 7)}\``,
    `- **工作区状态：** ${dirtyWorktree ? '⚠️ DIRTY（存在未提交改动，防假绿注意核查）' : '✅ CLEAN'}`,
    `- **验证摘要新鲜度：** \`${verification.freshness}\`（verified_at_commit=\`${verification.verifiedAtCommit || '未记录'}\`，HEAD=\`${headSha.slice(0, 7)}\`）`,
    `- **源码变更文件（${sourceFiles.length}）：** ${sourceFiles.length > 0 ? sourceFiles.map((f) => `\`${f}\``).join(', ') : '无'}`,
    `- **自动排除的噪音文件（${excludedFiles.length}）：** ${excludedFiles.length > 0 ? excludedFiles.map((f) => `\`${f}\``).join(', ') : '无'}`,
    '',
    '## 确定性静态预检（S3 / S7 / 密钥 / 类型逃逸，已自动扫完）',
  ];

  if (staticFindings.length === 0) {
    lines.push('✅ 本次 diff 新增代码行未命中任何静态预检规则（S3 空 catch、S7 占位残留、硬编码密钥、类型逃逸、调试语句）。');
  } else {
    lines.push('| 规则 | 级别 | 位置 | 说明 | 命中片段 |', '|------|------|------|------|----------|');
    for (const f of staticFindings) {
      const safeSnippet = f.snippet.replace(/\|/g, '\\|');
      lines.push(`| ${f.rule} | ${f.severity} | \`${f.file}:${f.line}\` | ${f.desc} | \`${safeSnippet}\` |`);
    }
  }

  lines.push('', '## 验证摘要快照（来自 verification.md）');
  if (verification.commandLines.length > 0) {
    for (const cl of verification.commandLines) lines.push(cl);
  } else {
    lines.push('- 未检测到 verification.md 命令结果行。');
  }

  if (prevCriticals) {
    lines.push('', '## 上一轮待复审 Critical 清单', prevCriticals);
  }

  lines.push(
    '',
    '## 提交历史',
    '```text',
    commitLog,
    '```',
    '',
    '## 变更统计（已排除噪音文件）',
    '```text',
    statText,
    '```',
    '',
    '## Diff 正文（-U8）',
    '```diff',
    emittedDiff || '(无源码 diff)',
    '```',
    '',
  );

  writeFileSync(outPath, lines.join('\n'), 'utf8');

  return {
    package_path: outPath,
    base_sha: baseSha,
    head_sha: headSha,
    round,
    depth: depthDecision.depth,
    escalated: depthDecision.escalated,
    dirty_worktree: dirtyWorktree,
    source_files_count: sourceFiles.length,
    excluded_files_count: excludedFiles.length,
    churn_lines: churnLines,
    static_findings_count: staticFindings.length,
    verification_freshness: verification.freshness,
  };
}

/** 端到端临时 Git 仓库自测(--self-test) */
function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ql-review-pack-test-'));
  const failures = [];
  const assert = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  try {
    runGit(sandbox, ['init']);
    runGit(sandbox, ['config', 'user.email', 'test@qiling.dev']);
    runGit(sandbox, ['config', 'user.name', 'QiLing Test']);

    mkdirSync(join(sandbox, 'src'), { recursive: true });
    mkdirSync(join(sandbox, '.qiling', 'planning', 'build'), { recursive: true });
    writeFileSync(join(sandbox, 'src', 'app.js'), 'export function add(a, b) {\n  return a + b;\n}\n', 'utf8');
    runGit(sandbox, ['add', '.']);
    runGit(sandbox, ['commit', '-m', 'init']);
    const baseSha = runGit(sandbox, ['rev-parse', 'HEAD']);

    // 第 1 轮提交:源码 + 噪音锁文件 + 故意埋 S3/S7 陷阱
    writeFileSync(
      join(sandbox, 'src', 'app.js'),
      [
        'export function add(a, b) {',
        '  // TODO: 待补边界检查',
        '  try { return a + b; } catch (e) {}',
        '}',
        '',
      ].join('\n'),
      'utf8',
    );
    writeFileSync(join(sandbox, 'package-lock.json'), '{"lockfileVersion": 3}\n', 'utf8');
    runGit(sandbox, ['add', '.']);
    runGit(sandbox, ['commit', '-m', 'feat: update add']);
    const head1 = runGit(sandbox, ['rev-parse', 'HEAD']);

    writeFileSync(
      join(sandbox, '.qiling', 'planning', 'STATE.md'),
      `---\nbase_sha: ${baseSha}\n---\n`,
      'utf8',
    );
    writeFileSync(
      join(sandbox, '.qiling', 'planning', 'build', 'verification.md'),
      `---\nstatus: passed\nverified_at_commit: ${head1}\n---\n- \`npm test\` PASS\n`,
      'utf8',
    );

    const res1 = runReviewPack({ root: sandbox });
    const pkg1 = readFileSync(res1.package_path, 'utf8');

    assert(res1.source_files_count === 1, `期望源码变更文件 1,实际 ${res1.source_files_count}`);
    assert(res1.excluded_files_count === 1, `期望排除锁文件 1,实际 ${res1.excluded_files_count}`);
    assert(res1.depth === 'quick', `小改动无敏感路径应定档 quick,实际 ${res1.depth}`);
    assert(res1.verification_freshness === 'FRESH', `verification 应为 FRESH,实际 ${res1.verification_freshness}`);
    assert(res1.static_findings_count >= 2, `应命中 S3 与 S7 至少 2 条静态预检,实际 ${res1.static_findings_count}`);
    assert(pkg1.includes('S3-EMPTY-CATCH') && pkg1.includes('S7-PLACEHOLDER'), '评审包应列出 S3 与 S7 精确行号');
    assert(!pkg1.includes('"lockfileVersion"'), '评审包 diff 不应包含已过滤的 package-lock.json 内容');
    assert(pkg1.includes('新鲜绿灯禁重跑'), 'FRESH 验证包头应注入禁重跑纪律');

    // 第 2 轮修复提交(触发敏感路径强制升档 deep + 增量复审模式 + STALE 检测)
    mkdirSync(join(sandbox, 'src', 'auth'), { recursive: true });
    writeFileSync(join(sandbox, 'src', 'auth', 'guard.js'), 'export const verify = (t) => Boolean(t);\n', 'utf8');
    writeFileSync(join(sandbox, 'src', 'app.js'), 'export function add(a, b) {\n  return Number(a) + Number(b);\n}\n', 'utf8');
    runGit(sandbox, ['add', 'src']);
    runGit(sandbox, ['commit', '-m', 'fix: clean trap and add auth guard']);

    const res2 = runReviewPack({ root: sandbox, base: head1, round: 2, depth: 'quick' });
    const pkg2 = readFileSync(res2.package_path, 'utf8');

    assert(res2.round === 2, '第 2 轮应标记 round=2');
    assert(res2.depth === 'deep' && res2.escalated === true, '命中 src/auth 即使传入 quick 也必须强制升档 deep');
    assert(res2.verification_freshness === 'STALE', 'HEAD 推进后旧 verification.md 应标记 STALE');
    assert(res2.static_findings_count === 0, `修复后静态预检应清零,实际 ${res2.static_findings_count}`);
    assert(pkg2.includes('RE-REVIEW MODE'), '第 2 轮复审包应标注增量复审边界');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    console.log('✅ scripts/review-pack.mjs 自测全部通过(13 项断言)');
    process.exit(0);
  } else {
    console.error('❌ scripts/review-pack.mjs 自测失败:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
    else if (a === '--base' && argv[i + 1]) opts.base = argv[++i];
    else if (a === '--head' && argv[i + 1]) opts.head = argv[++i];
    else if (a === '--depth' && argv[i + 1]) opts.depth = argv[++i];
    else if (a === '--round' && argv[i + 1]) opts.round = Number(argv[++i]);
    else if (a === '--max-diff-bytes' && argv[i + 1]) opts.maxDiffBytes = Number(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (a === '-h' || a === '--help') opts.help = true;
  }
  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('用法: node scripts/review-pack.mjs [--root <dir>] [--base <sha>] [--head <sha>] [--depth quick|standard|deep] [--round <N>] [--out <file>] [--json] [--self-test]');
    process.exit(0);
  }
  if (opts.selfTest) {
    runSelfTest();
  }
  try {
    const summary = runReviewPack(opts);
    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`✅ 评审预打包完成(第 ${summary.round} 轮 · ${summary.depth} 档): ${summary.package_path}`);
      console.log(`   - 区间: ${summary.base_sha.slice(0, 7)}..${summary.head_sha.slice(0, 7)} | 源码文件: ${summary.source_files_count} (排除噪音: ${summary.excluded_files_count}) | 变更行数: ${summary.churn_lines}`);
      console.log(`   - 静态预检命中: ${summary.static_findings_count} | 验证新鲜度: ${summary.verification_freshness} | 工作区: ${summary.dirty_worktree ? 'DIRTY' : 'CLEAN'}`);
    }
    process.exit(0);
  } catch (err) {
    console.error(`❌ 评审预打包失败: ${err.message}`);
    process.exit(1);
  }
}
