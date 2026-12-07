#!/usr/bin/env node
/**
 * 器灵 DDD 结构确定性审阅器(add-008,决策 D20)。
 *
 * 消费已有的 .qiling/scan/manifest.json(模块职责/依赖边/功能域/API/实盘证据),
 * 对项目做四维度 DDD 结构体检,产出机读 JSON 报告与人读 Markdown 审阅章:
 *
 *   ① boundaries  限界上下文边界 —— 技术层命名、上帝模块扇出、伪共享内核扇入、职责文本重叠
 *   ② layering    分层与依赖方向 —— domain→application→infrastructure 单向、反向依赖、循环依赖
 *   ③ tactical    战术建模要素 —— 聚合根 / 值对象 / 领域服务 / 仓储 / 领域事件落地情况
 *   ④ ubiquitous  通用语言一致性 —— 同义词组术语漂移、命名风格混用
 *
 * 只诊断与建议,绝不修改任何业务代码。重构方案文档由 workflows/ddd.md 中的 AI 步骤生成。
 *
 * 严格零 npm 运行时依赖(仅使用 node: 内置模块),符合宪法技术栈红线。
 *
 * 用法:
 *   node scripts/ddd-review.mjs [--root <dir>] [--manifest <path>] [--out-dir <dir>]
 *                               [--dimensions boundaries,layering,tactical,ubiquitous]
 *                               [--json]
 *   node scripts/ddd-review.mjs --self-test
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname, resolve, isAbsolute, extname, basename, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

// ---------- 词表与规则常量 ----------

const DIMENSIONS = ['boundaries', 'layering', 'tactical', 'ubiquitous'];

const LAYER_PATTERNS = {
  domain: /(^|\/)(domain|domains|entities|aggregates|model|core|engine)(\/|$)/i,
  application: /(^|\/)(application|app|usecase|usecases|service|services|handler|handlers|docs|panel|maintenance)(\/|$)/i,
  infrastructure: /(^|\/)(infrastructure|infra|adapter|adapters|persistence|repository|repositories|db|database|external|gateway|driven|driving|verify)(\/|$)/i,
};

// 工具型项目的上下文子目录(DDD 蓝图 T2:scripts/ 六子目录)——顶层模块无分层词时的兜底识别
const CONTEXT_SUBDIR_LAYERS = {
  engine: 'domain',
  docs: 'application',
  panel: 'application',
  maintenance: 'application',
  infra: 'infrastructure',
  verify: 'infrastructure',
};

const TECH_LAYER_NAMES = /^(controllers?|services?|models?|repositories?|helpers?|utils?|utils|common|misc|shared|lib|libs|managers?|handlers?|api|web|ui|components)$/i;

// 通用语言同义词组(有限内置词表;可在 config.json 的 ddd.synonyms 扩展)
const SYNONYM_GROUPS = [
  ['user', 'account', 'member', 'customer', 'client', '账号', '用户', '会员', '客户'],
  ['order', 'purchase', 'booking', '订单', '购买', '预订'],
  ['product', 'item', 'goods', 'sku', '商品', '货品'],
  ['payment', 'pay', 'billing', 'settlement', '支付', '付款', '结算'],
  ['cart', 'basket', '购物车'],
  ['shipment', 'delivery', 'shipping', 'logistics', '物流', '发货', '配送'],
  ['invoice', 'receipt', 'bill', '发票', '收据'],
  ['inventory', 'stock', '库存'],
];

const TACTICAL_KEYWORDS = {
  aggregateRoot: /(aggregate_?root|aggregateRoot|AggregateRoot|聚合根)/i,
  valueObject: /(value_?object|valueObject|ValueObject|值对象)/i,
  domainService: /(domain_?service|domainService|DomainService|领域服务)/i,
  repository: /(repository|Repository|仓储)/,
  domainEvent: /(domain_?event|domainEvent|DomainEvent|领域事件)/i,
};

// ---------- 跨模块私有 import 检测(D28:依赖铁律) ----------

/** 对外契约目录名:跨模块 import 只允许命中这些段 */
const PUBLIC_SEGMENTS = /^(public|contract|contracts|api|dto|views?|ports?)$/i;
/** 模块私有子目录名:跨模块命中即为绕过契约 */
const PRIVATE_SEGMENTS = /^(domain|domains|entities|aggregates|model|models|infrastructure|infra|adapter|adapters|persistence|repository|repositories|internal|internals|internal-[a-z0-9-]+)$/i;

/**
 * 各语言的 import/require 语句提取(保守词法,零依赖)。
 * 每条捕获 [导入路径, 是否 type-only]。
 */
const IMPORT_PATTERNS = [
  // ES import: import x from 'p' / import type {T} from 'p' / import 'p'
  { re: /(?:^|\n)\s*import\s+(type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g, typeGroup: 1, pathGroup: 2 },
  // export ... from 'p'
  { re: /(?:^|\n)\s*export\s+(type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]/g, typeGroup: 1, pathGroup: 2 },
  // CommonJS: require('p')
  { re: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, typeGroup: null, pathGroup: 1 },
  // Python: from pkg.sub import X  /  import pkg.sub
  { re: /(?:^|\n)\s*from\s+([A-Za-z_][\w.]*)\s+import\s+/g, typeGroup: null, pathGroup: 1, py: true },
  { re: /(?:^|\n)\s*import\s+([A-Za-z_][\w.]*)/g, typeGroup: null, pathGroup: 1, py: true },
  // Go: import "p" 与 import ( "p" ... )
  { re: /(?:^|\n)\s*import\s+(?:[\w.]+\s+)?["`]([^"`]+)["`]/g, typeGroup: null, pathGroup: 1 },
  // Java/Kotlin: import a.b.C
  { re: /(?:^|\n)\s*import\s+(?:static\s+)?([\w.]+)/g, typeGroup: null, pathGroup: 1, java: true },
];

/** 把 import 路径解析为相对项目根的路径段数组;无法解析(外部包/别名)返回 null */
function resolveImportSegments(importPath, fromFileRel) {
  const p = String(importPath || '').trim();
  if (!p) return null;
  // 相对路径:基于当前文件目录解析
  if (p.startsWith('.')) {
    const baseDir = dirname(fromFileRel);
    const joined = join(baseDir, p).replace(/\\/g, '/');
    // 归一化 . 与 ..
    const segs = [];
    for (const seg of joined.split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') segs.pop();
      else segs.push(seg);
    }
    return segs;
  }
  // Python/Java 的点分路径 → 段
  if (/^[A-Za-z_][\w]*(\.[\w]+)+$/.test(p) && !p.includes('/')) {
    return p.split('.').filter(Boolean);
  }
  // 裸包名(无相对前缀)且不像路径 → 外部依赖,无法归属本项目模块
  if (!p.includes('/')) return null;
  return p.split('/').filter(Boolean);
}

/** 判断路径段数组是否命中某段正则(返回命中段或 null) */
function findSegment(segs, re) {
  for (const s of segs) if (re.test(s)) return s;
  return null;
}

/**
 * 跨模块私有 import 检查(决策 D28:依赖铁律的确定性护栏)。
 *
 * 判定逻辑(保守,避免对未采用 public/ 约定的项目制造假阳性):
 *   1. 源文件归属模块 A,import 解析出的目标路径归属模块 B(A ≠ B)才算跨模块;
 *   2. 目标路径命中私有子目录(domain/infrastructure/internal-* 等);
 *   3. 目标模块**确实存在** public/ 契约目录 → critical(有契约却绕过);
 *      目标模块无 public/ 目录 → info(缺契约目录,提示建立,不判违规);
 *   4. 同模块内部访问私有目录合法,不报。
 *
 * 诚实边界:路径别名(@/、~)、动态 import()、monorepo 跨包解析归入 unverified。
 */
function checkCrossModuleImports(root, manifest) {
  const findings = [];
  const modules = (manifest.modules || []).filter((m) => m.path);
  const unverified = [];

  // 模块路径归一化(用于归属判定;按最长前缀匹配,避免 scripts 吃掉 scripts/engine)
  const moduleDirs = modules
    .map((m) => ({ id: m.id, name: m.name || m.id, path: String(m.path).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '') }))
    .sort((a, b) => b.path.length - a.path.length);

  const hasPublicDir = new Map();
  for (const m of moduleDirs) {
    let has = false;
    try {
      has = readdirSync(resolve(root, m.path), { withFileTypes: true })
        .some((e) => e.isDirectory() && PUBLIC_SEGMENTS.test(e.name));
    } catch {
      has = false;
    }
    hasPublicDir.set(m.id, has);
  }

  /** 归属模块:返回 { module, restSegs } 或 null */
  const attribute = (segs) => {
    const relPath = segs.join('/');
    for (const m of moduleDirs) {
      if (relPath === m.path || relPath.startsWith(m.path + '/')) {
        return { module: m, restSegs: relPath === m.path ? [] : relPath.slice(m.path.length + 1).split('/') };
      }
    }
    return null;
  };

  let scannedFiles = 0;
  let aliasHits = 0;
  let dynamicHits = 0;

  for (const m of modules) {
    const absDir = resolve(root, m.path);
    const files = collectCodeFiles(absDir, 200);
    for (const abs of files) {
      // 自扫描悖论:审阅器自身含检测规则示例字符串,不参与自扫描
      if (abs.replace(/\\/g, '/').endsWith('ddd-review.mjs')) continue;
      const raw = readSafe(abs);
      if (!raw) continue;
      scannedFiles++;
      const fileRel = relative(resolve(root), abs).replace(/\\/g, '/');

      // 别名与动态 import 只计数,不判定(诚实边界)
      if (/(?:from|require\()\s*['"](?:@|~|#)\//.test(raw)) aliasHits++;
      if (/\bimport\s*\(/.test(raw)) dynamicHits++;

      const seenLines = new Set();
      for (const pat of IMPORT_PATTERNS) {
        // Python/Java 的点分 import 只对对应扩展名生效,避免 TS 的 `import x from` 被误当包名
        const ext = extname(abs).toLowerCase();
        if (pat.py && ext !== '.py') continue;
        if (pat.java && !['.java', '.kt'].includes(ext)) continue;

        for (const match of raw.matchAll(pat.re)) {
          const importPath = match[pat.pathGroup];
          const isTypeOnly = Boolean(pat.typeGroup && match[pat.typeGroup]);
          if (!importPath || !importPath.startsWith('.') && !importPath.includes('/') && !importPath.includes('.')) continue;

          const segs = resolveImportSegments(importPath, fileRel);
          if (!segs || segs.length === 0) continue;

          const target = attribute(segs);
          if (!target) continue;                      // 目标不在任何已登记模块内
          if (target.module.id === m.id) continue;    // 同模块内部,合法
          if (isTypeOnly) continue;                   // 纯类型导入不构成运行时耦合

          const privateSeg = findSegment(target.restSegs, PRIVATE_SEGMENTS);
          if (!privateSeg) continue;                  // 走 public/ 或模块根,合法

          // 计算行号
          const before = raw.slice(0, match.index ?? 0);
          const line = before.split('\n').length;
          const key = `${line}:${privateSeg}`;
          if (seenLines.has(key)) continue;
          seenLines.add(key);

          const targetHasPublic = hasPublicDir.get(target.module.id);
          findings.push({
            dimension: 'layering',
            rule: 'cross-module-private-import',
            severity: targetHasPublic ? 'critical' : 'info',
            where: `${fileRel}:${line}`,
            what: targetHasPublic
              ? `模块「${m.name || m.id}」绕过契约直连模块「${target.module.name}」的私有实现（${privateSeg}）——跨模块只允许 import 对方 public/`
              : `模块「${m.name || m.id}」直连模块「${target.module.name}」的私有实现（${privateSeg}）；目标模块尚无 public/ 契约目录`,
            suggestion: targetHasPublic
              ? `改为从对方 public/ 契约导入：import { … } from '${importPath.replace(/\/[^/]*$/, '')}/../public'（或对方公开的等价路径）`
              : '若该模块需要被跨模块使用，建立 public/ 契约目录并只导出接口/命令/视图类型；否则考虑合并或抽取共享内核',
          });
        }
      }
    }
  }

  if (aliasHits > 0) {
    unverified.push(`检出 ${aliasHits} 处路径别名 import（@/、~/、#/），别名解析未执行，跨模块私有依赖可能漏检`);
  }
  if (dynamicHits > 0) {
    unverified.push(`检出 ${dynamicHits} 处动态 import()，动态导入路径无法静态判定，跨模块私有依赖可能漏检`);
  }
  if (scannedFiles === 0) {
    unverified.push('未找到可扫描的源码文件，跨模块 import 检查未执行');
  }

  return {
    findings,
    stats: {
      filesScanned: scannedFiles,
      modulesWithPublic: [...hasPublicDir.values()].filter(Boolean).length,
      aliasHits,
      dynamicHits,
    },
    unverified,
  };
}

const CODE_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.mts', '.cts',
  '.py', '.go', '.rs', '.java', '.kt', '.cs', '.cpp', '.cc', '.c', '.h', '.hpp',
  '.rb', '.php', '.swift', '.cs',
]);

const IGNORE_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'build', 'coverage', '.tmp', '.next', '.nuxt',
  '__pycache__', '.venv', 'venv', 'target', 'vendor', '.qiling',
]);

