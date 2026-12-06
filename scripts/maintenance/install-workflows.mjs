#!/usr/bin/env node
/**
 * 器灵 ZCode 动态工作流投放器(add-008,决策 D21)。
 *
 * 要解决的问题:
 *   ZCode 的动态工作流发现机制只扫描两处 —— 项目级 `.zcode/workflows/` 与全局级
 *   `~/.zcode/workflows/`(官方 dynamic-workflows 技能 §16.5 明确写死),**不扫描插件包**
 *   的 `templates/workflows/`。所以模板放在插件里,用户在 ZCode 工作流列表中永远看不到,
 *   只能靠 `/ql-*` 技能引导 `CreateWorkflow({ path })` 间接触发。
 *
 * 为什么需要"稳定入口":
 *   插件从 marketplace 安装时落在带版本号的缓存路径下
 *   (`~/.zcode/cli/plugins/cache/<marketplace>/<plugin>/<version>/`),版本一升路径就变。
 *   若把该绝对路径直接烘焙进全局工作流,升级后工作流会**静默失效**(路径不存在,
 *   调用即报错,而用户不会立刻发现)。
 *
 *   因此本脚本引入一层不含版本号的稳定入口:
 *
 *     ~/.zcode/qiling/
 *       ├── root.json            # 当前插件根 + 版本(升级后只需重写此文件)
 *       └── scripts/*.mjs        # 转发器 shim,把调用转发给 root.json 指向的真实脚本
 *
 *   全局工作流模板里的 `__QL_PLUGIN_ROOT__` 被替换为 `~/.zcode/qiling`(绝对路径,
 *   不含版本号),于是:
 *     - 插件升级 → 重跑一次 `--refresh` 只更新 root.json,工作流文件无需改动
 *     - 目标项目不需要有自己的 `scripts/` 目录
 *     - 工作流文件不含任何版本号,永不因升级而失效
 *
 * 严格零 npm 运行时依赖(仅使用 node: 内置模块),符合宪法技术栈红线。
 *
 * 用法:
 *   node scripts/install-workflows.mjs                 投放到 ~/.zcode/workflows/(全局,默认)
 *   node scripts/install-workflows.mjs --refresh       仅刷新稳定入口 root.json(插件升级后)
 *   node scripts/install-workflows.mjs --check         漂移检测(不一致退出 1)
 *   node scripts/install-workflows.mjs --remove        移除已投放的器灵工作流与稳定入口
 *   node scripts/install-workflows.mjs --scope project 改投到 <root>/.zcode/workflows/(仅本机可用)
 *   node scripts/install-workflows.mjs --self-test     临时目录端到端自测
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join, resolve, isAbsolute, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir, tmpdir } from 'node:os';

const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEMPLATES_DIR = join(PLUGIN_ROOT, 'templates', 'workflows');
const PLACEHOLDER = '__QL_PLUGIN_ROOT__';
const STABLE_DIR_NAME = 'qiling';
const MANIFEST_NAME = 'manifest.json';

/**
 * 转发器 shim 模板:把调用原样转发给 root.json 指向的真实脚本(D27/DDD 蓝图步骤 2)。
 * relPath 内嵌生成(如 "engine/build-prep.mjs")——scripts/ 物理拆上下文子目录后,
 * basename 不再唯一对应 scripts/ 直属文件,转发必须携带子路径。
 */
