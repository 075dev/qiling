#!/usr/bin/env node
/**
 * 器灵构建前确定性预编译脚本(add-005,决策 D14)。
 *
 * 目标:把 ql-build 开工前耗时最长的"通读大契约 → 推导依赖 → 共享接口分析 →
 * Kahn 波次划分 → 手写任务卡 → 全仓找存量文件"全部下沉为百毫秒级确定性脚本。
 *
 * 严格零 npm 运行时依赖(仅使用 node: 内置模块),符合宪法技术栈红线。
 *
 * 输入(从 <root>/.qiling/planning/ 读取):
 *   - context/openapi.yaml        API 契约(必需)
 *   - context/event-flow.md       事件流程图与事件消息契约(可选)
 *   - context/decisions.md        决策轨迹(可选,用于基线判定与按任务注入相关 D-N)
 *   - context/constitution.md     项目宪法(可选,提取 MUST 红线摘要)
 *   - config.json                 工作流配置(可选,缺省回退插件默认配置)
 *   - STATE.md                    项目状态(可选,辅助判定实现基线)
 *   - <root>/.qiling/scan/manifest.json  跨语言扫描清单(可选,提供 file:line 源码锚点)
 *   - <root>/package.json         自动探测 test/typecheck/lint/build/validate 验证命令
 *
 * 产出(写入 <out>,默认 <root>/.qiling/planning/build):
 *   - plan.json                   波次规划、覆盖矩阵、共享接口、批处理建议与验证命令
 *   - briefs/<task-id>.md         每个任务的自包含极简切片(worker 只需 Read 这 1 个文件)
 *
 * 用法:
 *   node scripts/build-prep.mjs [--root <dir>] [--out <dir>] [--max-concurrent <N>]
 *                               [--single-pass] [--include-deprecated] [--json]
 *   node scripts/build-prep.mjs --self-test
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, mkdtempSync, readdirSync } from 'node:fs';
import { join, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const HTTP_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch', 'options', 'head']);
const HEAVY_SIGNAL_RE = /(auth|login|oauth|jwt|token|secret|password|payment|billing|crypto|security|permission|rbac|schema|migration|middleware|concurrency|lock|admin)/i;
const VALIDATION_SCRIPT_KEYS = ['test', 'typecheck', 'tsc', 'lint', 'build', 'validate'];

/**
 * 失败分类器(D16,借鉴 GSDCore agent.classify-failure):
 * 将运行日志归类为 quota_exceeded / dispatch_unavailable / merge_conflict / code_failure,
 * 避免 429 限流/配额耗尽时消耗重试次数。
 */
export function classifyFailure(text) {
  const raw = String(text || '');
  if (/\b429\b|rate[\s_-]?limit|too many requests|usage[\s_-]?limit|RESOURCE_EXHAUSTED|quota[\s_-]?exceeded/i.test(raw)) {
    return {
      category: 'quota_exceeded',
      retryable_now: false,
      action: '命中模型限流或配额上限,禁止立即盲目重试;请等待配额重置后断点续跑',
    };
  }
  if (/DISPATCH_CHANNEL_UNAVAILABLE/i.test(raw)) {
    return {
      category: 'dispatch_unavailable',
      retryable_now: false,
      action: '当前上下文无 worker 子代理通道,切换内联模式或更换宿主(禁止降级外部 CLI)',
    };
  }
  if (/CONFLICT \(content\)|Automatic merge failed|fix conflicts and then commit/i.test(raw)) {
    return {
      category: 'merge_conflict',
      retryable_now: false,
      action: '波次合并冲突,需人工或定向冲突解决后继续',
    };
  }
  return {
    category: 'code_failure',
    retryable_now: true,
    action: '代码/测试失败,由单个 Fixer 定位根因后最小修复并重跑验证',
  };
}

function runGitSafe(root, args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch {
    return null;
  }
}

/**
 * 安全续跑门(Safe Resume Gate,D16,借鉴 GSDCore):
 * 比对近期 git log 中的任务提交与 .qiling/planning/build/waves/ 单端点报告及 progress.md,
 * 若某活跃任务已有生产提交但无对应完成报告/PASS 台账,立刻标记防重复派发。
 */
export function checkSafeResumeGate(root, outDir, activeTasks) {
  const anomalies = [];
  const logOut = runGitSafe(root, ['log', '--oneline', '-50']);
  if (!logOut) return anomalies;

  const logLines = logOut.split(/\r?\n/).filter(Boolean);
  const wavesDir = join(outDir, 'waves');
  const existingReports = existsSync(wavesDir) ? readdirSync(wavesDir) : [];
  const ledgerRaw = readSafe(join(outDir, 'progress.md')) || '';

  for (const task of activeTasks) {
    const tokens = [task.id];
    if (task.kind === 'endpoint') {
      tokens.push(`${task.method.toLowerCase()} ${task.path}`.toLowerCase());
      tokens.push(task.path.toLowerCase());
    } else if (task.eventName) {
      tokens.push(task.eventName.toLowerCase());
    }

    const matchedCommits = logLines.filter((line) => {
      const low = line.toLowerCase();
      return /^([a-f0-9]+)\s+(feat|fix)\(/i.test(low) && tokens.some((tk) => low.includes(tk));
    });
    if (matchedCommits.length === 0) continue;

    const hasReport = existingReports.some((f) => f.toLowerCase().includes(task.id.toLowerCase()));
    const hasLedgerPass = new RegExp(`${task.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]{0,80}status:PASS`, 'i').test(ledgerRaw);

    if (!hasReport && !hasLedgerPass) {
      anomalies.push({
        task_id: task.id,
        commits: matchedCommits.slice(0, 3),
        reason: '检测到近期 git 提交已实现该任务,但缺少波次报告或 progress.md PASS 记录(可能来自崩溃/压缩中断),派发前请先核对避免重复劳动',
      });
    }
  }
  return anomalies;
}

/**
 * 孤儿 Worktree 检测与自动清扫(D16,借鉴 GSDCore worktree.reap-orphans):
 * 检测 .git/ql/worktrees/ 下残留目录或 git worktree list 中 prunable/locked 条目。
 */
export function inspectOrphanWorktrees(root, { reap = false } = {}) {
  const orphans = [];
  const reaped = [];
  const qlWtDir = join(root, '.git', 'ql', 'worktrees');
  if (existsSync(qlWtDir)) {
    try {
      for (const name of readdirSync(qlWtDir)) {
        const full = join(qlWtDir, name);
        orphans.push({ path: full, source: '.git/ql/worktrees' });
        if (reap) {
          runGitSafe(root, ['worktree', 'remove', '--force', full]);
          try { rmSync(full, { recursive: true, force: true }); } catch { /* 忽略 */ }
          reaped.push(full);
        }
      }
    } catch { /* 忽略 */ }
  }

  const porcelain = runGitSafe(root, ['worktree', 'list', '--porcelain']);
  if (porcelain) {
    let curPath = null;
    for (const line of porcelain.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) curPath = line.slice(9).trim();
      else if (curPath && (line.startsWith('prunable') || line.startsWith('locked'))) {
        if (!orphans.some((o) => o.path === curPath)) {
          orphans.push({ path: curPath, source: line.split(' ')[0] });
        }
      }
    }
  }

  if (reap) {
    runGitSafe(root, ['worktree', 'prune']);
  }

  return { orphans, reaped };
}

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