// ---------- 工具函数 ----------

function toAbsDir(p) {
  return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p);
}

function readSafe(p) {
  try {
    return existsSync(p) ? readFileSync(p, 'utf8') : null;
  } catch {
    return null;
  }
}

function readJsonSafe(p) {
  const raw = readSafe(p);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/)
    .filter((t) => t.length >= 2);
}

/** 判断某个模块路径属于哪一层(取路径中第一个命中层级的段) */
function detectLayer(modulePath) {
  const norm = String(modulePath || '').replace(/\\/g, '/');
  const segs = norm.split('/').filter(Boolean);
  for (const seg of segs) {
    if (LAYER_PATTERNS.domain.test(seg)) return 'domain';
    if (LAYER_PATTERNS.application.test(seg)) return 'application';
    if (LAYER_PATTERNS.infrastructure.test(seg)) return 'infrastructure';
  }
  return null;
}

/** 计算文本集合的 Jaccard 相似度(用于职责重叠检测) */
function jaccard(a, b) {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}

/** 收集某目录下的源码文件(限制深度与数量,避免超大规模项目拖慢) */
function collectCodeFiles(rootDir, limit = 400) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= limit || depth > 6) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (out.length >= limit) return;
      if (IGNORE_DIRS.has(ent.name)) continue;
      const abs = join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(abs, depth + 1);
      } else if (ent.isFile() && CODE_EXTS.has(extname(ent.name).toLowerCase())) {
        try {
          if (statSync(abs).size <= 512 * 1024) out.push(abs);
        } catch {
          /* 忽略 */
        }
      }
    }
  };
  if (existsSync(rootDir)) walk(rootDir, 0);
  return out;
}

// ---------- 四维度检测 ----------

/** ① 限界上下文边界 */
function checkBoundaries(manifest) {
  const findings = [];
  const modules = manifest.modules || [];

  // A. 技术层命名模块(按技术职责而非业务能力划分)
  for (const m of modules) {
    const segs = String(m.path || '').replace(/\\/g, '/').split('/').filter(Boolean);
    const techHits = segs.filter((s) => TECH_LAYER_NAMES.test(s));
    if (techHits.length > 0) {
      findings.push({
        dimension: 'boundaries',
        rule: 'tech-layer-module',
        severity: 'warning',
        where: `${m.path}${m.evidence ? ` (${m.evidence})` : ''}`,
        what: `模块「${m.name || m.id}」按技术层命名（${techHits.join(', ')}），倾向技术分包而非按业务能力划分限界上下文`,
        suggestion: '将技术层分包改为按业务能力/限界上下文组织（如 billing/、shipping/），层内再分 domain/application/infrastructure',
      });
    }
  }

  // B. 上帝模块:出度(依赖他人)与入度(被依赖)都过高
  const fanOut = new Map();
  const fanIn = new Map();
  for (const m of modules) {
    fanOut.set(m.id, Array.isArray(m.depends_on) ? m.depends_on.length : 0);
  }
  for (const m of modules) {
    for (const dep of m.depends_on || []) {
      fanIn.set(dep, (fanIn.get(dep) || 0) + 1);
    }
  }
  const moduleCount = Math.max(modules.length, 1);
  // 上帝模块判定从严:既要"被多方依赖"(入度 ≥ 3),又要"依赖面超过整体规模的 60%",
  // 避免把工具链/基础设施这类天然宽依赖的模块误判为 CRITICAL(D20 精度优先)
  const fanOutThreshold = Math.max(4, Math.ceil(moduleCount * 0.6));
  for (const m of modules) {
    const out = fanOut.get(m.id) || 0;
    const inn = fanIn.get(m.id) || 0;
    if (out >= fanOutThreshold && inn >= 3) {
      findings.push({
        dimension: 'boundaries',
        rule: 'god-module',
        severity: 'critical',
        where: `${m.path}${m.evidence ? ` (${m.evidence})` : ''}`,
        what: `模块「${m.name || m.id}」同时被 ${inn} 个模块依赖且自身依赖 ${out} 个模块(超过模块总数 ${moduleCount} 的 60%)，疑似上帝模块/职责过载，限界上下文边界被侵蚀`,
        suggestion: '按业务能力拆分该模块为多个限界上下文，抽取共享能力为独立内核或防腐层',
      });
    }
  }

  // C. 伪共享内核:被大量模块依赖且自身无明确业务职责(靠 utils/shared/common 命名)
  for (const m of modules) {
    const inn = fanIn.get(m.id) || 0;
    const isGenericName = /(^|\/)(utils?|shared|common|helpers?|misc|lib|core)(\/|$)/i.test(String(m.path || ''));
    if (inn >= 3 && isGenericName) {
      findings.push({
        dimension: 'boundaries',
        rule: 'pseudo-shared-kernel',
        severity: 'warning',
        where: `${m.path}${m.evidence ? ` (${m.evidence})` : ''}`,
        what: `通用命名模块「${m.name || m.id}」被 ${inn} 个模块依赖，易演化为伪共享内核（无边界约束的全局耦合点）`,
        suggestion: '将其中真正共享的领域概念提升为显式共享内核（受控版本与契约），其余按消费方拆回各自上下文',
      });
    }
  }

  // D. 职责文本重叠(两个模块 responsibility 高度相似 → 边界模糊)
  const pairs = [];
  for (let i = 0; i < modules.length; i++) {
    for (let j = i + 1; j < modules.length; j++) {
      const a = modules[i];
      const b = modules[j];
      if (a.depends_on?.includes(b.id) || b.depends_on?.includes(a.id)) continue;
      const sim = jaccard(tokenize(a.responsibility), tokenize(b.responsibility));
      if (sim >= 0.5) pairs.push({ a, b, sim });
    }
  }
  for (const { a, b, sim } of pairs.slice(0, 5)) {
    findings.push({
      dimension: 'boundaries',
      rule: 'overlapping-responsibility',
      severity: 'warning',
      where: `${a.path} ↔ ${b.path}`,
      what: `模块「${a.name || a.id}」与「${b.name || b.id}」职责描述相似度 ${(sim * 100).toFixed(0)}%，限界上下文职责边界模糊`,
      suggestion: '明确二者各自负责的业务能力，或合并为单一上下文并抽取明确接口',
    });
  }

  const score = clampScore(100 - findings.reduce((acc, f) => acc + (f.severity === 'critical' ? 20 : f.severity === 'warning' ? 8 : 3), 0));
  return { dimension: 'boundaries', score, findings, checked: true };
}