const SHIM_TEMPLATE = `#!/usr/bin/env node
// 器灵工作流稳定入口转发器 —— 由 scripts/maintenance/install-workflows.mjs 生成,请勿手改。
// 存在意义:全局工作流文件不含插件版本号,插件升级只需重写同目录 root.json。
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
// 镜像子目录深度不定,root.json 靠向上查找定位(最多 6 层)
let rootJsonPath = '';
let dir = dirname(self);
for (let i = 0; i < 6; i++) {
  const candidate = join(dir, 'root.json');
  if (existsSync(candidate)) { rootJsonPath = candidate; break; }
  const parent = dirname(dir);
  if (parent === dir) break;
  dir = parent;
}
if (!rootJsonPath) {
  console.error('[器灵] 稳定入口损坏:向上查找未找到 root.json(起始 ' + dirname(self) + ')');
  process.exit(1);
}
let pluginRoot = '';
try {
  pluginRoot = JSON.parse(readFileSync(rootJsonPath, 'utf8')).plugin_root || '';
} catch (err) {
  console.error('[器灵] 稳定入口损坏,无法读取 ' + rootJsonPath + ':' + err.message);
  process.exit(1);
}
const relPath = '__QL_REL_PATH__';
const target = join(pluginRoot, 'scripts', relPath);
const result = spawnSync(process.execPath, [target, ...process.argv.slice(2)], { stdio: 'inherit' });
if (result.error) {
  console.error('[器灵] 转发失败(' + target + '):' + result.error.message);
  console.error('        修复:重跑 node <插件>/scripts/maintenance/install-workflows.mjs --refresh');
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
`;

function shimSource(relPath) {
  return SHIM_TEMPLATE.replace("'__QL_REL_PATH__'", JSON.stringify(relPath));
}

function toPosix(p) {
  return p.replace(/\\/g, '/').replace(/\/+$/, '');
}

function toAbsDir(p) {
  return isAbsolute(p) ? resolve(p) : resolve(process.cwd(), p);
}

/** 稳定入口目录:~/.zcode/qiling */
function stableRootFor(home) {
  return join(home, '.zcode', STABLE_DIR_NAME);
}

function listTemplates() {
  if (!existsSync(TEMPLATES_DIR)) return [];
  return readdirSync(TEMPLATES_DIR).filter((f) => f.endsWith('.dwf.ts')).sort();
}

/** 从模板里提取被引用的插件脚本相对路径(含上下文子目录,如 engine/build-prep.mjs;去重排序) */
export function collectScriptNames(templateSources) {
  const names = new Set();
  const re = new RegExp(`${PLACEHOLDER}/scripts/([A-Za-z0-9._/-]+\\.mjs)`, 'g');
  for (const src of templateSources) {
    for (const m of src.matchAll(re)) names.add(m[1]);
  }
  return [...names].sort();
}

/**
 * 把模板渲染为可运行版本。
 * 需要替换两处,且**不能**碰 resolveScript 里的 `const marker: string = "__QL_PLUGIN_ROOT__";`
 * (那是占位符回退判定的字面量,替换掉会让解析逻辑失效;
 *  显式 `: string` 注解不可省——省略后 TS 字面量狭窄推断会让渲染后的
 *  `QL_PLUGIN_ROOT === marker` 变成两个不重叠字面量类型比较,TS2367 编译失败):
 *   1. `const QL_PLUGIN_ROOT = "__QL_PLUGIN_ROOT__";`  → 稳定入口 / 真实插件根
 *   2. 元数据 args 里的 `default: __QL_PLUGIN_ROOT__/scripts/x.mjs` → 同上(便于宿主列表显示)
 */
export function renderTemplate(raw, root) {
  const normalized = toPosix(root);
  return raw
    .replace(
      `const QL_PLUGIN_ROOT = "${PLACEHOLDER}";`,
      `const QL_PLUGIN_ROOT = "${normalized}";`,
    )
    .replace(
      new RegExp(`(default:\\s*)${PLACEHOLDER}/scripts/`, 'g'),
      `$1${normalized}/scripts/`,
    );
}

function resolveTargetDir({ scope, root, home }) {
  if (scope === 'project') return join(toAbsDir(root || process.cwd()), '.zcode', 'workflows');
  return join(home, '.zcode', 'workflows');
}

function readPluginVersion() {
  try {
    return JSON.parse(readFileSync(join(PLUGIN_ROOT, 'package.json'), 'utf8')).version || null;
  } catch {
    return null;
  }
}