/** 将路径与动词转为文件安全的任务 ID */
function makeTaskId(method, apiPath) {
  const cleaned = apiPath
    .replace(/^\/+/, '')
    .replace(/\{([^}]+)\}/g, 'by-$1')
    .replace(/:([A-Za-z0-9_]+)/g, 'by-$1')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${method.toLowerCase()}-${cleaned || 'root'}`;
}

function makeEventTaskId(eventName) {
  const cleaned = eventName
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `event-${cleaned || 'unnamed'}`;
}

/** 剥离 YAML 键或标量两侧的成对引号 */
function unquote(str) {
  const s = str.trim();
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1);
  }
  return s;
}

/** 计算行的前导空格数(制表符按 2 空格折算) */
function indentOf(line) {
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ') count++;
    else if (line[i] === '\t') count += 2;
    else break;
  }
  return count;
}

/** 从一段 YAML 文本中提取所有指向 #/components/schemas/<Name> 的引用 */
function extractSchemaRefs(yamlText) {
  const refs = new Set();
  for (const m of yamlText.matchAll(/#\/components\/schemas\/([A-Za-z0-9_.-]+)/g)) {
    refs.add(m[1]);
  }
  return [...refs];
}

/**
 * 零依赖 OpenAPI 3.1 轻量解析器。
 * 提取 info、paths 下的操作切片及 components.schemas 切片,
 * 保留原始 YAML 文本用于无损下发给单任务 brief。
 */
export function parseOpenApi(raw) {
  const lines = raw.split(/\r?\n/);
  const result = {
    title: null,
    version: null,
    endpoints: [],
    schemas: new Map(),
  };

  let topSection = null;
  let inComponentsSchemas = false;
  let currentPath = null;
  let currentMethod = null;
  let currentOpLines = [];
  let currentSchemaName = null;
  let currentSchemaLines = [];

  const flushOperation = () => {
    if (!currentPath || !currentMethod) return;
    const rawYaml = currentOpLines.join('\n').trimEnd();
    const summaryMatch = rawYaml.match(/^\s{6}summary:\s*(.+)$/m);
    const opIdMatch = rawYaml.match(/^\s{6}operationId:\s*(.+)$/m);
    const deprecated = /^\s{6}deprecated:\s*true\b/m.test(rawYaml);

    // 解析 tags(兼容行内 [a, b] 与多行列表)
    const tags = [];
    const inlineTags = rawYaml.match(/^\s{6}tags:\s*\[([^\]]*)\]/m);
    if (inlineTags) {
      for (const item of inlineTags[1].split(',')) {
        const cleaned = unquote(item);
        if (cleaned) tags.push(cleaned);
      }
    } else {
      const tagBlock = rawYaml.match(/^\s{6}tags:\s*\n((?:\s{8}-\s*.+\n?)+)/m);
      if (tagBlock) {
        for (const m of tagBlock[1].matchAll(/^\s{8}-\s*(.+)$/gm)) {
          const cleaned = unquote(m[1]);
          if (cleaned) tags.push(cleaned);
        }
      }
    }

    const schemaRefs = extractSchemaRefs(rawYaml);
    const summary = summaryMatch ? unquote(summaryMatch[1]) : '';
    const operationId = opIdMatch ? unquote(opIdMatch[1]) : makeTaskId(currentMethod, currentPath);

    result.endpoints.push({
      id: makeTaskId(currentMethod, currentPath),
      kind: 'endpoint',
      method: currentMethod.toUpperCase(),
      path: currentPath,
      operationId,
      summary,
      tags,
      deprecated,
      schemaRefs,
      rawYaml,
    });

    currentMethod = null;
    currentOpLines = [];
  };

  const flushSchema = () => {
    if (!currentSchemaName) return;
    const rawYaml = currentSchemaLines.join('\n').trimEnd();
    result.schemas.set(currentSchemaName, {
      name: currentSchemaName,
      rawYaml,
      refs: extractSchemaRefs(rawYaml).filter((r) => r !== currentSchemaName),
    });
    currentSchemaName = null;
    currentSchemaLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      if (currentMethod) currentOpLines.push(line);
      else if (currentSchemaName) currentSchemaLines.push(line);
      continue;
    }

    const indent = indentOf(line);

    // 顶层段落切换(indent === 0)
    if (indent === 0) {
      flushOperation();
      flushSchema();
      currentPath = null;
      inComponentsSchemas = false;
      const secMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      topSection = secMatch ? secMatch[1] : null;
      continue;
    }

    if (topSection === 'info' && indent === 2) {
      const kv = line.match(/^\s{2}(title|version):\s*(.+)$/);
      if (kv) {
        result[kv[1]] = unquote(kv[2]);
      }
      continue;
    }

    if (topSection === 'paths') {
      if (indent === 2) {
        flushOperation();
        const pathMatch = line.match(/^\s{2}(['"]?\/[^:'"]*['"]?):\s*(?:#.*)?$/);
        currentPath = pathMatch ? unquote(pathMatch[1]) : null;
        continue;
      }
      if (indent === 4 && currentPath) {
        const methodMatch = line.match(/^\s{4}([a-z]+):\s*(?:#.*)?$/);
        if (methodMatch && HTTP_METHODS.has(methodMatch[1])) {
          flushOperation();
          currentMethod = methodMatch[1];
          currentOpLines = [`  ${currentPath}:`, line];
          continue;
        }
        // paths 级别非动词键(例如 parameters / summary),结束上一个方法采集
        flushOperation();
        continue;
      }
      if (currentMethod && indent >= 6) {
        currentOpLines.push(line);
      }
      continue;
    }

    if (topSection === 'components') {
      if (indent === 2) {
        flushSchema();
        inComponentsSchemas = /^\s{2}schemas:\s*(?:#.*)?$/.test(line);
        continue;
      }
      if (inComponentsSchemas) {
        if (indent === 4) {
          flushSchema();
          const scMatch = line.match(/^\s{4}(['"]?[A-Za-z0-9_.-]+['"]?):\s*(?:#.*)?$/);
          if (scMatch) {
            currentSchemaName = unquote(scMatch[1]);
            currentSchemaLines = [line];
          }
          continue;
        }
        if (currentSchemaName && indent >= 6) {
          currentSchemaLines.push(line);
        }
      }
    }
  }

  flushOperation();
  flushSchema();
  return result;
}

/** 递归收集一个任务依赖的全部 Schema 闭包(防循环引用) */
function collectSchemaClosure(seedNames, schemasMap) {
  const visited = [];
  const seen = new Set();
  const queue = [...seedNames];
  while (queue.length > 0) {
    const name = queue.shift();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const entry = schemasMap.get(name);
    if (entry) {
      visited.push(entry);
      for (const dep of entry.refs) {
        if (!seen.has(dep)) queue.push(dep);
      }
    }
  }
  return visited;
}

/** 从 event-flow.md 提取事件消息契约表 */
export function parseEvents(eventFlowRaw) {
  if (!eventFlowRaw) return [];
  const events = [];
  const sectionMatch = eventFlowRaw.match(/##\s*事件消息契约[\s\S]*?(?=\n##\s|$)/);
  if (!sectionMatch) return [];

  for (const line of sectionMatch[0].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cols = trimmed
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length < 4) continue;
    if (/^[-:\s]+$/.test(cols[0]) || cols[0] === '事件') continue;
    const rawName = cols[0].replace(/`/g, '').trim();
    if (!rawName) continue;
    events.push({
      id: makeEventTaskId(rawName),
      kind: 'event',
      eventName: rawName,
      trigger: cols[1],
      payload: cols[2],
      consumer: cols[3],
      summary: `${rawName}（写入时机：${cols[1]}）`,
      tags: ['events'],
      deprecated: false,
      schemaRefs: [],
    });
  }
  return events;
}