/** ② 分层与依赖方向 */
function checkLayering(manifest, root = process.cwd()) {
  const findings = [];
  // 依赖铁律的确定性护栏(D28):跨模块绕过 public/ 直连私有实现
  const cross = checkCrossModuleImports(root, manifest);
  findings.push(...cross.findings);
  const crossUnverified = cross.unverified;
  const crossStats = cross.stats;
  const modules = manifest.modules || [];
  const layerOf = new Map();
  for (const m of modules) {
    const layer = detectLayer(m.path);
    if (layer) layerOf.set(m.id, layer);
  }

  const layerModules = [...layerOf.entries()];
  if (layerModules.length === 0) {
    // 兜底识别(DDD 蓝图步骤 5):工具型项目顶层模块可能无分层词,但目录下存在上下文子目录
    // (如 scripts/{engine,docs,panel,maintenance,infra,verify})——按子目录识别分层并做文件级方向检查
    const subLayerOf = new Map(); // 层名 → 子目录绝对路径数组
    const subDirModules = [];     // [{module, subdir, absDir}]
    for (const m of modules) {
      if (!m.path) continue;
      const absDir = resolve(toAbsDir(root), m.path);
      let entries = [];
      try {
        entries = readdirSync(absDir, { withFileTypes: true }).filter((e) => e.isDirectory());
      } catch {
        continue;
      }
      for (const e of entries) {
        const layer = CONTEXT_SUBDIR_LAYERS[e.name];
        if (!layer) continue;
        if (!subLayerOf.has(layer)) subLayerOf.set(layer, []);
        subLayerOf.get(layer).push(join(absDir, e.name));
        subDirModules.push({ module: m, subdir: e.name, layer, absDir: join(absDir, e.name) });
      }
    }

    if (subLayerOf.size < 2) {
      findings.push({
        dimension: 'layering',
        rule: 'no-layer-structure',
        severity: 'info',
        where: 'manifest.modules[].path',
        what: '未从模块路径或其上下文子目录识别出分层结构，无法评估依赖方向',
        suggestion: '若采用 DDD 分层架构，建议目录体现分层（如 src/{domain,application,infrastructure} 或 scripts/{engine,docs,maintenance,infra,verify}）',
      });
      return { dimension: 'layering', score: 60, findings, checked: true, stats: { crossModule: crossStats }, unverified: ['未识别分层目录，依赖方向检查未执行', ...crossUnverified] };
    }

    // 文件级依赖方向检查:domain 层(engine)脚本不得 import 外层子目录/入口编排模块
    const FORBIDDEN_FROM_DOMAIN = [/\.\.\/(docs|panel|maintenance|verify)\//g];
    const domainDirs = subLayerOf.get('domain') || [];
    let scanned = 0;
    let selfSkipped = false;
    for (const dir of domainDirs) {
      for (const f of collectCodeFiles(dir, 40)) {
        // 自扫描悖论处理:审阅器不扫描自身(其源码含检测规则的示例字符串,会自命中造成误报)
        const isSelf = f.replace(/\\/g, '/').endsWith('ddd-review.mjs');
        if (isSelf) { selfSkipped = true; continue; }
        const raw = readSafe(f);
        if (!raw) continue;
        scanned++;
        for (const re of FORBIDDEN_FROM_DOMAIN) {
          for (const m of raw.matchAll(re)) {
            findings.push({
              dimension: 'layering',
              rule: 'inverted-dependency',
              severity: 'critical',
              where: f.replace(/\\/g, '/'),
              what: `核心引擎(engine)依赖外层目录(${m[0]})——分层方向倒置（domain 不得依赖 application/infrastructure/verify）`,
              suggestion: '通过依赖反转（接口注入）或事件解耦；确属验证观测逻辑应移入 verify/',
            });
          }
        }
      }
    }

    const layersIdentified = [...subLayerOf.keys()].join('/');
    if (scanned === 0) {
      return {
        dimension: 'layering',
        score: 85,
        findings,
        checked: true,
        stats: { layers: layersIdentified, subdirs: subDirModules.length, crossModule: crossStats },
        unverified: ['识别到上下文子目录分层，但 domain 层无可扫描源文件，文件级方向检查未执行', ...crossUnverified],
      };
    }
    const penalty = findings.reduce((acc, f) => acc + (f.severity === 'critical' ? 20 : 10), 0);
    const unverified = [
      ...(selfSkipped
        ? ['审阅器自身源码(ddd-review.mjs)不参与自扫描——其源码含检测规则示例字符串会自命中,依赖方向对该文件未验证']
        : []),
      ...crossUnverified,
    ];
    return {
      dimension: 'layering',
      score: clampScore(100 - penalty),
      findings,
      checked: true,
      stats: { layers: layersIdentified, subdirs: subDirModules.length, engineFilesScanned: scanned, crossModule: crossStats },
      unverified,
    };
  }

  // 合法方向:infrastructure → application → domain(依赖指向更内层)
  const rank = { domain: 0, application: 1, infrastructure: 2 };
  const edges = [];
  for (const m of modules) {
    const fromLayer = layerOf.get(m.id);
    if (!fromLayer) continue;
    for (const dep of m.depends_on || []) {
      const toLayer = layerOf.get(dep);
      if (!toLayer) continue;
      edges.push({ from: m.id, fromLayer, to: dep, toLayer });
      // 反向依赖:内层依赖外层
      if (rank[fromLayer] < rank[toLayer]) {
        findings.push({
          dimension: 'layering',
          rule: 'inverted-dependency',
          severity: 'critical',
          where: `${m.path} → ${dep}`,
          what: `内层 ${fromLayer} 模块「${m.name || m.id}」反向依赖外层 ${toLayer} 模块「${dep}」，违反依赖倒置（domain 不应知晓 infrastructure）`,
          suggestion: '在 domain 层定义仓储/端口接口，由 infrastructure 层实现并在组合根注入',
        });
      }
    }
  }

  // 循环依赖检测(基于分层后模块图的 DFS 找环)
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, new Set());
    adj.get(e.from).add(e.to);
  }
  const state = new Map();
  const cycles = [];
  const dfs = (node, stack) => {
    if (state.get(node) === 1) {
      const idx = stack.indexOf(node);
      if (idx >= 0) cycles.push([...stack.slice(idx), node]);
      return;
    }
    if (state.get(node) === 2) return;
    state.set(node, 1);
    stack.push(node);
    for (const next of adj.get(node) || []) dfs(next, stack);
    stack.pop();
    state.set(node, 2);
  };
  for (const m of modules) dfs(m.id, []);

  const seen = new Set();
  for (const cyc of cycles.slice(0, 5)) {
    const key = [...cyc].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push({
      dimension: 'layering',
      rule: 'circular-dependency',
      severity: 'critical',
      where: cyc.join(' → '),
      what: `检测到模块循环依赖：${cyc.join(' → ')}，上下文边界被打破`,
      suggestion: '抽取共享接口或引入领域事件解耦，将双向依赖改为单向依赖',
    });
  }

  const score = clampScore(100 - findings.reduce((acc, f) => acc + (f.severity === 'critical' ? 25 : f.severity === 'warning' ? 8 : 2), 0));
  return {
    dimension: 'layering',
    score,
    findings,
    checked: true,
    stats: { crossModule: crossStats },
    unverified: crossUnverified,
  };
}