function readJsonFile(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** 写稳定入口:root.json + scripts/*.mjs 转发器 */
function writeStableEntry({ stableDir, pluginRoot, scriptNames, scope }) {
  const scriptsDir = join(stableDir, 'scripts');
  mkdirSync(scriptsDir, { recursive: true });

  const rootJson = {
    generator: '器灵 scripts/install-workflows.mjs',
    plugin_root: toPosix(pluginRoot),
    plugin_version: readPluginVersion(),
    scope,
    scripts: scriptNames,
  };
  writeFileSync(join(stableDir, 'root.json'), JSON.stringify(rootJson, null, 2) + '\n', 'utf8');

  for (const relPath of scriptNames) {
    // 镜像源码子目录结构:模板 args default 渲染为「稳定入口 + 完整子路径」,
    // 稳定入口必须按 relPath 建子目录,否则渲染路径不存在(实测 Cannot find module)。
    const dest = join(scriptsDir, relPath);
    const source = shimSource(relPath);
    if (!existsSync(dest) || readFileSync(dest, 'utf8') !== source) {
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, source, 'utf8');
    }
  }
  return rootJson;
}

function writeManifest({ dir, scope, pluginRoot, templates }) {
  mkdirSync(dir, { recursive: true });
  const manifest = {
    generator: '器灵 scripts/install-workflows.mjs',
    plugin_root: toPosix(pluginRoot),
    plugin_version: readPluginVersion(),
    scope,
    workflows: templates,
  };
  writeFileSync(join(dir, MANIFEST_NAME), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

/**
 * 执行投放 / 检查 / 移除。
 * @param {object} opts
 * @param {'global'|'project'} [opts.scope] 默认 global
 * @param {'install'|'check'|'remove'|'refresh'} [opts.mode]
 * @param {string} [opts.root] 项目根(仅 project 作用域)
 * @param {string} [opts.home] 覆盖 home 目录(自测用)
 * @param {string} [opts.pluginRoot] 覆盖插件根(自测用)
 */
export function runInstall({
  scope = 'global',
  root,
  mode = 'install',
  home = homedir(),
  pluginRoot = PLUGIN_ROOT,
} = {}) {
  const templates = listTemplates();
  if (templates.length === 0) throw new Error(`未找到任何 .dwf.ts 模板:${TEMPLATES_DIR}`);

  const sources = new Map(templates.map((n) => [n, readFileSync(join(TEMPLATES_DIR, n), 'utf8')]));
  const scriptNames = collectScriptNames([...sources.values()]);
  const targetDir = resolveTargetDir({ scope, root, home });
  const stableDir = stableRootFor(home);

  // 全局模式:工作流里的插件根指向稳定入口;项目级:指向真实插件根(带版本号,仅本机可用)
  const renderedRoot = scope === 'project' ? pluginRoot : stableDir;

  const result = {
    scope,
    mode,
    target_dir: targetDir,
    stable_dir: stableDir,
    plugin_root: toPosix(pluginRoot),
    rendered_root: toPosix(renderedRoot),
    installed: [],
    unchanged: [],
    drifted: [],
    removed: [],
    missing_placeholder: [],
    scripts: scriptNames,
  };

  if (mode === 'remove') {
    // 只删清单登记过的文件,绝不碰用户自己的工作流
    const manifestPath = join(scope === 'project' ? targetDir : stableDir, MANIFEST_NAME);
    const manifest = readJsonFile(manifestPath);
    const owned = new Set(manifest?.workflows ?? templates);

    if (existsSync(targetDir)) {
      for (const name of owned) {
        const dest = join(targetDir, name);
        if (existsSync(dest)) {
          rmSync(dest, { force: true });
          result.removed.push(name);
        }
      }
      try {
        if (readdirSync(targetDir).length === 0) rmSync(targetDir, { recursive: true, force: true });
      } catch { /* 目录非空或不可删时保留 */ }
    }

    if (scope === 'project') {
      if (existsSync(manifestPath)) {
        rmSync(manifestPath, { force: true });
        result.removed.push(MANIFEST_NAME);
      }
    } else if (existsSync(stableDir)) {
      rmSync(stableDir, { recursive: true, force: true });
      result.removed.push('.zcode/qiling/');
    }
    return result;
  }

  if (mode === 'refresh') {
    const current = readJsonFile(join(stableDir, 'root.json'));
    if (!current) throw new Error(`稳定入口不存在,请先运行一次完整投放:${stableDir}`);
    result.previous = current;

    // 1) 重写稳定入口(root.json + 转发器)——工作流文件引用稳定入口,设计上不随升级改动
    result.refreshed = writeStableEntry({ stableDir, pluginRoot, scriptNames, scope: current.scope ?? 'global' });

    // 2) 模板内容漂移检测与自动补投(D27):消除"root.json 新、模板旧"的半更新状态。
    //    插件升级若改了模板本身,只跑 refresh 会导致全局工作流仍是旧逻辑;
    //    因此 refresh 顺带按当前插件模板对比磁盘,有漂移直接补写。
    if (existsSync(targetDir)) {
      for (const [name, src] of sources) {
        if (!src.includes(`const QL_PLUGIN_ROOT = "${PLACEHOLDER}";`)) continue;
        const rendered = renderTemplate(src, renderedRoot);
        const dest = join(targetDir, name);
        if (existsSync(dest) && readFileSync(dest, 'utf8') === rendered) {
          result.unchanged.push(name);
          continue;
        }
        mkdirSync(targetDir, { recursive: true });
        writeFileSync(dest, rendered, 'utf8');
        result.drifted.push(`${name}(内容漂移,已自动补投)`);
      }
    }
    return result;
  }

  for (const [name, src] of sources) {
    if (!src.includes(`const QL_PLUGIN_ROOT = "${PLACEHOLDER}";`)) {
      result.missing_placeholder.push(name);
      continue;
    }
    const rendered = renderTemplate(src, renderedRoot);
    const dest = join(targetDir, name);

    if (mode === 'check') {
      if (!existsSync(dest)) {
        result.drifted.push(`${name}(未投放)`);
      } else if (readFileSync(dest, 'utf8') !== rendered) {
        result.drifted.push(`${name}(内容漂移)`);
      } else {
        result.unchanged.push(name);
      }
      continue;
    }

    if (existsSync(dest) && readFileSync(dest, 'utf8') === rendered) {
      result.unchanged.push(name);
      continue;
    }
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(dest, rendered, 'utf8');
    result.installed.push(name);
  }

  if (mode === 'check') {
    // 稳定入口健康度:root.json 存在、插件根仍有效、版本一致、shim 齐全
    if (scope === 'global') {
      const rootJson = readJsonFile(join(stableDir, 'root.json'));
      if (!rootJson) {
        result.drifted.push('稳定入口 root.json 缺失(请重跑投放)');
      } else {
        if (!existsSync(join(rootJson.plugin_root, 'scripts'))) {
          result.drifted.push(`root.json 指向的插件根已失效:${rootJson.plugin_root}`);
        }
        if (rootJson.plugin_version !== readPluginVersion()) {
          result.drifted.push(
            `插件版本已变更(${rootJson.plugin_version} → ${readPluginVersion()}),请运行 --refresh`,
          );
        }
        for (const s of scriptNames) {
          const shimPath = join('scripts', s);
          if (!existsSync(join(stableDir, shimPath))) result.drifted.push(`稳定入口缺少转发器:${s}`);
        }
      }
    }
    return result;
  }

  // 完整投放:先写稳定入口,再写清单
  if (scope === 'global') {
    result.stable_entry = writeStableEntry({ stableDir, pluginRoot, scriptNames, scope });
    writeManifest({ dir: stableDir, scope, pluginRoot, templates });
  } else {
    writeManifest({ dir: targetDir, scope, pluginRoot, templates });
  }

  return result;
}

/** 端到端临时目录自测(--self-test) */
function runSelfTest() {
  const sandbox = mkdtempSync(join(tmpdir(), 'ql-install-workflows-test-'));
  const failures = [];
  const assert = (cond, msg) => {
    if (!cond) failures.push(msg);
  };
  const fakeHome = join(sandbox, 'home');
  const fakePluginRoot = join(sandbox, 'fake-plugin');
  // --check 会验证 root.json 指向的插件根仍存在,故先造出 scripts/ 目录
  mkdirSync(join(fakePluginRoot, 'scripts'), { recursive: true });
  const expectedTemplates = listTemplates();
  const count = expectedTemplates.length;

  try {
    // 1. 全局投放(默认作用域)
    const installed = runInstall({ scope: 'global', mode: 'install', home: fakeHome, pluginRoot: fakePluginRoot });
    const targetDir = join(fakeHome, '.zcode', 'workflows');
    const stableDir = join(fakeHome, '.zcode', STABLE_DIR_NAME);
    assert(installed.installed.length === count, `期望投放 ${count} 套模板,实际 ${installed.installed.length}`);
    assert(existsSync(join(targetDir, 'ql-build.dwf.ts')), 'ql-build.dwf.ts 应已落盘');
    assert(existsSync(join(stableDir, 'root.json')), '稳定入口 root.json 应已生成');
    assert(existsSync(join(stableDir, MANIFEST_NAME)), '清单文件应已落盘');

    // 2. 占位符替换为稳定入口(不含版本号),而非真实插件根
    const buildSrc = readFileSync(join(targetDir, 'ql-build.dwf.ts'), 'utf8');
    assert(buildSrc.includes(`const QL_PLUGIN_ROOT = "${toPosix(stableDir)}";`),
      '占位符应替换为稳定入口路径');
    assert(!buildSrc.includes(toPosix(fakePluginRoot)), '全局工作流不得烘焙真实插件根(升级会失效)');
    assert(buildSrc.includes(`const marker: string = "${PLACEHOLDER}";`), '解析函数的回退判定字面量必须保留');
    // 回归锁定(bugfix-002):无注解形式经渲染后触发 TS2367(字面量狭窄推断使
    // QL_PLUGIN_ROOT === marker 成为无重叠类型比较),任何模板回归到无注解形式都必须在此变红
    for (const name of expectedTemplates) {
      const src = readFileSync(join(targetDir, name), 'utf8');
      assert(src.includes(`const marker: string = "${PLACEHOLDER}";`),
        `${name} 的占位符守卫必须带 : string 注解(渲染后 TS2367 回归)`);
      assert(!src.includes(`const marker = "${PLACEHOLDER}";`),
        `${name} 不得出现无注解占位符守卫(渲染后 TS2367 回归)`);
    }

    // 3. 稳定入口内容:root.json 指向真实插件根,转发器按脚本名生成
    const rootJson = JSON.parse(readFileSync(join(stableDir, 'root.json'), 'utf8'));
    assert(rootJson.plugin_root === toPosix(fakePluginRoot), 'root.json 应记录真实插件根');
    for (const s of installed.scripts) {
      assert(existsSync(join(stableDir, 'scripts', s)), `应生成镜像转发器 ${s}`);
    }

    // 4. 幂等
    const again = runInstall({ scope: 'global', mode: 'install', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(again.installed.length === 0 && again.unchanged.length === count, '二次投放应全部 unchanged');

    // 5. --check 无漂移
    const clean = runInstall({ scope: 'global', mode: 'check', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(clean.drifted.length === 0, `--check 不应报漂移,实际:${clean.drifted.join(', ')}`);

    // 6. 篡改工作流 → 检出漂移
    writeFileSync(join(targetDir, 'ql-build.dwf.ts'), 'tampered\n', 'utf8');
    const drift = runInstall({ scope: 'global', mode: 'check', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(drift.drifted.some((d) => d.includes('ql-build.dwf.ts')), '篡改后 --check 必须检出漂移');
    runInstall({ scope: 'global', mode: 'install', home: fakeHome, pluginRoot: fakePluginRoot });

    // 7. 插件升级模拟:root.json 版本过期 → --check 报漂移,--refresh 修好
    const stale = { ...rootJson, plugin_version: '0.0.1-ancient' };
    writeFileSync(join(stableDir, 'root.json'), JSON.stringify(stale, null, 2), 'utf8');
    const versionDrift = runInstall({ scope: 'global', mode: 'check', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(versionDrift.drifted.some((d) => d.includes('插件版本已变更')), '版本过期时 --check 必须报漂移');
    const refreshed = runInstall({ scope: 'global', mode: 'refresh', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(refreshed.refreshed.plugin_version !== '0.0.1-ancient', '--refresh 应重写为当前版本');
    const afterRefresh = runInstall({ scope: 'global', mode: 'check', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(afterRefresh.drifted.length === 0, `--refresh 后应无漂移,实际:${afterRefresh.drifted.join(', ')}`);

    // 7b. refresh 的模板漂移自动补投(D27):篡改模板内容后只跑 refresh,应自动补写而非留半更新
    writeFileSync(join(targetDir, 'ql-fix.dwf.ts'), 'stale-template\n', 'utf8');
    const refreshDrift = runInstall({ scope: 'global', mode: 'refresh', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(refreshDrift.drifted.some((d) => d.includes('ql-fix.dwf.ts') && d.includes('自动补投')),
      'refresh 应检出模板内容漂移并自动补投,实际 drifted:' + JSON.stringify(refreshDrift.drifted));
    const fixed = readFileSync(join(targetDir, 'ql-fix.dwf.ts'), 'utf8');
    assert(fixed.includes('const QL_PLUGIN_ROOT ='), '补投后的文件应是渲染后的模板而非残留旧内容');
    const afterDrift = runInstall({ scope: 'global', mode: 'check', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(afterDrift.drifted.length === 0, `refresh 自动补投后 --check 应无漂移,实际:${afterDrift.drifted.join(', ')}`);

    // 8. 移除:只删自己投放的文件,用户工作流保留
    const userWf = join(targetDir, 'my-own.dwf.ts');
    writeFileSync(userWf, '// user workflow\n', 'utf8');
    const removed = runInstall({ scope: 'global', mode: 'remove', home: fakeHome, pluginRoot: fakePluginRoot });
    assert(removed.removed.length === count + 1,
      `移除应清理 ${count} 套模板 + 稳定入口(共 ${count + 1} 项),实际 ${removed.removed.length}`);
    assert(!existsSync(join(targetDir, 'ql-build.dwf.ts')), '移除后模板应不存在');
    assert(existsSync(userWf), '移除不得删除用户自己的工作流');
    assert(!existsSync(stableDir), '移除应清理稳定入口目录');

    // 9. 项目级作用域:烘焙真实插件根(仅本机可用)
    const projectRoot = join(sandbox, 'proj');
    const projRes = runInstall({ scope: 'project', mode: 'install', root: projectRoot, home: fakeHome, pluginRoot: fakePluginRoot });
    const projSrc = readFileSync(join(projectRoot, '.zcode', 'workflows', 'ql-build.dwf.ts'), 'utf8');
    assert(projRes.installed.length === count, '项目级投放应写入全部模板');
    assert(projSrc.includes(`const QL_PLUGIN_ROOT = "${toPosix(fakePluginRoot)}";`),
      '项目级投放应烘焙真实插件根');
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }

  if (failures.length === 0) {
    console.log(`✅ scripts/install-workflows.mjs 自测全部通过(${count} 套模板 / 全局+项目双作用域)`);
    process.exit(0);
  }
  console.error('❌ scripts/install-workflows.mjs 自测失败:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

function parseCliArgs(argv) {
  const opts = { scope: 'global', mode: 'install' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') opts.selfTest = true;
    else if (a === '--check') opts.mode = 'check';
    else if (a === '--remove') opts.mode = 'remove';
    else if (a === '--refresh') opts.mode = 'refresh';
    else if (a === '--scope' && argv[i + 1]) opts.scope = argv[++i];
    else if (a === '--root' && argv[i + 1]) opts.root = argv[++i];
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
      '  node scripts/install-workflows.mjs                    投放到 ~/.zcode/workflows/(全局,推荐)',
      '  node scripts/install-workflows.mjs --refresh          插件升级后刷新稳定入口 root.json(顺带检测模板漂移并自动补投)',
      '  node scripts/install-workflows.mjs --check            漂移检测(不一致退出 1)',
      '  node scripts/install-workflows.mjs --remove           移除已投放工作流与稳定入口',
      '  node scripts/install-workflows.mjs --scope project    改投到 <root>/.zcode/workflows/(仅本机可用)',
      '  node scripts/install-workflows.mjs --self-test        自测',
    ].join('\n'));
    process.exit(0);
  }
  if (opts.selfTest) runSelfTest();

  try {
    const res = runInstall(opts);
    const label = res.scope === 'global' ? '全局' : '项目级';

    if (res.mode === 'check') {
      if (res.drifted.length === 0) {
        console.log(`✅ 器灵工作流(${label})无漂移:${res.unchanged.length} 套与插件一致`);
        console.log(`   - 工作流目录:${toPosix(res.target_dir)}`);
        console.log(`   - 稳定入口:${toPosix(res.stable_dir)}(插件 ${readPluginVersion()})`);
        process.exit(0);
      }
      console.error(`❌ 器灵工作流(${label})存在漂移:`);
      for (const d of res.drifted) console.error(`  - ${d}`);
      console.error('  修复:node scripts/install-workflows.mjs' +
        (res.scope === 'project' ? ' --scope project' : '') +
        '(仅版本变更时可用 --refresh)');
      process.exit(1);
    }

    if (res.mode === 'remove') {
      console.log(`✅ 已移除 ${res.removed.length} 项(${toPosix(res.target_dir)})`);
      if (res.scope === 'global') console.log(`   - 稳定入口已清理:${toPosix(res.stable_dir)}`);
      process.exit(0);
    }

    if (res.mode === 'refresh') {
      const prevRoot = res.previous?.plugin_root ?? '?';
      const prevVer = res.previous?.plugin_version ?? '?';
      const rootChanged = prevRoot !== res.refreshed.plugin_root || prevVer !== res.refreshed.plugin_version;
      console.log(`✅ 稳定入口已刷新:${toPosix(res.stable_dir)}/root.json`);
      console.log(`   - 插件根:${prevRoot} → ${res.refreshed.plugin_root}`);
      console.log(`   - 插件版本:${prevVer} → ${res.refreshed.plugin_version}`);
      if (res.drifted.length > 0) {
        console.log(`   - 模板内容漂移已自动补投:${res.drifted.length} 套`);
      }
      // 语义澄清:工作流文件未改动是稳定入口的设计使然,不是"什么都没做"
      if (res.drifted.length === 0 && !rootChanged) {
        console.log('   - 工作流与稳定入口均已一致,无需任何改动');
      } else {
        console.log('   - 工作流文件本身未改动 = 设计使然:它们引用的是不含版本号的稳定入口,');
        console.log('     真正更新的是上面 root.json 的指向——升级不会让工作流失效,这正是稳定入口的意义');
      }
      console.log('   - 提示:root.json 现指向本次运行所用的插件;若你安装了多个插件副本(marketplace 与开发仓库),');
      console.log('     请用你实际在用的那份插件跑本命令,让指向与之一致');
      process.exit(0);
    }

    console.log(`✅ 器灵工作流已投放(${label}):${toPosix(res.target_dir)}`);
    console.log(`   - 新写入 ${res.installed.length} 套,未变 ${res.unchanged.length} 套`);
    console.log(`   - 稳定入口:${toPosix(res.stable_dir)}(工作流文件不含插件版本号)`);
    console.log(`   - 插件根:${res.plugin_root}`);
    if (res.scripts.length > 0) console.log(`   - 转发脚本:${res.scripts.join(', ')}`);
    if (res.missing_placeholder.length > 0) {
      console.warn(`   ⚠️ 以下模板缺少占位符,已跳过:${res.missing_placeholder.join(', ')}`);
    }
    if (res.scope === 'project') {
      console.warn('   ⚠️ 项目级投放烘焙了带版本号的插件绝对路径:插件升级后须重跑,且换机器会失效');
    }
    console.log('   - 生效:刷新 ZCode 后,工作流列表即可看到器灵各套工作流');
    process.exit(0);
  } catch (err) {
    console.error(`❌ 投放器失败:${err.message}`);
    process.exit(1);
  }
}
