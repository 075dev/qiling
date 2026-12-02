#!/usr/bin/env node
/**
 * 器灵增量规格草案引擎(add-006,决策 D17,借鉴 OpenSpec specs/ vs changes/ 分离)。
 *
 * 目标:在 /ql-add 与 /ql-replace 推进多需求或试探性设计时,先在隔离目录
 * `.qiling/planning/changes/<change-id>/` 编写增量草案(meta.json + proposal.md + delta.yaml),
 * 支持 2 分钟增量审阅与跨变更路径冲突检测,不污染主 openapi.yaml;
 * 直到交付归档(/ql-deliver)时才通过 `archive` 确定性归并进主 openapi.yaml,
 * 并将变更包移入 `.qiling/planning/changes/archive/<change-id>/`。
 *
 * 严格零 npm 运行时依赖(仅使用 node: 内置模块),符合宪法技术栈红线。
 *
 * 用法:
 *   node scripts/change-delta.mjs create <slug> --type add|replace [--title "..."] [--strategy deprecated|remove] [--at <章节>] [--root <dir>] [--json]
 *   node scripts/change-delta.mjs list [--all] [--root <dir>] [--json]
 *   node scripts/change-delta.mjs preview <change-id> [--root <dir>] [--json]
 *   node scripts/change-delta.mjs archive <change-id> [--dry-run] [--force] [--root <dir>] [--json]
 *   node scripts/change-delta.mjs --self-test
 */

import {
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  renameSync,
  rmSync,
  mkdtempSync,
} from 'node:fs';
import { join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const HTTP_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch', 'options', 'head']);

function toAbsDir(p) {
  return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p);
}

function indentOf(line) {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ') n++;
    else if (line[i] === '\t') n += 2;
    else break;
  }
  return n;
}

function unquote(s) {
  const t = String(s || '').trim();
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
    return t.slice(1, -1);
  }
  return t;
}

function slugify(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'change';
}

function bumpSemver(ver, bump) {
  const m = String(ver || '0.1.0').match(/^(\d+)\.(\d+)\.(\d+)(.*)$/);
  if (!m) return ver;
  let [, maj, min, pat, suffix] = m;
  maj = Number(maj);
  min = Number(min);
  pat = Number(pat);
  if (bump === 'major') return `${maj + 1}.0.0${suffix}`;
  if (bump === 'patch') return `${maj}.${min}.${pat + 1}${suffix}`;
  return `${maj}.${min + 1}.0${suffix}`;
}

/**
 * 零依赖解析 delta.yaml:
 * 提取 version_bump、added_paths(Map<path, rawBlock>)、modified_paths(Map<path, rawBlock>)、
 * deprecated_paths([{path, replacement, note}])、removed_paths([{path, reason}])、
 * added_schemas(Map<name, rawBlock>)。
 */