/** ③ 战术建模要素 */
function checkTactical(root, manifest) {
  const findings = [];
  const modules = manifest.modules || [];
  const stats = {
    aggregateRoot: 0,
    valueObject: 0,
    domainService: 0,
    repository: 0,
    domainEvent: 0,
    scannedFiles: 0,
  };

  const files = [];
  for (const m of modules) {
    if (!m.path) continue;
    const abs = join(root, m.path);
    files.push(...collectCodeFiles(abs, 60));
  }
  // 去重
  const uniqueFiles = [...new Set(files)].slice(0, 300);
  stats.scannedFiles = uniqueFiles.length;

  const perModule = new Map();
  // 行为封装检测(D24):贫血模型的本质是"业务逻辑写在实体外",故对疑似实体文件
  // (类名含 Entity/实体,或位于 domain/model 目录)统计方法定义——只有字段没有行为即贫血信号。
  const entityFiles = [];
  const ENTITY_FILE_RE = /(^|\/)(domain|model|entities|aggregates)(\/|$)/i;
  const ENTITY_NAME_RE = /(entity|实体)/i;
  // 各语言的方法定义形态(保守起见只认"实体类内部"的行为)
  const BEHAVIOR_RES = [
    /(?:public|private|protected|internal|static)\s+(?:async\s+)?[\w<>\[\], |]+\s+\w+\s*\(/, // TS/Java/C# 带修饰符的方法
    /(?:def|fn|func)\s+\w+\s*\(/, // Python/Rust/Go
    // TS/JS 无修饰符方法(含返回类型注解):canCancel(): boolean { / calc() { / constructor(id: string) {
    // 参数与返回类型部分排除 ; 与 { ,防止跨语句误匹配;控制流(if/for)出现在实体内也算有逻辑
    /(?:^|\n)\s*(?:async\s+)?(?:get\s+|set\s+)?[A-Za-z_$][\w$]*\s*\([^;{]*\)\s*(?::\s*[^{;]+)?\s*\{/m,
  ];

  for (const abs of uniqueFiles) {
    const raw = readSafe(abs);
    if (!raw) continue;
    const rel = abs.replace(/\\/g, '/');
    for (const [key, re] of Object.entries(TACTICAL_KEYWORDS)) {
      if (re.test(raw)) {
        stats[key]++;
        const mod = modules.find((m) => rel.includes(String(m.path || '').replace(/\\/g, '/')));
        const mid = mod ? mod.id : '(未归属模块)';
        perModule.set(mid, (perModule.get(mid) || 0) + 1);
      }
    }
    // 疑似实体文件收集(供贫血判定)
    const isEntityLike = ENTITY_FILE_RE.test(rel) || ENTITY_NAME_RE.test(abs.split(/[\\/]/).pop() || '');
    if (isEntityLike) {
      const hasBehavior = BEHAVIOR_RES.some((re) => re.test(raw));
      // 只有属性/字段/接口声明而无任何方法定义 → 数据袋
      const looksDataOnly = !hasBehavior;
      entityFiles.push({ rel, hasBehavior, looksDataOnly });
    }
  }

  const total = Object.values(stats).reduce((a, b) => a + b, 0);
  if (uniqueFiles.length === 0) {
    findings.push({
      dimension: 'tactical',
      rule: 'not-scanned',
      severity: 'info',
      where: 'manifest.modules[].path',
      what: '未找到可扫描的源码文件，战术建模要素检测未执行',
      suggestion: '确认 manifest.json 中的模块 path 指向真实源码目录',
    });
    return { dimension: 'tactical', score: 60, findings, checked: true, stats, unverified: ['无源码文件可扫描'] };
  }

  // 完全无战术要素 → 贫血领域模型
  if (total === 0) {
    findings.push({
      dimension: 'tactical',
      rule: 'anemic-domain',
      severity: 'warning',
      where: `扫描 ${uniqueFiles.length} 个源码文件`,
      what: '未检出任何聚合根/值对象/领域服务/仓储/领域事件等战术建模要素，疑似贫血领域模型（业务逻辑散落在服务层）',
      suggestion: '为核心业务概念引入聚合根与值对象，将不变量与业务规则收敛进领域模型',
    });
  } else {
    // 贫血判定升级为行为封装视角(D24):疑似实体文件只有字段没有方法 = 业务逻辑外泄信号
    const dataOnly = entityFiles.filter((f) => f.looksDataOnly);
    const withBehavior = entityFiles.length - dataOnly.length;
    stats.entityFiles = entityFiles.length;
    stats.entityFilesWithBehavior = withBehavior;
    if (entityFiles.length >= 3 && withBehavior === 0) {
      findings.push({
        dimension: 'tactical',
        rule: 'anemic-domain',
        severity: 'warning',
        where: dataOnly.slice(0, 5).map((f) => f.rel).join(', '),
        what: `检出 ${entityFiles.length} 个疑似实体文件但全部只有字段/声明、无任何方法定义——业务规则大概率外泄在服务层（贫血领域模型）`,
        suggestion: '把校验、状态流转、不变量检查等行为移回实体/聚合根内部；外部服务只做编排',
      });
    } else if (entityFiles.length >= 3 && withBehavior < entityFiles.length / 2) {
      findings.push({
        dimension: 'tactical',
        rule: 'anemic-domain',
        severity: 'info',
        where: dataOnly.slice(0, 5).map((f) => f.rel).join(', '),
        what: `${entityFiles.length} 个疑似实体文件中仅 ${withBehavior} 个含行为定义，多数实体是纯数据袋`,
        suggestion: '优先给承载不变量的核心实体补充领域行为',
      });
    }
    if (stats.aggregateRoot === 0) {
      findings.push({
        dimension: 'tactical',
        rule: 'missing-aggregate-root',
        severity: 'warning',
        where: `扫描 ${uniqueFiles.length} 个源码文件`,
        what: '未检出聚合根（AggregateRoot）标识，领域模型缺少一致性边界',
        suggestion: '为具有事务一致性要求的实体引入显式聚合根，并通过根访问聚合内对象',
      });
    }
    if (stats.repository === 0 && stats.domainService > 0) {
      findings.push({
        dimension: 'tactical',
        rule: 'missing-repository',
        severity: 'warning',
        where: '源码扫描',
        what: '检出领域服务但未检出仓储（Repository）抽象，领域层可能直接依赖持久化实现',
        suggestion: '在领域层定义仓储接口，基础设施层提供实现',
      });
    }
    if (stats.domainEvent === 0) {
      findings.push({
        dimension: 'tactical',
        rule: 'missing-domain-event',
        severity: 'info',
        where: '源码扫描',
        what: '未检出领域事件（DomainEvent），跨聚合/跨上下文协作可能直接耦合调用',
        suggestion: '对跨聚合的副作用考虑引入领域事件解耦',
      });
    }
    if (stats.valueObject === 0) {
      findings.push({
        dimension: 'tactical',
        rule: 'missing-value-object',
        severity: 'info',
        where: '源码扫描',
        what: '未检出值对象（ValueObject），原始类型可能被过度使用（primitive obsession）',
        suggestion: '将金额、邮箱、地址等有校验语义的概念建模为值对象',
      });
    }
  }

  const score = clampScore(100 - findings.reduce((acc, f) => acc + (f.severity === 'critical' ? 25 : f.severity === 'warning' ? 12 : 4), 0));
  return { dimension: 'tactical', score, findings, checked: true, stats };
}

/** ④ 通用语言一致性 */
function checkUbiquitous(manifest, config) {
  const findings = [];
  const modules = manifest.modules || [];
  const features = manifest.features || [];

  const customGroups = Array.isArray(config?.ddd?.synonyms) ? config.ddd.synonyms : [];
  const groups = [...SYNONYM_GROUPS, ...customGroups];

  // A. 同义词组术语漂移:同一概念在模块名/功能名中出现不同叫法
  const names = [
    ...modules.map((m) => ({ text: `${m.id} ${m.name || ''}`, where: m.path, kind: 'module' })),
    ...features.map((f) => ({ text: `${f.feature} ${f.title || ''}`, where: f.evidence || f.feature, kind: 'feature' })),
  ];

  for (const group of groups) {
    const hits = new Map();
    for (const n of names) {
      const low = n.text.toLowerCase();
      for (const term of group) {
        if (low.includes(term.toLowerCase())) {
          if (!hits.has(term)) hits.set(term, []);
          hits.get(term).push(n.where);
        }
      }
    }
    if (hits.size >= 2) {
      const terms = [...hits.keys()];
      findings.push({
        dimension: 'ubiquitous',
        rule: 'synonym-drift',
        severity: 'warning',
        where: [...new Set([...hits.values()].flat())].slice(0, 3).join(', '),
        what: `同一业务概念存在多种叫法：${terms.map((t) => `「${t}」`).join(' / ')}，违反通用语言唯一性`,
        suggestion: `在团队通用语言中统一为单一术语（建议「${terms[0]}」），并在契约与代码中同步`,
      });
    }
  }

  // B. 命名风格混用:同一项目内 snake_case / kebab-case / camelCase / PascalCase 混杂
  const styles = new Map();
  const styleOf = (s) => {
    if (/^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(s)) return 'snake_case';
    if (/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(s)) return 'kebab-case';
    if (/^[a-z][a-zA-Z0-9]*$/.test(s) && /[A-Z]/.test(s)) return 'camelCase';
    if (/^[A-Z][a-zA-Z0-9]*$/.test(s) && /[a-z]/.test(s)) return 'PascalCase';
    return null;
  };
  for (const m of modules) {
    const style = styleOf(String(m.id || ''));
    if (style) {
      if (!styles.has(style)) styles.set(style, []);
      styles.get(style).push(m.id);
    }
  }
  if (styles.size >= 3) {
    findings.push({
      dimension: 'ubiquitous',
      rule: 'naming-style-mixed',
      severity: 'info',
      where: [...styles.values()].flat().slice(0, 6).join(', '),
      what: `模块命名风格混用：${[...styles.keys()].join(' / ')}，影响通用语言的一致表达`,
      suggestion: '约定单一命名风格（如目录用 kebab-case、类型用 PascalCase）并在评审中固化',
    });
  }

  const score = clampScore(100 - findings.reduce((acc, f) => acc + (f.severity === 'critical' ? 20 : f.severity === 'warning' ? 8 : 3), 0));
  return { dimension: 'ubiquitous', score, findings, checked: true };
}

function clampScore(n) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

// ---------- 功能级 DDD 适配判定(add-010,决策 D22;add-012 重构为两轴,决策 D24) ----------

/**
 * 判定"本次功能是否需要按 DDD 实现"(按功能判定,不按项目开关)。
 *
 * 两轴判定(D24)——DDD 的成立条件不是"业务够复杂",而是两个正交问题同时成立:
 *   ① domain  领域化 —— 这是业务领域(有专属业务概念与业务行为),还是技术支撑/数据搬运/展示层?
 *   ② entry   收束需要 —— 该领域的访问是否散落多处,需要统一收束出入口(聚合根)守住一致性?
 *
 * 聚合存在的理由恰好就是这两条:聚合是领域概念的边界,聚合根是该边界的唯一出入口。
 * 只满足复杂度而两轴皆弱的(如导出任务状态机)不该按业务聚合组织;
 * 领域成立但纯只读的(如订单报表)收束无收益。
 *
 * verdict 三档(贴子域理论,决策 D24):
 *   domain ≥50 且 entry ≥50 → full    —— 核心域:领域成立且需收束,全套战术模式(聚合根/值对象/领域事件)
 *   恰一轴 ≥50              → light   —— 支撑域:领域成立但收束弱(简单模型+单收束点)或反之
 *   双轴 <50                 → avoid   —— 通用域/CRUD/技术模块:买现成或直接 CRUD,勿套 DDD
 *
 * 纪律:脚本只产出**确定性信号 + 两轴分值**,不替用户拍板业务语义;
 * 最终 verdict 由 AI 结合信号与讨论内容判定,并把结论写入 config.json。
 *
 * 注意:中文不适用 \b 词边界(中文非 \w),故中文关键词不加边界。
 */
export function assessDddFit(options = {}) {
  const root = toAbsDir(options.root || process.cwd());
  const manifestPath = options.manifest
    ? toAbsDir(options.manifest)
    : join(root, '.qiling', 'scan', 'manifest.json');
  const manifest = existsSync(manifestPath) ? readJsonSafe(manifestPath) : null;

  const feature = String(options.feature || '').trim();
  const endpoints = Array.isArray(options.endpoints) ? options.endpoints : [];
  const entities = Array.isArray(options.entities) ? options.entities : [];

  const signals = [];
  const scores = { domain: 0, entry: 0 };
  const hit = (axis, kind, weight, reason) => {
    scores[axis] += weight;
    signals.push({ axis, kind, weight, reason });
  };

  const corpus = [feature, ...endpoints, ...entities].join(' ');

  // ① 领域化轴:业务行为词是最强领域迹象(有业务行为才有领域模型可言)
  const DOMAIN_POSITIVE = [
    [/(审批|流转|生命周期|业务规则|结算|风控|核算|赔付|退换|履约|营销|定价|授信)/i, 40, '业务行为词(审批/流转/结算/风控…)——这是有专属业务行为的领域'],
    [/(aggregate|聚合根?|value\s*object|值对象|bounded\s*context|限界上下文|subdomain|子域|领域模型)/i, 20, '显式 DDD 意图词(聚合/限界上下文/领域模型)——建模意图明确'],
  ];
  const DOMAIN_NEGATIVE = [
    [/(report|报表|export|导出|import|导入|sync|同步|etl|备份|迁移数据|搬运)/i, -25, '数据搬运/报表性质——是领域的"读通道"而非领域本身'],
    [/(工具|util|中间件|日志|log|格式化|解析|lint|缓存|cache|hook|插件机制)/i, -20, '技术支撑能力——不具备独立业务概念,按领域组织反而别扭'],
    [/(文案|样式|配置项|展示|提示语|埋点|主题)/i, -15, '展示/配置层——无业务行为'],
  ];

  // ② 收束需要轴:多处访问同一领域、且一致性必须守住,才有"统一出入口"的收益
  const ENTRY_POSITIVE = [
    [/(invariant|不变式|一致性|口径|同时成立|互斥|叠加规则)/i, 30, '不变式/口径一致——规则必须跨入口成立,不收束守不住'],
    [/(state\s*machine|状态机|状态流转|生命周期)/i, 25, '状态流转——状态必须一处管,否则多点乱序流转'],
    [/(多租户|权限|角色|鉴权|审计|并发冲突|竞态)/i, 15, '多点访问需统一鉴权/审计口径'],
  ];
  const ENTRY_NEGATIVE = [
    [/(只读|查询|展示|报表|浏览)/i, -25, '只读/展示——无写入口,统一出入口无从谈起'],
  ];

  for (const [re, weight, reason] of DOMAIN_POSITIVE) {
    if (re.test(corpus)) hit('domain', 'text', weight, reason);
  }
  for (const [re, weight, reason] of DOMAIN_NEGATIVE) {
    if (re.test(corpus)) hit('domain', 'text', weight, reason);
  }
  for (const [re, weight, reason] of ENTRY_POSITIVE) {
    if (re.test(corpus)) hit('entry', 'text', weight, reason);
  }
  for (const [re, weight, reason] of ENTRY_NEGATIVE) {
    if (re.test(corpus)) hit('entry', 'text', weight, reason);
  }

  // 规模信号:实体数计入领域化轴(多实体协作是领域迹象),端点数计入收束轴(多写入口才有收束收益)
  if (entities.length >= 3) {
    hit('domain', 'scale', 20, `${entities.length} 个实体协作——领域概念成体系`);
  } else if (entities.length >= 1) {
    hit('domain', 'scale', 10, `${entities.length} 个业务实体——存在领域概念`);
  }
  if (endpoints.length >= 3) {
    hit('entry', 'scale', 20, `${endpoints.length} 个端点操作同一批实体——访问已散落多处,需要统一收束`);
  } else if (endpoints.length + entities.length > 0 && endpoints.length <= 1) {
    hit('entry', 'scale', -15, `仅 ${endpoints.length} 个入口——单点访问,收束无收益`);
  }

  // 结构信号:既有代码是否已在按 DDD 组织(棕地一致性,计入领域化轴)
  if (manifest && Array.isArray(manifest.modules)) {
    const layerHits = manifest.modules.filter((m) => detectLayer(m.path || '')).length;
    if (layerHits >= 2) {
      hit('domain', 'structure', 15, `既有 ${layerHits} 个模块已按分层组织——新功能应保持领域化结构一致`);
    } else if (manifest.modules.length >= 3) {
      hit('domain', 'structure', 0, '既有代码未识别出分层结构——引入 DDD 需同时承担改造成本');
    }
  } else {
    hit('domain', 'structure', 0, '无 manifest.json(未跑 /ql-scan)——结构信号缺失,判定置信度降低');
  }

  const domain = Math.max(0, Math.min(100, scores.domain));
  const entry = Math.max(0, Math.min(100, scores.entry));
  const verdict = domain >= 50 && entry >= 50
    ? 'full'
    : domain >= 50 || entry >= 50
      ? 'light'
      : 'avoid';

  return {
    feature: feature || null,
    // score 保留为两轴聚合值(向后兼容;新消费方应读 scores.domain / scores.entry)
    score: Math.floor((domain + entry) / 2),
    scores: { domain, entry },
    verdict,
    signals,
    confidence: manifest ? (feature ? 'medium' : 'low') : 'low',
    note: '两轴判定:domain=领域化(业务领域还是技术支撑),entry=收束需要(访问是否散落多处、需统一出入口);verdict 为脚本建议,最终由 AI 结合讨论判定并写入 config.json 的 ddd.enabled',
  };
}

// ---------- 主流程 ----------

export function runDddReview(options = {}) {
  const root = toAbsDir(options.root || process.cwd());
  const manifestPath = options.manifest
    ? toAbsDir(options.manifest)
    : join(root, '.qiling', 'scan', 'manifest.json');
  const outDir = options.outDir ? toAbsDir(options.outDir) : join(root, '.qiling', 'scan');

  if (!existsSync(manifestPath)) {
    throw new Error(
      `未找到扫描清单: ${manifestPath}\n请先运行 /ql-scan（或 node scripts/docsmap.mjs --manifest）产出 manifest.json，再执行 DDD 审阅。`,
    );
  }
  const manifest = readJsonSafe(manifestPath);
  if (!manifest || !Array.isArray(manifest.modules)) {
    throw new Error(`manifest.json 格式不合法（缺少 modules 数组）: ${manifestPath}`);
  }

  const config = readJsonSafe(join(root, '.qiling', 'planning', 'config.json')) || {};
  const requested = Array.isArray(options.dimensions) && options.dimensions.length > 0
    ? options.dimensions.filter((d) => DIMENSIONS.includes(d))
    : DIMENSIONS;
  const dims = requested.length > 0 ? requested : DIMENSIONS;

  const results = [];
  if (dims.includes('boundaries')) results.push(checkBoundaries(manifest));
  if (dims.includes('layering')) results.push(checkLayering(manifest, root));
  if (dims.includes('tactical')) results.push(checkTactical(root, manifest));
  if (dims.includes('ubiquitous')) results.push(checkUbiquitous(manifest, config));

  const findings = results.flatMap((r) => r.findings);
  const scores = {};
  for (const r of results) scores[r.dimension] = r.score;
  const totalScore = Math.round(
    results.reduce((acc, r) => acc + r.score, 0) / Math.max(results.length, 1),
  );

  const severityCounts = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length,
  };

  const report = {
    schema_version: '1.0',
    generated_at: new Date().toISOString(),
    project: manifest.project || null,
    manifest_path: manifestPath,
    dimensions_checked: results.map((r) => r.dimension),
    total_score: totalScore,
    scores,
    grade: totalScore >= 85 ? 'A' : totalScore >= 70 ? 'B' : totalScore >= 55 ? 'C' : 'D',
    finding_count: findings.length,
    severity_counts: severityCounts,
    findings,
    dimension_stats: results.map((r) => ({
      dimension: r.dimension,
      score: r.score,
      finding_count: r.findings.length,
      stats: r.stats || null,
      unverified: r.unverified || [],
    })),
    unverified: results.flatMap((r) => r.unverified || []),
  };

  mkdirSync(outDir, { recursive: true });
  const reportPath = join(outDir, 'ddd-report.json');
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  const auditPath = writeAuditChapter(root, report);
  return {
    report_path: reportPath,
    audit_path: auditPath,
    total_score: totalScore,
    scores,
    grade: report.grade,
    finding_count: findings.length,
    severity_counts: severityCounts,
    dimensions_checked: report.dimensions_checked,
    // --json 场景下供 Dynamic Workflow 直接消费,免去二次读盘
    findings,
    unverified: report.unverified,
  };
}

/** 渲染人读 Markdown 审阅章,并写入 .qiling/docs/chapters/ */
function writeAuditChapter(root, report) {
  const chaptersDir = join(root, '.qiling', 'docs', 'chapters');
  mkdirSync(chaptersDir, { recursive: true });

  const slug = 'ddd-audit';
  // 章节编号:优先复用已有的 ddd-audit 章(审阅可反复执行,不得每跑一次新增一章),
  // 仅首次生成时取现有最大编号 + 1。
  let existing = null;
  try {
    existing = readdirSync(chaptersDir).find((f) => new RegExp(`^chapter-\\d+-${slug}\\.md$`).test(f)) || null;
  } catch {
    /* 忽略 */
  }
  let num;
  if (existing) {
    num = existing.match(/^chapter-(\d+)-/)[1];
  } else {
    let maxNum = 0;
    try {
      for (const f of readdirSync(chaptersDir)) {
        const m = f.match(/^chapter-(\d+)-/);
        if (m) maxNum = Math.max(maxNum, Number(m[1]));
      }
    } catch {
      /* 忽略 */
    }
    num = String(maxNum + 1).padStart(2, '0');
  }
  const fileName = `chapter-${num}-${slug}.md`;
  const absPath = join(chaptersDir, fileName);

  const dimLabel = {
    boundaries: '限界上下文边界',
    layering: '分层与依赖方向',
    tactical: '战术建模要素',
    ubiquitous: '通用语言一致性',
  };
  const sevLabel = { critical: '🔴 严重', warning: '🟡 警告', info: '🔵 提示' };
  const ordered = [...report.findings].sort((a, b) => {
    const rank = { critical: 0, warning: 1, info: 2 };
    return rank[a.severity] - rank[b.severity];
  });

  // 骨架对齐 docsmap --check 的最小骨架(导学 / 是什么 / 快速上手 / 使用说明 / 小结 / 附录 A / 附录 C),
  // 否则审阅章一落盘就会让文档树报"缺骨架节"漂移。
  const L = [
    '---',
    `chapter_id: "chapter-${num}"`,
    'title: "DDD 结构审阅"',
    'part: "第四篇 · 支撑技能"',
    'feature: "ddd-audit"',
    `generated_at: "${report.generated_at}"`,
    'generated_by: "器灵 DDD 审阅(scripts/ddd-review.mjs)"',
    'status: "current"',
    '---',
    '',
    `# 第 ${Number(num)} 章 · DDD 结构审阅`,
    '',
    '> 本章由 `/ql-ddd` 的确定性脚本生成,**每次审阅原地覆写**;`<!-- manual -->` 块欢迎人工润色,其余机器节不要手改。',
    '',
    '**一句话:** 用四维度确定性体检给项目结构打分,把"限界上下文被技术层切碎、分层依赖倒置、贫血模型、术语漂移"这类架构病灶量化成带证据位置的问题清单。',
    '',
    '## 本章导学',
    '',
    '<!-- manual:syllabus -->',
    '- **本章你将学到:** 本项目在 DDD 四个维度上的结构健康度、发现的问题清单与改进方向。',
    '- **前置章节:** 第 08 章(ql-scan,提供 manifest.json 数据源)。',
    '- **读法:** 只想看结论 → §一 总体评分;要动手改 → 看 `.qiling/scan/ddd-refactor-plan.md` 的分步任务。',
    '<!-- /manual:syllabus -->',
    '',
    '## 一、这个功能是什么',
    '',
    'DDD 结构审阅在 `ql-scan` 产出的模块清单之上做**结构质量体检**,覆盖四个维度:',
    '',
    '| 维度 | 检查内容 |',
    '|------|----------|',
    '| `boundaries` 限界上下文边界 | 技术层命名分包、上帝模块、伪共享内核、模块职责文本重叠 |',
    '| `layering` 分层与依赖方向 | domain → application → infrastructure 单向、反向依赖、循环依赖 |',
    '| `tactical` 战术建模要素 | 聚合根 / 值对象 / 领域服务 / 仓储 / 领域事件落地情况 |',
    '| `ubiquitous` 通用语言一致性 | 同义词组术语漂移、命名风格混用 |',
    '',
    '**纪律:** 审阅只诊断与建议,**绝不修改任何业务代码**;落地改造走 `/ql-add` 或 `/ql-replace`。',
    '',
    '## 二、快速上手',
    '',
    '1. 先确保 `.qiling/scan/manifest.json` 存在(缺失则运行 `/ql-scan`);',
    '2. 运行 `node <插件路径>/scripts/ddd-review.mjs --root .`(或直接 `/ql-ddd`);',
    '3. 读本页评分与问题清单,再按 `.qiling/scan/ddd-refactor-plan.md` 分步落地;',
    '4. 改造完成后重跑审阅,对比得分与严重问题数是否真实下降。',
    '',
    '## 三、使用说明',
    '',
    '### 3.1 总体评分',
    '',
    `- **综合得分：** **${report.total_score} / 100**（等级 **${report.grade}**）`,
    `- **问题总数：** ${report.finding_count}（严重 ${report.severity_counts.critical} / 警告 ${report.severity_counts.warning} / 提示 ${report.severity_counts.info}）`,
    `- **审阅维度：** ${report.dimensions_checked.map((d) => dimLabel[d] || d).join('、')}`,
    '',
    '| 维度 | 得分 | 问题数 |',
    '|------|------|--------|',
    ...report.dimension_stats.map((d) => `| ${dimLabel[d.dimension] || d.dimension} | ${d.score} | ${d.finding_count} |`),
    '',
    '### 3.2 问题清单',
    '',
  ];

  if (report.findings.length === 0) {
    L.push('✅ 本次审阅未发现结构性问题。', '');
  } else {
    for (const f of ordered) {
      L.push(`#### ${sevLabel[f.severity] || f.severity} · ${f.what}`, '');
      L.push(`- **维度：** ${dimLabel[f.dimension] || f.dimension}（规则 \`${f.rule}\`）`);
      L.push(`- **位置：** \`${f.where}\``);
      L.push(`- **改进方向：** ${f.suggestion}`);
      L.push('');
    }
  }

  L.push('### 3.3 未验证项（诚实边界）', '');
  if (report.unverified.length > 0) {
    for (const u of report.unverified) L.push(`- ${u}`);
  } else {
    L.push('- 无');
  }
  L.push('');

  L.push(
    '### 3.4 后续行动',
    '',
    '- 审阅只做诊断与建议，**不修改任何业务代码**。',
    '- 重构方案文档见 `.qiling/scan/ddd-refactor-plan.md`（由 `/ql-ddd` 工作流生成）。',
    '- 需要落地改造时，按方案走 `/ql-add`（纯追加）或 `/ql-replace`（结构替换），并重新执行本审阅复核。',
    '',
    '## 本章小结',
    '',
    '- 四维度中边界/分层/术语三项由脚本确定性判定，零 LLM 探索开销；只有战术建模的语义判断需要人工复核。',
    '- 每条问题都带 `file:line` 或模块路径证据，无法判定的项进"未验证项"而非冒充已检查。',
    '- 审阅是只读旁路：不动业务代码、不动 `STATE.md` 的 `status`，改造落地走 `/ql-add` 或 `/ql-replace`。',
    '',
    '## 附录 A · 交付留档',
    '',
    `- **产出:** \`.qiling/scan/ddd-report.json\`（机读）+ 本章（人读）；重构方案 \`.qiling/scan/ddd-refactor-plan.md\`（\`--no-plan\` 时跳过）。`,
    `- **命令:** \`node <插件路径>/scripts/ddd-review.mjs --root . [--dimensions ...] [--no-plan] [--json]\`。`,
    '- **契约:** `/commands/ql-ddd` + `/scripts/ddd-review`（契约 1.1.0）；决策 D20。',
    '',
    '## 附录 B · 演进史(只增不清)',
    '',
    '| 日期 | 变更 | 轮次 |',
    '|------|------|------|',
    `| ${report.generated_at.slice(0, 10)} | DDD 四维度审阅首版；契约 1.1.0，决策 D20 | add-008 |`,
    '',
    '## 附录 C · 数据来源与验证',
    '',
    `- **数据源:** \`${report.manifest_path}\`（模块职责 / 依赖边 / 功能域 / API / 实盘证据）。`,
    `- **审阅时间:** ${report.generated_at}；脚本版本随插件 \`package.json\`。`,
    '- **验证:** `npm run ddd:test`（脚本自测）；改造后重跑本审阅对比评分变化。',
    '',
  );

  writeFileSync(absPath, L.join('\n'), 'utf8');
  return absPath;
}

// ---------- 自测 ----------

function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ql-ddd-review-test-'));
  const failures = [];
  let assertCount = 0;
  const assert = (cond, msg) => {
    assertCount++;
    if (!cond) failures.push(msg);
  };

  try {
    // 构造一个有典型 DDD 问题的项目
    mkdirSync(join(sandbox, '.qiling', 'scan'), { recursive: true });
    mkdirSync(join(sandbox, '.qiling', 'planning'), { recursive: true });
    mkdirSync(join(sandbox, 'src', 'services'), { recursive: true });
    mkdirSync(join(sandbox, 'src', 'utils'), { recursive: true });
    mkdirSync(join(sandbox, 'src', 'domain', 'order'), { recursive: true });

    // 技术层命名的服务模块(触发 tech-layer-module)
    writeFileSync(join(sandbox, 'src', 'services', 'orderService.js'), 'export function placeOrder() {}\n', 'utf8');
    // 通用命名且被多模块依赖(触发 pseudo-shared-kernel)
    writeFileSync(join(sandbox, 'src', 'utils', 'helpers.js'), 'export const noop = () => {};\n', 'utf8');
    // 领域模块含聚合根(部分战术要素)
    writeFileSync(join(sandbox, 'src', 'domain', 'order', 'Order.js'), 'export class AggregateRoot {}\nexport class Order extends AggregateRoot {}\n', 'utf8');

    const manifest = {
      schema_version: '1.0',
      project: { name: 'demo', slug: 'demo', type: 'Node' },
      modules: [
        { id: 'order_service', name: '订单服务', path: 'src/services', responsibility: '处理订单创建与支付', depends_on: ['utils', 'domain_order'], evidence: 'src/services/orderService.js:1' },
        { id: 'domain_order', name: '订单领域', path: 'src/domain/order', responsibility: '订单聚合根与业务规则', depends_on: [], evidence: 'src/domain/order/Order.js:1' },
        { id: 'notify_service', name: '通知服务', path: 'src/application/notify', responsibility: '订单状态变更通知', depends_on: ['utils'], evidence: 'src/services/orderService.js:1' },
        { id: 'audit_service', name: '审计服务', path: 'src/application/audit', responsibility: '操作审计留痕', depends_on: ['utils'], evidence: 'src/services/orderService.js:1' },
        { id: 'utils', name: '通用工具', path: 'src/utils', responsibility: '通用工具函数', depends_on: [], evidence: 'src/utils/helpers.js:1' },
      ],
      features: [
        { feature: 'place-order', title: '下单', evidence: 'src/services/orderService.js:1', modules: ['order_service'] },
        { feature: 'purchase-history', title: '购买记录', evidence: 'src/domain/order/Order.js:1', modules: ['domain_order'] },
      ],
      apis: [],
    };
    writeFileSync(join(sandbox, '.qiling', 'scan', 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    const res = runDddReview({ root: sandbox });
    const report = JSON.parse(readFileSync(res.report_path, 'utf8'));

    assert(existsSync(res.report_path), '应产出 ddd-report.json');
    assert(existsSync(res.audit_path), '应产出 Markdown 审阅章');
    assert(report.dimensions_checked.length === 4, `默认应检测全部 4 个维度，实际 ${report.dimensions_checked.length}`);
    assert(typeof report.total_score === 'number' && report.total_score >= 0 && report.total_score <= 100, '综合得分应在 0-100');
    assert(report.finding_count >= 2, `应检出至少 2 个问题，实际 ${report.finding_count}`);

    const rules = new Set(report.findings.map((f) => f.rule));
    assert(rules.has('tech-layer-module'), '应检出技术层命名模块(services)');
    assert(rules.has('pseudo-shared-kernel'), '应检出伪共享内核(utils 被多模块依赖)');

    // 通用语言:order / purchase 同义词漂移
    assert(rules.has('synonym-drift'), '应检出同义词术语漂移(order/purchase)');

    // 分层:services 依赖 domain 是合法方向(application → domain),不应误报反向依赖
    assert(!rules.has('inverted-dependency'), '合法的 application→domain 依赖不应被误报为反向依赖');

    // 每个 finding 必须含四要素
    assert(report.findings.every((f) => f.dimension && f.rule && f.severity && f.where && f.what && f.suggestion), '每条问题必须含 dimension/rule/severity/where/what/suggestion');

    const audit = readFileSync(res.audit_path, 'utf8');
    assert(audit.includes('DDD 结构审阅') && audit.includes('综合得分'), 'Markdown 审阅章应含标题与得分');
    assert(audit.includes('不修改任何业务代码'), 'Markdown 审阅章应声明不改代码');
    assert(/^chapter-\d{2}-ddd-audit\.md$/.test(basename(res.audit_path)), '审阅章文件名应为 chapter-NN-ddd-audit.md');
    // 骨架必须满足 docsmap --check 的最小骨架(否则审阅一落盘就让文档树报漂移)
    for (const section of ['本章导学', '一、这个功能是什么', '二、快速上手', '三、使用说明', '本章小结', '附录 A', '附录 C']) {
      assert(audit.includes(section), `审阅章缺骨架节:${section}`);
    }

    // 重复审阅必须原地覆写同一章,不得每次新增一章
    const res3 = runDddReview({ root: sandbox });
    assert(res3.audit_path === res.audit_path, `重复审阅应覆写同一章,实际 ${basename(res3.audit_path)} vs ${basename(res.audit_path)}`);
    const auditCount = readdirSync(join(sandbox, '.qiling', 'docs', 'chapters')).filter((f) => /ddd-audit\.md$/.test(f)).length;
    assert(auditCount === 1, `chapters/ 下应只有 1 个审阅章,实际 ${auditCount}`);

    // ---- 行为封装检测(D24):TS 无修饰符方法必须被识别为行为 ----
    // 回归锁定:canCancel(): boolean { 这种最常见 TS 方法形态(无修饰符+返回类型注解)
    // 曾因正则只认修饰符开头而漏检,导致实体有行为仍被误报 anemic warning。
    const sandbox2 = mkdtempSync(join(tmpdir(), 'ql-ddd-behavior-test-'));
    try {
      mkdirSync(join(sandbox2, '.qiling', 'scan'), { recursive: true });
      mkdirSync(join(sandbox2, 'src', 'domain', 'a'), { recursive: true });
      mkdirSync(join(sandbox2, 'src', 'domain', 'b'), { recursive: true });
      // 文件 1:无修饰符方法 + 返回类型注解 + 构造函数(全部是真实项目最常见形态)
      writeFileSync(join(sandbox2, 'src', 'domain', 'a', 'OrderEntity.ts'),
        'export class Order {\n  id: string;\n  status: string;\n  canCancel(): boolean { return this.status === "pending"; }\n  constructor(id: string) { this.id = id; }\n}\n', 'utf8');
      // 文件 2/3:纯数据袋
      writeFileSync(join(sandbox2, 'src', 'domain', 'b', 'UserEntity.ts'),
        'export class UserEntity { id: string; name: string; }\n', 'utf8');
      writeFileSync(join(sandbox2, 'src', 'domain', 'b', 'ItemEntity.ts'),
        'export class ItemEntity { orderId: string; qty: number; }\n', 'utf8');
      writeFileSync(join(sandbox2, '.qiling', 'scan', 'manifest.json'), JSON.stringify({
        schema_version: '1.0', project: { name: 'beh' },
        modules: [
          { id: 'da', name: '域A', path: 'src/domain/a', responsibility: '订单实体', depends_on: [] },
          { id: 'db', name: '域B', path: 'src/domain/b', responsibility: '用户与条目实体', depends_on: [] },
        ], features: [], apis: [],
      }), 'utf8');
      const behRes = runDddReview({ root: sandbox2 });
      const behReport = JSON.parse(readFileSync(behRes.report_path, 'utf8'));
      const behStats = behReport.dimension_stats.find((d) => d.dimension === 'tactical').stats;
      assert(behStats.entityFilesWithBehavior === 1,
        `TS 无修饰符方法+返回类型注解必须被识别为行为(期望 entityFilesWithBehavior=1,实际 ${behStats.entityFilesWithBehavior})`);
      const behAnemic = behReport.findings.filter((f) => f.rule === 'anemic-domain');
      assert(behAnemic.length === 1 && behAnemic[0].severity === 'info',
        `1/3 实体有行为时应降级为 info(实际 ${behAnemic.length ? behAnemic[0].severity : '无 anemic 发现'})`);
      assert(!behAnemic[0].where.includes('OrderEntity'),
        '有行为的实体文件不得被点名(where 应只含数据袋文件)');
    } finally {
      rmSync(sandbox2, { recursive: true, force: true });
    }

    // 维度限定
    const res2 = runDddReview({ root: sandbox, dimensions: ['layering'] });
    const report2 = JSON.parse(readFileSync(res2.report_path, 'utf8'));
    assert(report2.dimensions_checked.length === 1 && report2.dimensions_checked[0] === 'layering', '限定维度应只检测 layering');

    // ---- 上下文子目录兜底识别(DDD 蓝图步骤 5) ----
    // 顶层模块无分层词,但 scripts/ 下有 engine/docs/infra 上下文子目录 → 不报 no-layer-structure,
    // 且文件级方向检查生效:engine 反向 import ../docs/ 应被检出 inverted-dependency
    const sb3 = mkdtempSync(join(tmpdir(), 'ql-ddd-subdir-test-'));
    try {
      mkdirSync(join(sb3, '.qiling', 'scan'), { recursive: true });
      mkdirSync(join(sb3, 'scripts', 'engine'), { recursive: true });
      mkdirSync(join(sb3, 'scripts', 'docs'), { recursive: true });
      mkdirSync(join(sb3, 'scripts', 'infra'), { recursive: true });
      writeFileSync(join(sb3, 'scripts', 'engine', 'core.mjs'), "import { x } from '../docs/render.mjs';\nexport const run = () => x;\n", 'utf8');
      writeFileSync(join(sb3, 'scripts', 'docs', 'render.mjs'), 'export const x = 1;\n', 'utf8');
      writeFileSync(join(sb3, 'scripts', 'infra', 'util.mjs'), 'export const u = 2;\n', 'utf8');
      writeFileSync(join(sb3, '.qiling', 'scan', 'manifest.json'), JSON.stringify({
        schema_version: '1.0', project: { name: 'sub' },
        modules: [{ id: 'scripts', name: '脚本', path: 'scripts', responsibility: '全部脚本', depends_on: [] }],
        features: [], apis: [],
      }), 'utf8');
      const subRes = runDddReview({ root: sb3, dimensions: ['layering'] });
      const subReport = JSON.parse(readFileSync(subRes.report_path, 'utf8'));
      const subRules = subReport.findings.map((f) => f.rule);
      assert(!subRules.includes('no-layer-structure'),
        '上下文子目录分层存在时不得报 no-layer-structure');
      assert(subRules.includes('inverted-dependency'),
        'engine 反向 import ../docs/ 必须检出 inverted-dependency,实际 findings:' + subRules.join(','));
      const subLayer = subReport.dimension_stats.find((d) => d.dimension === 'layering');
      assert(subLayer.stats && subLayer.stats.layers && subLayer.stats.layers.includes('domain'),
        '兜底识别应产出 layers 统计(含 domain),实际 ' + JSON.stringify(subLayer.stats));
    } finally {
      rmSync(sb3, { recursive: true, force: true });
    }

    // manifest 缺失应显式报错
    let threw = false;
    try { runDddReview({ root: join(sandbox, 'nonexistent') }); } catch { threw = true; }
    assert(threw, 'manifest.json 缺失必须抛错并提示先跑 /ql-scan');

    // ---- 依赖铁律:跨模块私有 import(D28) ----
    // 目标模块存在 public/ 却绕过它直连 domain → critical;
    // 目标模块无 public/ → info(提示建契约,不判违规);
    // 同模块内部访问 domain、纯类型导入、走 public/ → 均不报。
    const sb4 = mkdtempSync(join(tmpdir(), 'ql-ddd-cross-import-test-'));
    try {
      mkdirSync(join(sb4, '.qiling', 'scan'), { recursive: true });
      // 模块 combat:有 public/ 契约目录 + domain 私有实现
      mkdirSync(join(sb4, 'src', 'combat', 'public'), { recursive: true });
      mkdirSync(join(sb4, 'src', 'combat', 'domain'), { recursive: true });
      mkdirSync(join(sb4, 'src', 'combat', 'infrastructure'), { recursive: true });
      writeFileSync(join(sb4, 'src', 'combat', 'public', 'combat-api.ts'),
        'export interface CombatView { id: string }\n', 'utf8');
      writeFileSync(join(sb4, 'src', 'combat', 'domain', 'Battle.ts'),
        'export class Battle {}\n', 'utf8');
      writeFileSync(join(sb4, 'src', 'combat', 'infrastructure', 'BattleRepo.ts'),
        'export class BattleRepo {}\n', 'utf8');
      // 模块 adventure:有 public/ 契约目录
      mkdirSync(join(sb4, 'src', 'adventure', 'public'), { recursive: true });
      mkdirSync(join(sb4, 'src', 'adventure', 'domain'), { recursive: true });
      writeFileSync(join(sb4, 'src', 'adventure', 'public', 'adventure-api.ts'),
        'export interface AdventureView { id: string }\n', 'utf8');
      writeFileSync(join(sb4, 'src', 'adventure', 'domain', 'Team.ts'),
        'export class Team {}\n', 'utf8');
      // 违规:adventure 直连 combat 的 domain 与 infrastructure
      writeFileSync(join(sb4, 'src', 'adventure', 'domain', 'BattleBridge.ts'),
        [
          "import { Battle } from '../../combat/domain/Battle.ts';",
          "import { BattleRepo } from '../../combat/infrastructure/BattleRepo.ts';",
          'export const bridge = () => new Battle();',
          '',
        ].join('\n'), 'utf8');
      // 合法:走 combat 的 public/、同模块内部访问 domain、纯类型导入
      writeFileSync(join(sb4, 'src', 'adventure', 'domain', 'Legit.ts'),
        [
          "import type { CombatView } from '../../combat/public/combat-api.ts';",
          "import { Team } from './Team.ts';",
          'export const use = (v: CombatView) => new Team();',
          '',
        ].join('\n'), 'utf8');
      // 目标模块无 public/:应只报 info
      mkdirSync(join(sb4, 'src', 'progression', 'domain'), { recursive: true });
      writeFileSync(join(sb4, 'src', 'progression', 'domain', 'Unlock.ts'),
        'export class Unlock {}\n', 'utf8');
      writeFileSync(join(sb4, 'src', 'adventure', 'domain', 'ProgBridge.ts'),
        "import { Unlock } from '../../progression/domain/Unlock.ts';\nexport const u = new Unlock();\n", 'utf8');

      writeFileSync(join(sb4, '.qiling', 'scan', 'manifest.json'), JSON.stringify({
        schema_version: '1.0', project: { name: 'cross' },
        modules: [
          { id: 'combat', name: '战斗', path: 'src/combat', responsibility: '战斗结算与调度', depends_on: [] },
          { id: 'adventure', name: '冒险', path: 'src/adventure', responsibility: '冒险局内流程', depends_on: [] },
          { id: 'progression', name: '成长', path: 'src/progression', responsibility: '局外解锁', depends_on: [] },
        ],
        features: [], apis: [],
      }), 'utf8');

      const crossRes = runDddReview({ root: sb4, dimensions: ['layering'] });
      const crossReport = JSON.parse(readFileSync(crossRes.report_path, 'utf8'));
      const crossFindings = crossReport.findings.filter((f) => f.rule === 'cross-module-private-import');

      const crit = crossFindings.filter((f) => f.severity === 'critical');
      assert(crit.length === 2,
        `绕过 public/ 直连对方 domain/infrastructure 应报 2 条 critical,实际 ${crit.length}:` +
        crossFindings.map((f) => `${f.severity}@${f.where}`).join(','));
      assert(crit.every((f) => f.where.includes('BattleBridge.ts')),
        '违规证据应定位到 BattleBridge.ts 的具体行,实际 ' + crit.map((f) => f.where).join(','));
      assert(crit.every((f) => /:\d+$/.test(f.where)),
        '违规证据必须带行号(file:line),实际 ' + crit.map((f) => f.where).join(','));
      assert(!crossFindings.some((f) => f.where.includes('Legit.ts')),
        '走 public/ 契约、同模块内部访问与纯类型导入均不得被报,实际误报 ' +
        crossFindings.filter((f) => f.where.includes('Legit.ts')).map((f) => f.what).join(','));
      const infoFinding = crossFindings.filter((f) => f.severity === 'info');
      assert(infoFinding.length === 1 && infoFinding[0].where.includes('ProgBridge.ts'),
        '目标模块无 public/ 时应降级 info 并提示建契约,实际 ' + JSON.stringify(infoFinding.map((f) => f.severity + '@' + f.where)));

      // 规则归属 layering 维度,且统计可见
      const crossLayerStat = crossReport.dimension_stats.find((d) => d.dimension === 'layering');
      assert(crossLayerStat.stats && crossLayerStat.stats.crossModule && crossLayerStat.stats.crossModule.filesScanned > 0,
        'layering 统计应包含 crossModule.filesScanned,实际 ' + JSON.stringify(crossLayerStat.stats));
      assert(crossLayerStat.stats.crossModule.modulesWithPublic === 2,
        '应识别出 2 个含 public/ 的模块(combat/adventure),实际 ' + crossLayerStat.stats.crossModule.modulesWithPublic);
    } finally {
      rmSync(sb4, { recursive: true, force: true });
    }

    // ---- 功能级 DDD 适配判定(D22 两轴;D24 三档) ----
    // 用例 1(调查结论锚定):订单履约审批——业务行为 + 不变式 + 状态流转 + 多入口 → full(核心域)
    const fitHigh = assessDddFit({
      root: sandbox,
      feature: '订单履约审批,状态流转涉及不变式与多租户权限,需要聚合根守住一致性',
      endpoints: ['a', 'b', 'c', 'd'],
      entities: ['Order', 'Delivery', 'Payment'],
    });
    assert(fitHigh.verdict === 'full', `订单履约应判定 full(核心域),实际 ${fitHigh.verdict}`);
    assert(fitHigh.scores.domain >= 50 && fitHigh.scores.entry >= 50,
      `full 需两轴均 ≥50,实际 domain=${fitHigh.scores.domain} entry=${fitHigh.scores.entry}`);
    assert(fitHigh.signals.some((s) => s.axis === 'domain' && s.kind === 'text'), '领域化轴应产出文本信号(中文关键词必须能命中,不得受 \\b 词边界影响)');
    assert(fitHigh.signals.some((s) => s.axis === 'entry' && s.kind === 'scale'), '收束轴应产出端点规模信号');
    assert(fitHigh.signals.some((s) => s.axis === 'domain' && s.kind === 'structure'), '领域化轴应产出结构信号(既有代码分层情况)');

    // 用例 2:导出任务带状态机——只有复杂度、无领域语义 → 收束轴弱/领域轴弱,不得判 full(D24 关键回归)
    const fitTech = assessDddFit({
      root: sandbox,
      feature: '导出任务重试状态机与并发冲突处理',
      endpoints: ['retry', 'status', 'list'],
      entities: ['ExportTask'],
    });
    assert(fitTech.verdict !== 'full',
      `技术支撑模块(导出任务状态机)不应判 full,实际 ${fitTech.verdict}`);

    // 用例 3:订单报表——领域词有但纯只读 → 收束轴受抑,至多 light
    const fitReport = assessDddFit({
      root: sandbox,
      feature: '订单报表查询与导出,只读浏览',
      endpoints: ['report'],
      entities: ['Order'],
    });
    assert(fitReport.verdict === 'avoid' || fitReport.verdict === 'light',
      `只读报表应判 avoid/light,实际 ${fitReport.verdict}`);

    // 用例 4:纯 CRUD + 单点改动 → avoid
    const fitLow = assessDddFit({ root: sandbox, feature: '给按钮加个配置项,纯CRUD文案调整', endpoints: ['x'] });
    assert(fitLow.verdict === 'avoid', `纯 CRUD 小改动应判定 avoid,实际 ${fitLow.verdict}`);

    // 空输入:不得抛错,置信度应为 low
    const fitEmpty = assessDddFit({ root: join(sandbox, 'nonexistent') });
    assert(fitEmpty.verdict === 'avoid' && fitEmpty.confidence === 'low', '无 feature 且无 manifest 时应低置信度且不引入');
    assert(fitEmpty.signals.some((s) => s.reason.includes('未跑 /ql-scan')), '缺 manifest 应显式提示结构信号缺失');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    console.log(`✅ scripts/ddd-review.mjs 自测全部通过(${assertCount} 项断言)`);
    process.exit(0);
  } else {
    console.error('❌ scripts/ddd-review.mjs 自测失败:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

// ---------- CLI ----------

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--assess') opts.assess = true;
    else if (a === '--feature' && argv[i + 1]) opts.feature = argv[++i];
    else if (a === '--endpoints' && argv[i + 1]) opts.endpoints = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--entities' && argv[i + 1]) opts.entities = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
    else if (a === '--manifest' && argv[i + 1]) opts.manifest = argv[++i];
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = argv[++i];
    else if (a === '--dimensions' && argv[i + 1]) opts.dimensions = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '-h' || a === '--help') opts.help = true;
  }
  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      '用法:',
      '  node scripts/ddd-review.mjs [--root <dir>] [--manifest <path>] [--out-dir <dir>]',
      '                              [--dimensions boundaries,layering,tactical,ubiquitous] [--json]',
      '  node scripts/ddd-review.mjs --assess --feature "<功能描述>" [--endpoints a,b] [--entities X,Y] [--json]',
      '  node scripts/ddd-review.mjs --self-test',
    ].join('\n'));
    process.exit(0);
  }
  if (opts.selfTest) runSelfTest();

  // 功能级 DDD 适配判定(D22):只出信号与建议,不改任何文件
  if (opts.assess) {
    const result = assessDddFit(opts);
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      const label = { full: '全套 DDD(核心域:领域成立且需收束)', light: '轻量 DDD(支撑域:仅一轴达标,简单模型+单收束点)', avoid: '不引入 DDD(通用域/CRUD/技术模块)' }[result.verdict];
      const axisLabel = { domain: '领域化', entry: '收束' };
      console.log(`DDD 适配判定:${label}(领域化 ${result.scores.domain} / 收束 ${result.scores.entry},置信度 ${result.confidence})`);
      if (result.signals.length > 0) {
        console.log('  信号:');
        for (const s of result.signals) console.log(`    [${axisLabel[s.axis]}·${s.kind}] ${s.weight >= 0 ? '+' : ''}${s.weight}  ${s.reason}`);
      }
      console.log(`  注:${result.note}`);
    }
    process.exit(0);
  }

  try {
    const summary = runDddReview(opts);
    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`✅ DDD 结构审阅完成：综合得分 ${summary.total_score}/100（等级 ${summary.grade}）`);
      console.log(`   - 问题总数: ${summary.finding_count}（严重 ${summary.severity_counts.critical} / 警告 ${summary.severity_counts.warning} / 提示 ${summary.severity_counts.info}）`);
      console.log(`   - 维度得分: ${Object.entries(summary.scores).map(([k, v]) => `${k}=${v}`).join(', ')}`);
      console.log(`   - 机读报告: ${summary.report_path}`);
      console.log(`   - 审阅章节: ${summary.audit_path}`);
    }
    process.exit(0);
  } catch (err) {
    console.error(`❌ DDD 结构审阅失败: ${err.message}`);
    process.exit(1);
  }
}