/** 从 decisions.md 解析全部 active 决策行 */
export function parseDecisions(decisionsRaw) {
  if (!decisionsRaw) return [];
  const items = [];
  for (const line of decisionsRaw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cols = trimmed
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length < 6) continue;
    if (!/^D\d+\b/.test(cols[0])) continue;
    const status = (cols[5] || '').toLowerCase();
    if (!status.startsWith('active')) continue;
    items.push({
      id: cols[0],
      decision: cols[1],
      reason: cols[2],
      tradeoff: cols[4] || '',
      status: cols[5],
      date: cols[6] || '',
    });
  }
  return items;
}

/** 从 constitution.md 提取 MUST 红线标题清单 */
function parseConstitutionMusts(constitutionRaw) {
  if (!constitutionRaw) return [];
  const rules = [];
  for (const m of constitutionRaw.matchAll(/^###\s+(C\d+[^\n]*\(MUST\)[^\n]*)$/gm)) {
    rules.push(m[1].trim());
  }
  return rules;
}

/** 判断实现基线(brownfield vs greenfield) */
function detectBaseline(decisions, stateRaw) {
  if (stateRaw && /implementation_baseline:\s*brownfield/i.test(stateRaw)) {
    return 'brownfield';
  }
  for (const d of decisions) {
    if (/(brownfield|spec-as-is|棕地|存量实现)/i.test(`${d.decision} ${d.reason}`)) {
      return 'brownfield';
    }
  }
  return 'greenfield';
}

/** 从 package.json scripts 自动探测验证命令(遵循宪法 C5 口径) */
function detectValidationScripts(pkg) {
  if (!pkg || !pkg.scripts || typeof pkg.scripts !== 'object') return [];
  const found = [];
  for (const key of VALIDATION_SCRIPT_KEYS) {
    if (typeof pkg.scripts[key] === 'string' && pkg.scripts[key].trim()) {
      found.push({
        name: key,
        command: key === 'test' ? 'npm test' : `npm run ${key}`,
        raw: pkg.scripts[key].trim(),
      });
    }
  }
  return found;
}

/** 为单个任务挑选最相关的决策条目(最多 4 条,避免整本决策账本灌进 worker) */
function matchDecisionsForTask(task, decisions) {
  if (!decisions.length) return [];
  const tokens = new Set();
  const addTokens = (text) => {
    if (!text) return;
    for (const part of String(text).toLowerCase().split(/[^a-z0-9\u4e00-\u9fa5_-]+/)) {
      if (part.length >= 2) tokens.add(part);
    }
  };
  addTokens(task.path || task.eventName);
  addTokens(task.summary);
  for (const t of task.tags || []) addTokens(t);
  for (const s of task.schemaRefs || []) addTokens(s);

  const scored = [];
  for (const d of decisions) {
    const haystack = `${d.decision} ${d.reason}`.toLowerCase();
    let score = 0;
    // 棕地 / 错误模型 / 全局约定给基础加权
    if (/(brownfield|spec-as-is|棕地|错误模型|全局|所有端点|全部)/.test(haystack)) {
      score += 1;
    }
    for (const tok of tokens) {
      if (tok.length >= 3 && haystack.includes(tok)) {
        score += 3;
      }
    }
    if (score > 0) scored.push({ d, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((x) => x.d);
}

/** 从 .qiling/scan/manifest.json 匹配存量源码 file:line 锚点 */
function matchManifestAnchors(task, manifest) {
  if (!manifest || typeof manifest !== 'object') return [];
  const anchors = [];
  const needles = [];
  if (task.path) {
    const segs = task.path
      .toLowerCase()
      .split('/')
      .filter((s) => s && !s.startsWith('{') && !s.startsWith(':'));
    needles.push(...segs);
  }
  if (task.eventName) needles.push(task.eventName.toLowerCase());
  for (const tag of task.tags || []) needles.push(tag.toLowerCase());
  const uniqueNeedles = [...new Set(needles.filter((n) => n.length >= 2))];
  if (!uniqueNeedles.length) return [];

  const collectFromList = (list, labelKey) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const hay = JSON.stringify(item).toLowerCase();
      let hits = 0;
      for (const n of uniqueNeedles) {
        if (hay.includes(n)) hits++;
      }
      if (hits === 0) continue;

      const label = item[labelKey] || item.name || item.id || item.path || '';
      const evs = [];
      if (item.file) evs.push(item.line ? `${item.file}:${item.line}` : item.file);
      if (Array.isArray(item.evidence)) {
        for (const e of item.evidence) {
          if (typeof e === 'string') evs.push(e);
          else if (e && e.file) evs.push(e.line ? `${e.file}:${e.line}` : e.file);
        }
      }
      if (Array.isArray(item.files)) {
        for (const f of item.files) {
          if (typeof f === 'string') evs.push(f);
          else if (f && f.path) evs.push(f.path);
        }
      }
      for (const loc of evs) {
        anchors.push({ loc, label, score: hits });
      }
    }
  };

  collectFromList(manifest.apis, 'endpoint');
  collectFromList(manifest.features, 'name');
  collectFromList(manifest.modules, 'name');

  const dedup = new Map();
  for (const a of anchors) {
    const prev = dedup.get(a.loc);
    if (!prev || a.score > prev.score) dedup.set(a.loc, a);
  }
  return [...dedup.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

/** 推导任务间依赖、共享依赖面与 Kahn 波次划分 */
export function buildDependencyWaves(tasks, maxConcurrent = 5) {
  const activeTasks = tasks.filter((t) => !t.deprecated);
  const byId = new Map(activeTasks.map((t) => [t.id, t]));
  const deps = new Map(activeTasks.map((t) => [t.id, new Set()]));

  // 1. 建立路径前缀映射(优先 POST 创建端点,其次 GET 集合端点)
  const collectionProducerByPrefix = new Map();
  for (const t of activeTasks) {
    if (t.kind !== 'endpoint') continue;
    const isParamPath = /[\{:]/.test(t.path);
    if (isParamPath) continue;
    const existing = collectionProducerByPrefix.get(t.path);
    if (!existing || (t.method === 'POST' && existing.method !== 'POST')) {
      collectionProducerByPrefix.set(t.path, t);
    }
  }

  // 2. 建立 Schema 主生产者映射(Schema 名称与路径末段单复数近似匹配)
  const schemaProducer = new Map();
  for (const t of activeTasks) {
    if (t.kind !== 'endpoint') continue;
    const segments = t.path
      .toLowerCase()
      .split('/')
      .filter((s) => s && !s.startsWith('{') && !s.startsWith(':'));
    const lastSeg = segments[segments.length - 1] || '';
    const singular = lastSeg.replace(/s$/, '');
    for (const sc of t.schemaRefs || []) {
      const scLower = sc.toLowerCase();
      if (scLower === lastSeg || scLower === singular) {
        const cur = schemaProducer.get(sc);
        if (!cur || (t.method === 'POST' && cur.method !== 'POST')) {
          schemaProducer.set(sc, t);
        }
      }
    }
  }

  // 3. 推导每条任务的依赖边
  for (const t of activeTasks) {
    if (t.kind === 'endpoint') {
      // 规则 A:路径前缀依赖(/orders/{id} → /orders)
      const parts = t.path.split('/').filter(Boolean);
      for (let len = parts.length - 1; len >= 1; len--) {
        const prefix = '/' + parts.slice(0, len).join('/');
        const parent = collectionProducerByPrefix.get(prefix);
        if (parent && parent.id !== t.id) {
          deps.get(t.id).add(parent.id);
          break;
        }
      }

      // 规则 B:Schema 引用依赖(避免创建同路径环)
      for (const sc of t.schemaRefs || []) {
        const prod = schemaProducer.get(sc);
        if (prod && prod.id !== t.id && prod.path !== t.path) {
          deps.get(t.id).add(prod.id);
        }
      }
    } else if (t.kind === 'event') {
      // 规则 C:事件任务依赖消费方/触发方匹配的端点(弱匹配,不造环)
      const eventText = `${t.trigger} ${t.payload}`.toLowerCase();
      for (const ep of activeTasks) {
        if (ep.kind !== 'endpoint') continue;
        const epKey = ep.path.toLowerCase();
        if (epKey.length > 2 && eventText.includes(epKey)) {
          deps.get(t.id).add(ep.id);
        }
      }
    }
  }

  // 4. 共享依赖面分析:被 ≥ 2 个活跃任务引用的 Schema
  const schemaConsumers = new Map();
  for (const t of activeTasks) {
    for (const sc of t.schemaRefs || []) {
      if (!schemaConsumers.has(sc)) schemaConsumers.set(sc, []);
      schemaConsumers.get(sc).push(t.id);
    }
  }
  const sharedInterfaces = [...schemaConsumers.entries()]
    .filter(([, consumers]) => consumers.length >= 2)
    .map(([name, consumers]) => ({ name, consumer_count: consumers.length, consumers }))
    .sort((a, b) => b.consumer_count - a.consumer_count);

  // 5. Kahn 拓扑排序 + max_concurrent 切波 + 环依赖保护
  const remaining = new Set(activeTasks.map((t) => t.id));
  const completed = new Set();
  const waves = [];
  const cycleWarnings = [];
  const limit = Math.max(1, Number(maxConcurrent) || 5);

  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter((id) => {
        for (const depId of deps.get(id)) {
          if (byId.has(depId) && !completed.has(depId)) return false;
        }
        return true;
      })
      .sort();

    let batchPool;
    if (ready.length > 0) {
      batchPool = ready;
    } else {
      // 检测到环依赖:破环并记录告警,按字典序取剩余任务避免死循环
      const cycleIds = [...remaining].sort();
      cycleWarnings.push(`检测到依赖环(${cycleIds.join(' ↔ ')}),已自动破环并按序排波`);
      batchPool = [cycleIds[0]];
    }

    for (let i = 0; i < batchPool.length; i += limit) {
      const slice = batchPool.slice(i, i + limit);
      waves.push({
        wave: waves.length + 1,
        parallel: slice.length > 1,
        tasks: slice,
      });
      for (const id of slice) {
        remaining.delete(id);
        completed.add(id);
      }
    }
  }

  // 6. 标注每个任务的严格度(LIGHT/HEAVY)与同形批处理建议
  const taskMeta = new Map();
  for (const t of activeTasks) {
    const signalText = `${t.path || ''} ${t.eventName || ''} ${t.summary || ''} ${(t.tags || []).join(' ')}`;
    const strictness = HEAVY_SIGNAL_RE.test(signalText) ? 'HEAVY' : 'LIGHT';
    taskMeta.set(t.id, {
      strictness,
      depends_on: [...deps.get(t.id)],
    });
  }

  const batchCandidates = [];
  for (const w of waves) {
    const groups = new Map();
    for (const id of w.tasks) {
      const t = byId.get(id);
      const meta = taskMeta.get(id);
      if (!t || meta.strictness !== 'LIGHT') continue;
      const groupKey = (t.tags && t.tags[0]) || (t.path ? t.path.split('/').filter(Boolean)[0] : 'misc') || 'misc';
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(id);
    }
    for (const [groupKey, ids] of groups.entries()) {
      if (ids.length >= 2) {
        batchCandidates.push({
          wave: w.wave,
          group: groupKey,
          tasks: ids,
          reason: `同波次同分组(${groupKey})的 ${ids.length} 个 LIGHT 任务,建议合并为单张 batch 任务卡以减少冷启动`,
        });
      }
    }
  }

  return { waves, sharedInterfaces, cycleWarnings, taskMeta, batchCandidates };
}

/** 渲染单任务自包含极简切片 briefs/<task-id>.md */
function renderTaskBrief(task, ctx) {
  const lines = [
    '---',
    `task_id: "${task.id}"`,
    `kind: "${task.kind}"`,
    `wave: ${ctx.wave}`,
    `strictness: "${ctx.strictness}"`,
    `baseline: "${ctx.baseline}"`,
    `single_pass: ${ctx.singlePass}`,
    '---',
    '',
    `# 任务切片 · ${task.kind === 'endpoint' ? `${task.method} ${task.path}` : `event:${task.eventName}`}`,
    '',
    '> **Read 预算纪律(D14):** 本文件已预提取本任务所需的全部契约、Schema 闭包、相关决策与存量定位。',
    '> 请直接基于本切片实现，**不要全量 `cat .qiling/planning/context/openapi.yaml`**；探索源码最多 2 轮并行搜索，>200 行文件按 `offset/limit` 局部读。',
    '',
    '## 基本信息',
    `- **摘要：** ${task.summary || '(无)'}`,
    `- **依赖前置任务：** ${ctx.dependsOn.length > 0 ? ctx.dependsOn.join(', ') : '无（可直接并行）'}`,
    `- **实现基线：** \`${ctx.baseline}\`${ctx.baseline === 'brownfield' ? '（存量对齐，禁止 mock 化或重写既有能力）' : '（绿地实现）'}`,
    `- **执行阶段：** ${ctx.singlePass ? '单阶段直接增量实现（跳过独立骨架波次）' : '按工作流阶段执行（skeleton / fill）'}`,
  ];

  if (ctx.sharedInterfacesForTask.length > 0) {
    lines.push(`- **共享接口提示：** 本任务涉及共享 Schema \`${ctx.sharedInterfacesForTask.join('`, `')}\`，请严格对齐公共导出签名，禁止用 \`as unknown as\` 绕行。`);
  }

  lines.push('', '## 契约片段（唯一需求来源）');
  if (task.kind === 'endpoint') {
    lines.push('```yaml', task.rawYaml, '```');
  } else {
    lines.push(
      `- **事件名：** \`${task.eventName}\``,
      `- **写入时机：** ${task.trigger}`,
      `- **Payload：** ${task.payload}`,
      `- **消费方：** ${task.consumer}`,
    );
  }

  if (ctx.schemaClosure.length > 0) {
    lines.push('', '## 引用 Schema 闭包', '```yaml');
    for (const sc of ctx.schemaClosure) {
      lines.push(sc.rawYaml);
    }
    lines.push('```');
  }

  if (ctx.matchedDecisions.length > 0) {
    lines.push('', '## 相关设计决策（来自 decisions.md）');
    for (const d of ctx.matchedDecisions) {
      lines.push(`- **${d.id}：** ${d.decision}（理由：${d.reason}）`);
    }
  }

  if (ctx.manifestAnchors.length > 0) {
    lines.push('', '## 存量源码锚点（来自 .qiling/scan/manifest.json，优先直达）');
    for (const a of ctx.manifestAnchors) {
      lines.push(`- \`${a.loc}\`${a.label ? ` — ${a.label}` : ''}`);
    }
  }

  if (ctx.constitutionMusts.length > 0) {
    lines.push('', '## 宪法 MUST 红线速览');
    for (const rule of ctx.constitutionMusts) {
      lines.push(`- ${rule}`);
    }
  }

  lines.push('', '## 必须执行的验证命令（宪法 C5，探测自 package.json）');
  if (ctx.detectedScripts.length > 0) {
    for (const s of ctx.detectedScripts) {
      lines.push(`- \`${s.command}\`（\`${s.raw}\`）`);
    }
  } else {
    lines.push('- 未检测到 package.json 验证脚本，请按语言生态执行对应测试/类型检查/构建命令并保留输出证据。');
  }

  lines.push('');
  return lines.join('\n');
}

/** 执行预编译主流程 */
export function runBuildPrep(options = {}) {
  const root = toAbsDir(options.root || process.cwd());
  const planningDir = join(root, '.qiling', 'planning');
  const outDir = options.out ? toAbsDir(options.out) : join(planningDir, 'build');
  const briefsDir = join(outDir, 'briefs');

  const openapiPath = join(planningDir, 'context', 'openapi.yaml');
  const openapiRaw = readSafe(openapiPath);
  if (openapiRaw === null) {
    throw new Error(`未找到契约文件: ${openapiPath}（请先执行 /ql-design 产出契约）`);
  }

  const parsed = parseOpenApi(openapiRaw);
  const eventFlowRaw = readSafe(join(planningDir, 'context', 'event-flow.md'));
  const decisionsRaw = readSafe(join(planningDir, 'context', 'decisions.md'));
  const constitutionRaw = readSafe(join(planningDir, 'context', 'constitution.md'));
  const stateRaw = readSafe(join(planningDir, 'STATE.md'));
  const config = readJsonSafe(join(planningDir, 'config.json')) || {};
  const manifest = readJsonSafe(join(root, '.qiling', 'scan', 'manifest.json'));
  const pkg = readJsonSafe(join(root, 'package.json'));

  const events = parseEvents(eventFlowRaw);
  const decisions = parseDecisions(decisionsRaw);
  const constitutionMusts = parseConstitutionMusts(constitutionRaw);
  const baseline = detectBaseline(decisions, stateRaw);
  const detectedScripts = detectValidationScripts(pkg);

  const includeDeprecated = Boolean(options.includeDeprecated);
  const allEndpoints = parsed.endpoints;
  const effectiveEndpoints = includeDeprecated
    ? allEndpoints.map((e) => ({ ...e, deprecated: false }))
    : allEndpoints;
  const allTasks = [...effectiveEndpoints, ...events];

  const maxConcurrent = Number(options.maxConcurrent || config?.parallelization?.max_concurrent || 5);
  const inlineThreshold = config?.parallelization?.inline_threshold !== undefined
    ? Number(config.parallelization.inline_threshold)
    : 3;

  const { waves, sharedInterfaces, cycleWarnings, taskMeta, batchCandidates } = buildDependencyWaves(
    allTasks,
    maxConcurrent,
  );

  const activeTaskCount = allTasks.filter((t) => !t.deprecated).length;
  const dispatchMode = inlineThreshold > 0 && activeTaskCount <= inlineThreshold ? 'inline' : 'orchestrated';
  const singlePass = Boolean(
    options.singlePass
      || config?.build?.skeleton_first === false
      || (baseline === 'brownfield' && config?.build?.brownfield_single_pass !== false),
  );

  // 为任务建立 wave 映射
  const waveOfTask = new Map();
  for (const w of waves) {
    for (const id of w.tasks) waveOfTask.set(id, w.wave);
  }
  const sharedNameSet = new Set(sharedInterfaces.map((s) => s.name));

  // 写出 briefs 目录与单任务切片
  mkdirSync(briefsDir, { recursive: true });
  const briefPaths = {};
  const activeTasks = allTasks.filter((t) => !t.deprecated);
  for (const task of activeTasks) {
    const meta = taskMeta.get(task.id) || { strictness: 'LIGHT', depends_on: [] };
    const schemaClosure = collectSchemaClosure(task.schemaRefs || [], parsed.schemas);
    const matchedDecisions = matchDecisionsForTask(task, decisions);
    const manifestAnchors = matchManifestAnchors(task, manifest);
    const sharedInterfacesForTask = (task.schemaRefs || []).filter((s) => sharedNameSet.has(s));

    const briefContent = renderTaskBrief(task, {
      wave: waveOfTask.get(task.id) || 1,
      strictness: meta.strictness,
      dependsOn: meta.depends_on,
      baseline,
      singlePass,
      schemaClosure,
      matchedDecisions,
      manifestAnchors,
      constitutionMusts,
      detectedScripts,
      sharedInterfacesForTask,
    });

    const briefFile = join(briefsDir, `${task.id}.md`);
    writeFileSync(briefFile, briefContent, 'utf8');
    briefPaths[task.id] = briefFile;
  }

  // 覆盖矩阵(包含 deprecated 留痕,避免静默遗漏)
  const coverageMatrix = allTasks.map((t) => ({
    id: t.id,
    kind: t.kind,
    target: t.kind === 'endpoint' ? `${t.method} ${t.path}` : `event:${t.eventName}`,
    summary: t.summary,
    status: t.deprecated ? 'deprecated_skip' : 'planned',
    wave: t.deprecated ? null : (waveOfTask.get(t.id) || null),
    strictness: t.deprecated ? null : (taskMeta.get(t.id)?.strictness || 'LIGHT'),
    depends_on: t.deprecated ? [] : (taskMeta.get(t.id)?.depends_on || []),
    brief: t.deprecated ? null : briefPaths[t.id],
  }));

  const resumeAnomalies = checkSafeResumeGate(root, outDir, activeTasks);
  const worktreeAudit = inspectOrphanWorktrees(root, { reap: Boolean(options.reapOrphans) });

  const plan = {
    schema_version: '1.1',
    contract_title: parsed.title,
    contract_version: parsed.version,
    baseline,
    single_pass: singlePass,
    dispatch_mode: dispatchMode,
    inline_threshold: inlineThreshold,
    max_concurrent: maxConcurrent,
    review_depth_default: config?.build?.review_depth || 'standard',
    batch_same_shape: config?.build?.batch_same_shape !== false,
    manifest_loaded: Boolean(manifest),
    counts: {
      total_endpoints: allEndpoints.length,
      active_endpoints: allEndpoints.filter((e) => !e.deprecated).length,
      deprecated_endpoints: allEndpoints.filter((e) => e.deprecated).length,
      events: events.length,
      active_tasks: activeTaskCount,
      waves: waves.length,
    },
    shared_interfaces: sharedInterfaces,
    detected_scripts: detectedScripts,
    waves,
    batch_candidates: batchCandidates,
    cycle_warnings: cycleWarnings,
    resume_anomalies: resumeAnomalies,
    orphan_worktrees: worktreeAudit.orphans,
    reaped_worktrees: worktreeAudit.reaped,
    coverage_matrix: coverageMatrix,
  };

  const planPath = join(outDir, 'plan.json');
  writeFileSync(planPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');

  return {
    plan_path: planPath,
    briefs_dir: briefsDir,
    task_count: activeTaskCount,
    wave_count: waves.length,
    dispatch_mode: dispatchMode,
    baseline,
    single_pass: singlePass,
    shared_interfaces: sharedInterfaces.map((s) => s.name),
    detected_scripts: detectedScripts.map((s) => s.command),
    batch_candidates_count: batchCandidates.length,
    cycle_warnings: cycleWarnings,
    resume_anomalies: resumeAnomalies,
    orphan_worktrees_count: worktreeAudit.orphans.length,
    reaped_worktrees_count: worktreeAudit.reaped.length,
  };
}

/** 端到端临时目录自测(--self-test) */
function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ql-build-prep-test-'));
  const failures = [];
  const assert = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  try {
    mkdirSync(join(sandbox, '.qiling', 'planning', 'context'), { recursive: true });
    mkdirSync(join(sandbox, '.qiling', 'scan'), { recursive: true });

    // 模拟 OpenAPI 契约(含依赖关系、共享 Schema、安全路径、deprecated 端点)
    writeFileSync(join(sandbox, '.qiling', 'planning', 'context', 'openapi.yaml'), `openapi: 3.1.0
info:
  title: 测试电商服务
  version: 1.0.0
paths:
  /users:
    post:
      tags: [users]
      summary: 创建用户
      responses:
        '201':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/User' }
  /users/{id}:
    get:
      tags: [users]
      summary: 查询单个用户
      responses:
        '200':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/User' }
  /orders:
    post:
      tags: [orders]
      summary: 创建订单
      responses:
        '201':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Order' }
  /auth/login:
    post:
      tags: [auth]
      summary: 用户鉴权登录
      responses:
        '200':
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Error' }
  /legacy/ping:
    get:
      tags: [legacy]
      deprecated: true
      summary: 已废弃心跳
      responses:
        '200':
          description: OK
components:
  schemas:
    User:
      type: object
      properties:
        id: { type: string }
    Order:
      type: object
      properties:
        id: { type: string }
        user: { $ref: '#/components/schemas/User' }
        err: { $ref: '#/components/schemas/Error' }
    Error:
      type: object
      properties:
        code: { type: string }
`, 'utf8');

    writeFileSync(join(sandbox, '.qiling', 'planning', 'context', 'decisions.md'), `| # | 决策 | 理由 | 否掉 | 代价 | 状态 | 日期 |
|---|---|---|---|---|---|---|
| D1 | 棕地项目 spec-as-is 对齐 | 存量已有实现 | mock 化 | 仅增量 | active | 2026-12-01 |
| D2 | 错误模型统一为 BUSINESS_ERROR | 全部端点错误一致 | 各自返回 | 需封装 | active | 2026-12-01 |
`, 'utf8');

    writeFileSync(join(sandbox, '.qiling', 'planning', 'context', 'constitution.md'), `### C3 交付双门(MUST)
### C5 验证完整性(MUST)
`, 'utf8');

    writeFileSync(join(sandbox, '.qiling', 'scan', 'manifest.json'), JSON.stringify({
      modules: [{ name: 'users', file: 'src/routes/users.ts', line: 12 }],
      apis: [{ endpoint: 'POST /orders', file: 'src/routes/orders.ts', line: 28 }],
    }), 'utf8');

    writeFileSync(join(sandbox, 'package.json'), JSON.stringify({
      name: 'demo',
      scripts: { test: 'node --test', lint: 'eslint .', build: 'tsc' },
    }), 'utf8');

    writeFileSync(join(sandbox, '.qiling', 'planning', 'config.json'), JSON.stringify({
      build: { skeleton_first: true, brownfield_single_pass: true },
      parallelization: { max_concurrent: 2, inline_threshold: 2 },
    }), 'utf8');

    const summary = runBuildPrep({ root: sandbox });
    const plan = JSON.parse(readFileSync(summary.plan_path, 'utf8'));

    assert(summary.task_count === 4, `期望活跃任务数为 4(跳过 deprecated),实际 ${summary.task_count}`);
    assert(plan.counts.deprecated_endpoints === 1, `期望 deprecated 端点数 1,实际 ${plan.counts.deprecated_endpoints}`);
    assert(summary.baseline === 'brownfield', `期望基线判定 brownfield,实际 ${summary.baseline}`);
    assert(summary.single_pass === true, '棕地默认应启用 single_pass');
    assert(summary.dispatch_mode === 'orchestrated', `4 > 2 应为 orchestrated,实际 ${summary.dispatch_mode}`);
    assert(summary.shared_interfaces.includes('User'), 'User 被 2 个端点引用,应识别为共享接口');
    assert(summary.detected_scripts.includes('npm test') && summary.detected_scripts.includes('npm run lint'), '应探测到 test 与 lint 脚本');

    // 校验依赖排序:GET /users/{id} 必须在 POST /users 之后
    const waveOf = new Map();
    for (const w of plan.waves) for (const t of w.tasks) waveOf.set(t, w.wave);
    assert(waveOf.get('get-users-by-id') > waveOf.get('post-users'), 'GET /users/{id} 应排在 POST /users 后续波次');

    // 校验安全路径严格度自动判 HEAVY
    const authCov = plan.coverage_matrix.find((c) => c.id === 'post-auth-login');
    assert(authCov && authCov.strictness === 'HEAVY', 'auth 路径严格度应为 HEAVY');

    // 校验 brief 切片内容:含 Schema 闭包、决策与 manifest 锚点,且不含无关端点
    const orderBrief = readFileSync(join(summary.briefs_dir, 'post-orders.md'), 'utf8');
    assert(orderBrief.includes('Order:') && orderBrief.includes('User:') && orderBrief.includes('Error:'), 'Order brief 应包含递归 Schema 闭包');
    assert(orderBrief.includes('src/routes/orders.ts:28'), 'Order brief 应注入 manifest 存量锚点');
    assert(orderBrief.includes('D2'), 'Order brief 应注入相关决策 D2');
    assert(!orderBrief.includes('/auth/login'), 'Order brief 不应夹带无关端点 /auth/login');

    // 校验 max_concurrent 切波上限
    assert(plan.waves.every((w) => w.tasks.length <= 2), '任意波次任务数不得超过 max_concurrent=2');

    // 校验环依赖破环保护
    const cyclic = buildDependencyWaves([
      { id: 'a', kind: 'endpoint', method: 'POST', path: '/a', schemaRefs: ['B'], tags: [] },
      { id: 'b', kind: 'endpoint', method: 'POST', path: '/b', schemaRefs: ['A'], tags: [] },
    ], 5);
    assert(cyclic.waves.length >= 1 && cyclic.waves.flatMap((w) => w.tasks).length === 2, '环依赖场景不得丢任务或死循环');

    // 校验 429 / 通道断裂 / 合并冲突 / 代码失败 分类器(D16)
    assert(classifyFailure('HTTP 429 Too Many Requests: rate limit reached').category === 'quota_exceeded', '429 应分类为 quota_exceeded');
    assert(classifyFailure('DISPATCH_CHANNEL_UNAVAILABLE: no worker').category === 'dispatch_unavailable', '通道断裂应分类为 dispatch_unavailable');
    assert(classifyFailure('CONFLICT (content): Merge conflict in src/app.js').category === 'merge_conflict', '合并冲突应分类为 merge_conflict');
    assert(classifyFailure('AssertionError: expected 2 to equal 3').category === 'code_failure', '普通断言失败应分类为 code_failure');

    // 校验 Safe Resume Gate(有 git 提交但无报告 → 触发异常告警)
    runGitSafe(sandbox, ['init']);
    runGitSafe(sandbox, ['config', 'user.email', 'test@qiling.dev']);
    runGitSafe(sandbox, ['config', 'user.name', 'QiLing Test']);
    writeFileSync(join(sandbox, 'dummy.txt'), 'ok\n', 'utf8');
    runGitSafe(sandbox, ['add', 'dummy.txt']);
    runGitSafe(sandbox, ['commit', '-m', 'feat(post-users): implement users endpoint']);
    const anomalies = checkSafeResumeGate(sandbox, join(sandbox, '.qiling', 'planning', 'build'), [
      { id: 'post-users', kind: 'endpoint', method: 'POST', path: '/users' },
    ]);
    assert(anomalies.length === 1 && anomalies[0].task_id === 'post-users', 'Safe Resume Gate 应检出已提交但缺报告的任务 post-users');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    console.log('✅ scripts/build-prep.mjs 自测全部通过(20 项断言)');
    process.exit(0);
  } else {
    console.error('❌ scripts/build-prep.mjs 自测失败:');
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
    else if (a === '--single-pass') opts.singlePass = true;
    else if (a === '--include-deprecated') opts.includeDeprecated = true;
    else if (a === '--reap-orphans') opts.reapOrphans = true;
    else if (a === '--classify-error' && argv[i + 1]) opts.classifyError = argv[++i];
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (a === '--max-concurrent' && argv[i + 1]) opts.maxConcurrent = Number(argv[++i]);
    else if (a === '-h' || a === '--help') opts.help = true;
  }
  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('用法: node scripts/build-prep.mjs [--root <dir>] [--out <dir>] [--max-concurrent <N>] [--single-pass] [--include-deprecated] [--reap-orphans] [--classify-error <文本>] [--json] [--self-test]');
    process.exit(0);
  }
  if (opts.selfTest) {
    runSelfTest();
  }
  if (opts.classifyError !== undefined) {
    const classified = classifyFailure(opts.classifyError);
    console.log(JSON.stringify(classified, null, 2));
    process.exit(0);
  }
  try {
    const summary = runBuildPrep(opts);
    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`✅ 构建预编译完成: ${summary.task_count} 个活跃任务 / ${summary.wave_count} 个波次`);
      console.log(`   - 基线: ${summary.baseline} | 单阶段: ${summary.single_pass ? '是' : '否'} | 推荐模式: ${summary.dispatch_mode}`);
      console.log(`   - 规划文件: ${summary.plan_path}`);
      console.log(`   - 任务切片: ${summary.briefs_dir}`);
      if (summary.shared_interfaces.length > 0) {
        console.log(`   - 共享接口: ${summary.shared_interfaces.join(', ')}`);
      }
      if (summary.detected_scripts.length > 0) {
        console.log(`   - 验证命令: ${summary.detected_scripts.join(' | ')}`);
      }
      if (summary.orphan_worktrees_count > 0) {
        console.log(`   ⚠️ 检测到孤儿 worktree: ${summary.orphan_worktrees_count} 个(已清扫: ${summary.reaped_worktrees_count};可加 --reap-orphans 自动清扫)`);
      }
      if (summary.resume_anomalies.length > 0) {
        console.log(`   ⚠️ Safe Resume Gate 告警(${summary.resume_anomalies.length} 项): ${summary.resume_anomalies.map((x) => x.task_id).join(', ')} 已有 git 提交但缺少波次报告,派发前请先核对防重复派发`);
      }
      if (summary.cycle_warnings.length > 0) {
        for (const w of summary.cycle_warnings) console.log(`   ⚠️ ${w}`);
      }
    }
    process.exit(0);
  } catch (err) {
    console.error(`❌ 构建预编译失败: ${err.message}`);
    process.exit(1);
  }
}