export function parseDeltaYaml(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const out = {
    version_bump: 'minor',
    added_paths: new Map(),
    modified_paths: new Map(),
    deprecated_paths: [],
    removed_paths: [],
    added_schemas: new Map(),
  };

  let section = null;
  let curKey = null;
  let curBuf = [];
  let curListItem = null;

  const flushMapBlock = () => {
    if (!curKey) return;
    const block = curBuf.join('\n').trimEnd();
    if (section === 'added_paths') out.added_paths.set(curKey, block);
    else if (section === 'modified_paths') out.modified_paths.set(curKey, block);
    else if (section === 'added_schemas') out.added_schemas.set(curKey, block);
    curKey = null;
    curBuf = [];
  };

  const flushListItem = () => {
    if (!curListItem) return;
    if (section === 'deprecated_paths' && curListItem.path) out.deprecated_paths.push(curListItem);
    else if (section === 'removed_paths' && curListItem.path) out.removed_paths.push(curListItem);
    curListItem = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      if (curKey) curBuf.push(line);
      continue;
    }

    const indent = indentOf(line);
    if (indent === 0) {
      flushMapBlock();
      flushListItem();
      const top = line.match(/^([a-z_]+):\s*(.*)$/);
      if (!top) {
        section = null;
        continue;
      }
      const key = top[1];
      const val = unquote(top[2].replace(/#.*$/, ''));
      if (key === 'version_bump' && ['major', 'minor', 'patch'].includes(val)) {
        out.version_bump = val;
        section = null;
      } else if (['added_paths', 'modified_paths', 'deprecated_paths', 'removed_paths', 'added_schemas'].includes(key)) {
        section = val === '[]' || val === '{}' ? null : key;
      } else {
        section = null;
      }
      continue;
    }

    if (section === 'added_paths' || section === 'modified_paths') {
      if (indent === 2) {
        flushMapBlock();
        const pm = line.match(/^\s{2}(['"]?\/[^:'"]*['"]?):\s*(?:#.*)?$/);
        if (pm) {
          curKey = unquote(pm[1]);
          curBuf = [line];
        }
      } else if (curKey && indent >= 4) {
        curBuf.push(line);
      }
      continue;
    }

    if (section === 'added_schemas') {
      if (indent === 2) {
        flushMapBlock();
        const sm = line.match(/^\s{2}(['"]?[A-Za-z0-9_.-]+['"]?):\s*(?:#.*)?$/);
        if (sm) {
          curKey = unquote(sm[1]);
          // 主 openapi.yaml 中 components.schemas 下的 schema 是 4 空格缩进,这里保持统一 4 空格
          curBuf = ['  ' + line];
        }
      } else if (curKey && indent >= 4) {
        curBuf.push('  ' + line);
      }
      continue;
    }

    if (section === 'deprecated_paths' || section === 'removed_paths') {
      const itemStart = line.match(/^\s{2}-\s*(.*)$/);
      if (itemStart) {
        flushListItem();
        const rest = itemStart[1].trim();
        const kv = rest.match(/^([a-z_]+):\s*(.+)$/);
        if (kv) {
          curListItem = { [kv[1]]: unquote(kv[2]) };
        } else if (rest) {
          curListItem = { path: unquote(rest) };
        } else {
          curListItem = {};
        }
        continue;
      }
      if (curListItem && indent >= 4) {
        const kv = trimmed.match(/^([a-z_]+):\s*(.+)$/);
        if (kv) curListItem[kv[1]] = unquote(kv[2]);
      }
    }
  }

  flushMapBlock();
  flushListItem();
  return out;
}

/** 扫描主 openapi.yaml 的结构定位(info.version 行、paths 块起止与每条路径块范围、components.schemas 块末尾) */
function indexMainOpenApi(raw) {
  const lines = raw.split(/\r?\n/);
  let versionLine = -1;
  let versionVal = null;
  let pathsStart = -1;
  let pathsEnd = lines.length;
  let schemasStart = -1;
  let schemasEnd = lines.length;
  const pathRanges = new Map(); // path -> { start, end }
  const existingSchemas = new Set();

  let top = null;
  let inSchemas = false;
  let curPath = null;
  let curPathStart = -1;

  const closePath = (endIdx) => {
    if (curPath !== null) {
      pathRanges.set(curPath, { start: curPathStart, end: endIdx });
      curPath = null;
      curPathStart = -1;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = indentOf(line);

    if (indent === 0) {
      if (top === 'paths') {
        closePath(i);
        pathsEnd = i;
      }
      if (inSchemas) {
        schemasEnd = i;
        inSchemas = false;
      }
      const m = line.match(/^([A-Za-z0-9_-]+):/);
      top = m ? m[1] : null;
      if (top === 'paths') pathsStart = i;
      continue;
    }

    if (top === 'info' && indent === 2) {
      const vm = line.match(/^\s{2}version:\s*(\S+)/);
      if (vm) {
        versionLine = i;
        versionVal = unquote(vm[1]);
      }
      continue;
    }

    if (top === 'paths' && indent === 2) {
      const pm = line.match(/^\s{2}(['"]?\/[^:'"]*['"]?):\s*(?:#.*)?$/);
      if (pm) {
        closePath(i);
        curPath = unquote(pm[1]);
        curPathStart = i;
      }
      continue;
    }

    if (top === 'components') {
      if (indent === 2) {
        if (inSchemas) schemasEnd = i;
        inSchemas = /^\s{2}schemas:\s*(?:#.*)?$/.test(line);
        if (inSchemas) schemasStart = i;
      } else if (inSchemas && indent === 4) {
        const sm = line.match(/^\s{4}(['"]?[A-Za-z0-9_.-]+['"]?):\s*(?:#.*)?$/);
        if (sm) existingSchemas.add(unquote(sm[1]));
      }
    }
  }

  if (top === 'paths') closePath(lines.length);
  return { lines, versionLine, versionVal, pathsStart, pathsEnd, pathRanges, schemasStart, schemasEnd, existingSchemas };
}

/** 列出指定工作区的所有增量变更包(默认仅活跃,all=true 含归档) */
export function listChanges({ root, includeArchived = false } = {}) {
  const absRoot = toAbsDir(root || process.cwd());
  const changesDir = join(absRoot, '.qiling', 'planning', 'changes');
  const active = [];
  const archived = [];

  const readChangeDir = (dir, id, isArchived) => {
    const metaPath = join(dir, 'meta.json');
    const deltaPath = join(dir, 'delta.yaml');
    let meta = { id, type: 'add', status: isArchived ? 'archived' : 'draft', title: id };
    if (existsSync(metaPath)) {
      try { meta = { ...meta, ...JSON.parse(readFileSync(metaPath, 'utf8')) }; } catch { /* 容错 */ }
    }
    const delta = existsSync(deltaPath) ? parseDeltaYaml(readFileSync(deltaPath, 'utf8')) : parseDeltaYaml('');
    const touchedPaths = [
      ...new Set([
        ...delta.added_paths.keys(),
        ...delta.modified_paths.keys(),
        ...delta.deprecated_paths.map((x) => x.path),
        ...delta.removed_paths.map((x) => x.path),
      ]),
    ];
    return {
      ...meta,
      id: meta.id || id,
      dir,
      version_bump: delta.version_bump,
      counts: {
        added: delta.added_paths.size,
        modified: delta.modified_paths.size,
        deprecated: delta.deprecated_paths.length,
        removed: delta.removed_paths.length,
        schemas: delta.added_schemas.size,
      },
      touched_paths: touchedPaths,
      conflicts: [],
    };
  };

  if (existsSync(changesDir)) {
    for (const ent of readdirSync(changesDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      if (ent.name === 'archive') {
        if (includeArchived) {
          const archDir = join(changesDir, 'archive');
          for (const aent of readdirSync(archDir, { withFileTypes: true })) {
            if (aent.isDirectory()) archived.push(readChangeDir(join(archDir, aent.name), aent.name, true));
          }
        }
        continue;
      }
      active.push(readChangeDir(join(changesDir, ent.name), ent.name, false));
    }
  }

  // 检测活跃变更之间的路径冲突
  const pathOwners = new Map();
  for (const ch of active) {
    for (const p of ch.touched_paths) {
      if (!pathOwners.has(p)) pathOwners.set(p, []);
      pathOwners.get(p).push(ch.id);
    }
  }
  const allConflicts = [];
  for (const ch of active) {
    for (const p of ch.touched_paths) {
      const others = (pathOwners.get(p) || []).filter((id) => id !== ch.id);
      if (others.length > 0) {
        const msg = `${ch.id} 与 ${others.join(', ')} 同时修改路径 ${p}`;
        ch.conflicts.push(msg);
        allConflicts.push(msg);
      }
    }
  }

  active.sort((a, b) => a.id.localeCompare(b.id));
  archived.sort((a, b) => a.id.localeCompare(b.id));
  return { action: 'list', active_changes: active, archived_changes: archived, conflicts: [...new Set(allConflicts)] };
}

/** 创建新的隔离增量变更目录 */
export function createChange({ root, slug, type = 'add', title, strategy, at } = {}) {
  const absRoot = toAbsDir(root || process.cwd());
  const normalizedType = type === 'replace' ? 'replace' : 'add';
  const safeSlug = slugify(slug);
  const changesDir = join(absRoot, '.qiling', 'planning', 'changes');
  mkdirSync(changesDir, { recursive: true });

  // 自动编号(例如 add-001-<slug> 或 replace-001-<slug>)
  const existing = [];
  for (const dir of [changesDir, join(changesDir, 'archive')]) {
    if (!existsSync(dir)) continue;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (ent.isDirectory() && ent.name !== 'archive') existing.push(ent.name);
    }
  }
  let maxNum = 0;
  const re = new RegExp(`^${normalizedType}-(\\d+)-`);
  for (const name of existing) {
    const m = name.match(re);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  const changeId = `${normalizedType}-${String(maxNum + 1).padStart(3, '0')}-${safeSlug}`;
  const targetDir = join(changesDir, changeId);
  if (existsSync(targetDir)) throw new Error(`变更目录已存在: ${targetDir}`);
  mkdirSync(targetDir, { recursive: true });

  const effectiveStrategy = normalizedType === 'replace' ? (strategy === 'remove' ? 'remove' : 'deprecated') : null;
  const versionBump = effectiveStrategy === 'remove' ? 'major' : 'minor';
  const now = new Date().toISOString();

  const meta = {
    id: changeId,
    type: normalizedType,
    strategy: effectiveStrategy,
    status: 'draft',
    title: title || safeSlug,
    target_chapter: at || null,
    created_at: now,
    archived_at: null,
  };

  const proposalMd = [
    `# 变更提案 · ${changeId}`,
    '',
    `- **类型：** \`${normalizedType}\`${effectiveStrategy ? `（替换策略：\`${effectiveStrategy}\`）` : ''}`,
    `- **目标落点：** ${at || '待自动判定'}`,
    `- **创建时间：** ${now}`,
    '',
    '## 意图与范围（2 分钟审阅）',
    title || '一句话描述本次新增或替换的目标、边界与不包含的内容。',
    '',
    '## 验收场景',
    '- [ ] 主流程可观察验收条件 1',
    '- [ ] 错误边界与回归保护条件 2',
    '',
  ].join('\n');

  const deltaYaml = [
    `# 增量规格草案(${changeId})——交付归档时由 scripts/change-delta.mjs archive 确定性归并进主 openapi.yaml`,
    `version_bump: ${versionBump}`,
    'added_paths: {}',
    'modified_paths: {}',
    'deprecated_paths: []',
    'removed_paths: []',
    'added_schemas: {}',
    '',
  ].join('\n');

  writeFileSync(join(targetDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  writeFileSync(join(targetDir, 'proposal.md'), proposalMd, 'utf8');
  writeFileSync(join(targetDir, 'delta.yaml'), deltaYaml, 'utf8');

  return {
    action: 'create',
    change_id: changeId,
    status: 'draft',
    dir: targetDir,
    files: [join(targetDir, 'meta.json'), join(targetDir, 'proposal.md'), join(targetDir, 'delta.yaml')],
    conflicts: [],
  };
}

/** 预览或执行将增量草案确定性归并进主 openapi.yaml */
export function applyOrPreviewChange({ root, changeId, mode = 'preview', dryRun = false, force = false } = {}) {
  const absRoot = toAbsDir(root || process.cwd());
  const planningDir = join(absRoot, '.qiling', 'planning');
  const changeDir = join(planningDir, 'changes', changeId);
  if (!existsSync(changeDir)) {
    throw new Error(`未找到在途变更目录: ${changeDir}`);
  }

  const openapiPath = join(planningDir, 'context', 'openapi.yaml');
  if (!existsSync(openapiPath)) {
    throw new Error(`主契约不存在: ${openapiPath}`);
  }

  const listed = listChanges({ root: absRoot });
  const selfEntry = listed.active_changes.find((c) => c.id === changeId);
  const conflicts = selfEntry ? selfEntry.conflicts : [];

  const mainRaw = readFileSync(openapiPath, 'utf8');
  const idx = indexMainOpenApi(mainRaw);
  const deltaRaw = readFileSync(join(changeDir, 'delta.yaml'), 'utf8');
  const delta = parseDeltaYaml(deltaRaw);

  const errors = [];
  const warnings = [];

  for (const p of delta.added_paths.keys()) {
    if (idx.pathRanges.has(p)) {
      errors.push(`added_paths 中的路径 ${p} 在主契约已存在(请改放到 modified_paths)`);
    }
  }
  for (const p of delta.modified_paths.keys()) {
    if (!idx.pathRanges.has(p)) {
      errors.push(`modified_paths 中的路径 ${p} 在主契约中不存在(请改放到 added_paths)`);
    }
  }
  for (const d of delta.deprecated_paths) {
    if (!idx.pathRanges.has(d.path)) {
      errors.push(`deprecated_paths 中的路径 ${d.path} 在主契约中不存在`);
    }
  }
  for (const r of delta.removed_paths) {
    if (!idx.pathRanges.has(r.path)) {
      warnings.push(`removed_paths 中的路径 ${r.path} 已不在主契约中,将跳过`);
    }
  }

  // 含有 removed_paths 时强制至少 major bump(符合 D8 / replace 纪律)
  const effectiveBump = delta.removed_paths.length > 0 ? 'major' : delta.version_bump;
  const oldVersion = idx.versionVal || '0.1.0';
  const newVersion = bumpSemver(oldVersion, effectiveBump);

  if (mode === 'preview') {
    return {
      action: 'preview',
      change_id: changeId,
      status: selfEntry?.status || 'draft',
      version_transition: `${oldVersion} -> ${newVersion} (${effectiveBump})`,
      operations: {
        added_paths: [...delta.added_paths.keys()],
        modified_paths: [...delta.modified_paths.keys()],
        deprecated_paths: delta.deprecated_paths.map((x) => x.path),
        removed_paths: delta.removed_paths.map((x) => x.path),
        added_schemas: [...delta.added_schemas.keys()],
      },
      conflicts,
      errors,
      warnings,
      can_archive: errors.length === 0 && conflicts.length === 0,
    };
  }

  // === archive 模式:校验阻塞 ===
  if (errors.length > 0) {
    throw new Error(`增量草案校验失败:\n  - ${errors.join('\n  - ')}`);
  }
  if (conflicts.length > 0 && !force) {
    throw new Error(`存在跨在途变更路径冲突(先解决冲突或传 --force):\n  - ${conflicts.join('\n  - ')}`);
  }

  // 构建合并后的新 openapi.yaml 文本
  let lines = [...idx.lines];

  // 1. 递增 info.version
  if (idx.versionLine >= 0) {
    lines[idx.versionLine] = lines[idx.versionLine].replace(/(\bversion:\s*)\S+/, `$1${newVersion}`);
  }

  // 2. 处理路径块的删除、修改与 deprecated 标记(自底向上操作以保持行号不变)
  const edits = [];
  for (const r of delta.removed_paths) {
    const range = idx.pathRanges.get(r.path);
    if (range) edits.push({ start: range.start, end: range.end, replacement: [] });
  }
  for (const [p, block] of delta.modified_paths.entries()) {
    const range = idx.pathRanges.get(p);
    if (range) edits.push({ start: range.start, end: range.end, replacement: [...block.split(/\r?\n/), ''] });
  }
  for (const d of delta.deprecated_paths) {
    const range = idx.pathRanges.get(d.path);
    if (!range) continue;
    const slice = lines.slice(range.start, range.end);
    const updated = [];
    for (let i = 0; i < slice.length; i++) {
      const l = slice[i];
      updated.push(l);
      const mm = l.match(/^\s{4}([a-z]+):\s*$/);
      if (mm && HTTP_METHODS.has(mm[1])) {
        // 仅在尚未声明 deprecated: true 时插入
        const lookahead = slice.slice(i + 1, i + 10).join('\n');
        if (!/^\s{6}deprecated:\s*true/m.test(lookahead)) {
          updated.push('      deprecated: true');
          if (d.replacement) {
            updated.push(`      x-ql-replaced-by: '${d.replacement}'`);
          }
        }
      } else if (d.replacement && /^\s{6}summary:\s*/.test(l) && !l.includes('[已替换]')) {
        updated[updated.length - 1] = `${l} [已替换 → ${d.replacement}]`;
      }
    }
    edits.push({ start: range.start, end: range.end, replacement: updated });
  }

  edits.sort((a, b) => b.start - a.start);
  for (const e of edits) {
    lines.splice(e.start, e.end - e.start, ...e.replacement);
  }

  // 3. 重新索引并在 paths 末尾追加 added_paths,在 schemas 末尾追加 added_schemas
  let mergedText = lines.join('\n');
  if (delta.added_paths.size > 0) {
    const idx2 = indexMainOpenApi(mergedText);
    const insertLines = [''];
    for (const block of delta.added_paths.values()) {
      insertLines.push(...block.split(/\r?\n/), '');
    }
    const pos = idx2.pathsStart >= 0 ? idx2.pathsEnd : idx2.lines.length;
    idx2.lines.splice(pos, 0, ...insertLines);
    mergedText = idx2.lines.join('\n');
  }

  if (delta.added_schemas.size > 0) {
    const idx3 = indexMainOpenApi(mergedText);
    const toInsert = [];
    for (const [name, block] of delta.added_schemas.entries()) {
      if (idx3.existingSchemas.has(name)) {
        warnings.push(`Schema ${name} 已存在,已跳过重复写入`);
        continue;
      }
      toInsert.push('', ...block.split(/\r?\n/));
    }
    if (toInsert.length > 0) {
      if (idx3.schemasStart >= 0) {
        idx3.lines.splice(idx3.schemasEnd, 0, ...toInsert, '');
      } else {
        idx3.lines.push('', 'components:', '  schemas:', ...toInsert, '');
      }
      mergedText = idx3.lines.join('\n');
    }
  }

  if (!dryRun) {
    // 保留归档前主契约备份于变更包内,随后原子移入 changes/archive/<changeId>
    writeFileSync(join(changeDir, 'openapi.before-archive.yaml'), mainRaw, 'utf8');
    writeFileSync(openapiPath, mergedText.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n', 'utf8');

    const metaPath = join(changeDir, 'meta.json');
    let meta = { id: changeId };
    if (existsSync(metaPath)) {
      try { meta = JSON.parse(readFileSync(metaPath, 'utf8')); } catch { /* 容错 */ }
    }
    meta.status = 'archived';
    meta.archived_at = new Date().toISOString();
    meta.version_transition = `${oldVersion} -> ${newVersion}`;
    writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', 'utf8');

    const archiveRoot = join(planningDir, 'changes', 'archive');
    mkdirSync(archiveRoot, { recursive: true });
    renameSync(changeDir, join(archiveRoot, changeId));
  }

  return {
    action: 'archive',
    change_id: changeId,
    status: dryRun ? (selfEntry?.status || 'draft') : 'archived',
    dry_run: dryRun,
    version_transition: `${oldVersion} -> ${newVersion}`,
    conflicts,
    warnings,
    archived_path: dryRun ? null : join(planningDir, 'changes', 'archive', changeId),
  };
}

/** 端到端临时目录自测(--self-test) */
function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ql-change-delta-test-'));
  const failures = [];
  const assert = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  try {
    mkdirSync(join(sandbox, '.qiling', 'planning', 'context'), { recursive: true });
    const openapiPath = join(sandbox, '.qiling', 'planning', 'context', 'openapi.yaml');
    writeFileSync(openapiPath, `openapi: 3.1.0
info:
  title: 增量测试项目
  version: 0.4.0
paths:
  /users:
    get:
      summary: 列出用户
      responses:
        '200':
          description: OK
  /legacy/v1:
    post:
      summary: 旧接口
      responses:
        '200':
          description: OK
components:
  schemas:
    User:
      type: object
      properties:
        id: { type: string }
`, 'utf8');

    // 1. 创建两个并行变更(add + replace)
    const c1 = createChange({ root: sandbox, slug: 'coupons', type: 'add', title: '新增优惠券', at: 'chapter-03' });
    const c2 = createChange({ root: sandbox, slug: 'v2-api', type: 'replace', title: '替换旧接口', strategy: 'deprecated' });
    assert(c1.change_id === 'add-001-coupons', `期望 add-001-coupons,实际 ${c1.change_id}`);
    assert(c2.change_id === 'replace-001-v2-api', `期望 replace-001-v2-api,实际 ${c2.change_id}`);

    // 2. 写入 delta.yaml(先故意让两者碰撞 /coupons 检验冲突检测)
    writeFileSync(join(c1.dir, 'delta.yaml'), `version_bump: minor
added_paths:
  /coupons:
    post:
      tags: [coupons]
      summary: 发放优惠券
      responses:
        '201':
          description: Created
added_schemas:
  Coupon:
    type: object
    properties:
      code: { type: string }
`, 'utf8');

    writeFileSync(join(c2.dir, 'delta.yaml'), `version_bump: minor
added_paths:
  /coupons:
    get:
      summary: 冲突路径
deprecated_paths:
  - path: /legacy/v1
    replacement: /v2/exec
`, 'utf8');

    const listedConflict = listChanges({ root: sandbox });
    assert(listedConflict.active_changes.length === 2, '应列出 2 个活跃变更');
    assert(listedConflict.conflicts.length >= 1, '两个变更同碰 /coupons 应检出路径冲突');

    const prevConflict = applyOrPreviewChange({ root: sandbox, changeId: c1.change_id, mode: 'preview' });
    assert(prevConflict.can_archive === false, '存在冲突时 preview.can_archive 应为 false');

    // 3. 解除冲突后预览与归档 c1
    writeFileSync(join(c2.dir, 'delta.yaml'), `version_bump: minor
added_paths:
  /v2/exec:
    post:
      summary: 新版执行接口
      responses:
        '200':
          description: OK
deprecated_paths:
  - path: /legacy/v1
    replacement: /v2/exec
`, 'utf8');

    const prevOk = applyOrPreviewChange({ root: sandbox, changeId: c1.change_id, mode: 'preview' });
    assert(prevOk.can_archive === true, '解除冲突后 c1 应允许归档');
    assert(prevOk.version_transition.includes('0.4.0 -> 0.5.0'), `版本应预览递增为 0.5.0,实际 ${prevOk.version_transition}`);

    // dry-run 不修改磁盘
    const dryRes = applyOrPreviewChange({ root: sandbox, changeId: c1.change_id, mode: 'archive', dryRun: true });
    assert(dryRes.dry_run === true && existsSync(c1.dir), 'dry-run 不应移动目录');
    assert(!readFileSync(openapiPath, 'utf8').includes('/coupons'), 'dry-run 不应改写主 openapi.yaml');

    // 正式归档 c1
    const arch1 = applyOrPreviewChange({ root: sandbox, changeId: c1.change_id, mode: 'archive' });
    const after1 = readFileSync(openapiPath, 'utf8');
    assert(arch1.status === 'archived' && !existsSync(c1.dir) && existsSync(arch1.archived_path), '归档后应移入 changes/archive/');
    assert(after1.includes('version: 0.5.0'), '归档 c1 后主契约版本应为 0.5.0');
    assert(after1.includes('/coupons:') && after1.includes('Coupon:'), '归档 c1 后应写入新增路径与 Schema');

    // 正式归档 c2(带 deprecated 过渡)
    const arch2 = applyOrPreviewChange({ root: sandbox, changeId: c2.change_id, mode: 'archive' });
    const after2 = readFileSync(openapiPath, 'utf8');
    assert(after2.includes('version: 0.6.0'), '归档 c2 后主契约版本应为 0.6.0');
    assert(after2.includes('/v2/exec:') && after2.includes('deprecated: true') && after2.includes('/v2/exec'), '归档 c2 应写入新路径并把 /legacy/v1 标 deprecated');

    // 再测 remove 策略强制 major bump
    const c3 = createChange({ root: sandbox, slug: 'drop-legacy', type: 'replace', strategy: 'remove' });
    writeFileSync(join(c3.dir, 'delta.yaml'), `version_bump: minor
removed_paths:
  - path: /legacy/v1
    reason: 过渡期结束彻底移除
`, 'utf8');
    const arch3 = applyOrPreviewChange({ root: sandbox, changeId: c3.change_id, mode: 'archive' });
    const after3 = readFileSync(openapiPath, 'utf8');
    assert(arch3.version_transition === '0.6.0 -> 1.0.0', `removed_paths 必须强制 major bump,实际 ${arch3.version_transition}`);
    assert(!after3.includes('/legacy/v1:'), 'removed_paths 应从主契约移除 /legacy/v1');

    const finalList = listChanges({ root: sandbox, includeArchived: true });
    assert(finalList.active_changes.length === 0 && finalList.archived_changes.length === 3, '全部归档后活跃=0、已归档=3');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    console.log('✅ scripts/change-delta.mjs 自测全部通过(16 项断言)');
    process.exit(0);
  } else {
    console.error('❌ scripts/change-delta.mjs 自测失败:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

function parseCliArgs(argv) {
  const opts = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--all') opts.includeArchived = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
    else if (a === '--type' && argv[i + 1]) opts.type = argv[++i];
    else if (a === '--title' && argv[i + 1]) opts.title = argv[++i];
    else if (a === '--strategy' && argv[i + 1]) opts.strategy = argv[++i];
    else if (a === '--at' && argv[i + 1]) opts.at = argv[++i];
    else if (a === '-h' || a === '--help') opts.help = true;
    else if (!a.startsWith('-')) opts.positional.push(a);
  }
  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help || (!opts.selfTest && opts.positional.length === 0)) {
    console.log([
      '用法:',
      '  node scripts/change-delta.mjs create <slug> --type add|replace [--title "..."] [--strategy deprecated|remove] [--at <章节>] [--root <dir>] [--json]',
      '  node scripts/change-delta.mjs list [--all] [--root <dir>] [--json]',
      '  node scripts/change-delta.mjs preview <change-id> [--root <dir>] [--json]',
      '  node scripts/change-delta.mjs archive <change-id> [--dry-run] [--force] [--root <dir>] [--json]',
      '  node scripts/change-delta.mjs --self-test',
    ].join('\n'));
    process.exit(0);
  }
  if (opts.selfTest) runSelfTest();

  const [cmd, target] = opts.positional;
  try {
    let result;
    if (cmd === 'create') {
      if (!target) throw new Error('create 需要提供 <slug>');
      result = createChange({ root: opts.root, slug: target, type: opts.type, title: opts.title, strategy: opts.strategy, at: opts.at });
    } else if (cmd === 'list') {
      result = listChanges({ root: opts.root, includeArchived: opts.includeArchived });
    } else if (cmd === 'preview') {
      if (!target) throw new Error('preview 需要提供 <change-id>');
      result = applyOrPreviewChange({ root: opts.root, changeId: target, mode: 'preview' });
    } else if (cmd === 'archive') {
      if (!target) throw new Error('archive 需要提供 <change-id>');
      result = applyOrPreviewChange({ root: opts.root, changeId: target, mode: 'archive', dryRun: opts.dryRun, force: opts.force });
    } else {
      throw new Error(`未知子命令: ${cmd}(仅支持 create / list / preview / archive)`);
    }

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (cmd === 'create') {
      console.log(`✅ 增量变更草案已创建: ${result.change_id}`);
      console.log(`   目录: ${result.dir}`);
    } else if (cmd === 'list') {
      console.log(`📦 在途增量变更: ${result.active_changes.length} 个${opts.includeArchived ? ` | 已归档: ${result.archived_changes.length} 个` : ''}`);
      for (const ch of result.active_changes) {
        console.log(`   - ${ch.id} [${ch.type}/${ch.status}] +${ch.counts.added} ~${ch.counts.modified} dep:${ch.counts.deprecated} -${ch.counts.removed}`);
      }
      if (result.conflicts.length > 0) {
        console.log('   ⚠️ 检测到跨变更路径冲突:');
        for (const c of result.conflicts) console.log(`     - ${c}`);
      }
    } else if (cmd === 'preview') {
      console.log(`🔍 增量预览 ${result.change_id}: 版本 ${result.version_transition} | 可归档=${result.can_archive}`);
      if (result.errors.length > 0) for (const e of result.errors) console.log(`   ❌ ${e}`);
      if (result.conflicts.length > 0) for (const c of result.conflicts) console.log(`   ⚠️ 冲突: ${c}`);
    } else if (cmd === 'archive') {
      console.log(`✅ 增量变更${result.dry_run ? '(dry-run 预览)' : '已归并并归档'}: ${result.change_id} (${result.version_transition})`);
    }
    process.exit(0);
  } catch (err) {
    console.error(`❌ change-delta 执行失败: ${err.message}`);
    process.exit(1);
  }
}
