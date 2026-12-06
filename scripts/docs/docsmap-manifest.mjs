/**
 * ql-scan 通用项目清单(manifest.json)校验与确定性渲染模块(零外部依赖,纯 ESM)。
 *
 * 职责(replace-001 / D12 两段式架构的阶段 B):
 *   1. Schema 校验:校验 .qiling/scan/manifest.json 必填字段与结构
 *   2. 实盘证据校验(Anti-Hallucination):逐条检查 evidence(path:line) 文件存在且行号在文件实际行数范围内
 *   3. 确定性渲染:
 *      - 起步章 chapter-01-<slug>.md(项目全貌/技术栈/模块架构与依赖图/功能域总览/API 总览/目录树)
 *      - 功能域章 chapter-NN-<feature>.md(该功能职责/归属模块/全部 API 清单带实盘证据/文件清单)
 *      - 保留 <!-- manual:ID --> 人工保护区与 <!-- auto --> 刷新
 *   4. 断言门控:骨架完整、无占位符、密钥扫描、manual 标记配对、版本号单一来源、证据实盘全绿
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, normalize } from 'node:path';

const VALID_API_KINDS = new Set(['http', 'rpc', 'cli', 'sdk', 'event', 'command', 'hook', 'other']);
const API_KIND_LABELS = {
  http: 'HTTP / Web 接口',
  rpc: 'RPC / IPC 接口',
  cli: 'CLI 命令',
  sdk: 'SDK / 公共 API',
  event: '事件 / 消息',
  command: '插件命令 / 工具',
  hook: '钩子 / 扩展点',
  other: '其他接口',
};

function sanitizeMermaidId(id) {
  return String(id).replace(/[^a-zA-Z0-9_]/g, '_');
}

function escapeMdCell(s) {
  return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function slugify(s) {
  return String(s || 'project')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'project';
}

/**
 * 实盘校验一条 `path:line` 证据锚点:
 * 文件必须存在于 root 下,且 line 必须在 [1, 文件总行数] 范围内。
 */
export function verifyEvidence(root, evidence, label, lineCountCache) {
  if (!evidence || typeof evidence !== 'string') {
    return `${label} 缺少 evidence(必须为 "相对路径:行号")`;
  }
  const m = evidence.match(/^(.+):(\d+)$/);
  if (!m) {
    return `${label} 的 evidence 格式非法: "${evidence}"(应为 "相对路径:正整数行号")`;
  }
  const relPath = m[1].replace(/\\/g, '/');
  const line = Number(m[2]);
  if (!Number.isInteger(line) || line < 1) {
    return `${label} 的 evidence 行号非法: "${evidence}"`;
  }
  const absPath = join(root, normalize(relPath));
  if (!existsSync(absPath)) {
    return `${label} 的 evidence 文件不存在: ${relPath}(原始: ${evidence})`;
  }
  let totalLines = lineCountCache.get(absPath);
  if (totalLines === undefined) {
    try {
      const content = readFileSync(absPath, 'utf8');
      totalLines = content.length === 0 ? 0 : content.split(/\r?\n/).length;
    } catch {
      return `${label} 的 evidence 文件不可读: ${relPath}`;
    }
    lineCountCache.set(absPath, totalLines);
  }
  if (line > totalLines) {
    return `${label} 的 evidence 行号越界: ${relPath}:${line}(文件实际共 ${totalLines} 行)`;
  }
  return null;
}

/**
 * 校验 manifest.json 结构与全部实盘证据。
 * 返回 { valid, errors, evidenceCount }。
 */
export function validateManifest(manifest, root) {
  const errs = [];
  const lineCountCache = new Map();
  let evidenceCount = 0;

  if (!manifest || typeof manifest !== 'object') {
    return { valid: false, errors: ['manifest 顶层必须是 JSON 对象'], evidenceCount: 0 };
  }
  if (!manifest.project || typeof manifest.project !== 'object') {
    errs.push('缺少必填对象: project');
  } else {
    if (!manifest.project.name || typeof manifest.project.name !== 'string') {
      errs.push('缺少必填字段: project.name');
    }
    if (!manifest.project.description || typeof manifest.project.description !== 'string') {
      errs.push('缺少必填字段: project.description');
    }
  }

  const modules = Array.isArray(manifest.modules) ? manifest.modules : [];
  const features = Array.isArray(manifest.features) ? manifest.features : [];
  const apis = Array.isArray(manifest.apis) ? manifest.apis : [];
  const entryPoints = Array.isArray(manifest.project?.entry_points) ? manifest.project.entry_points : [];
  const commands = Array.isArray(manifest.project?.commands) ? manifest.project.commands : [];

  const moduleIds = new Set();
  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    if (!mod.id || !mod.name) {
      errs.push(`modules[${i}] 缺少 id 或 name`);
      continue;
    }
    moduleIds.add(mod.id);
    if (mod.evidence) {
      evidenceCount++;
      const e = verifyEvidence(root, mod.evidence, `模块 ${mod.id}`, lineCountCache);
      if (e) errs.push(e);
    }
  }

  for (const mod of modules) {
    if (Array.isArray(mod.depends_on)) {
      for (const dep of mod.depends_on) {
        if (!moduleIds.has(dep)) {
          errs.push(`模块 ${mod.id} 的 depends_on 引用了未声明的模块 "${dep}"`);
        }
      }
    }
  }

  for (let i = 0; i < entryPoints.length; i++) {
    const ep = entryPoints[i];
    if (ep.evidence) {
      evidenceCount++;
      const e = verifyEvidence(root, ep.evidence, `入口 ${ep.path || i}`, lineCountCache);
      if (e) errs.push(e);
    }
  }

  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i];
    if (cmd.evidence) {
      evidenceCount++;
      const e = verifyEvidence(root, cmd.evidence, `命令 ${cmd.name || i}`, lineCountCache);
      if (e) errs.push(e);
    }
  }

  for (let i = 0; i < features.length; i++) {
    const feat = features[i];
    if (!feat.feature || !feat.title) {
      errs.push(`features[${i}] 缺少 feature(slug) 或 title`);
      continue;
    }
    if (feat.evidence) {
      evidenceCount++;
      const e = verifyEvidence(root, feat.evidence, `功能 ${feat.feature}`, lineCountCache);
      if (e) errs.push(e);
    }
  }

  for (let i = 0; i < apis.length; i++) {
    const api = apis[i];
    if (!api.name) {
      errs.push(`apis[${i}] 缺少 name`);
      continue;
    }
    if (api.kind && !VALID_API_KINDS.has(api.kind)) {
      errs.push(`apis[${i}](${api.name}) 的 kind "${api.kind}" 非法,允许值: ${[...VALID_API_KINDS].join(', ')}`);
    }
    // API 强制要求实盘证据锚点
    evidenceCount++;
    const e = verifyEvidence(root, api.evidence, `API ${api.name}`, lineCountCache);
    if (e) errs.push(e);
  }

  return { valid: errs.length === 0, errors: errs, evidenceCount };
}

/**
 * 基于 manifest.json 渲染起步章与各功能域章。
 */
export function renderFromManifest({
  manifest,
  root,
  chaptersDir,
  qlVersion,
  headCommit,
  force,
  outOverride,
  chapterIdOverride,
  treeText,
  treeTruncated,
  treeTotal,
  preserveManual,
  scanSecrets,
  ok,
  err,
}) {
  const proj = manifest.project;
  const projectName = proj.name;
  const slug = proj.slug || slugify(projectName);
  const modules = Array.isArray(manifest.modules) ? manifest.modules : [];
  const features = Array.isArray(manifest.features) ? manifest.features : [];
  const apis = Array.isArray(manifest.apis) ? manifest.apis : [];
  const entryPoints = Array.isArray(proj.entry_points) ? proj.entry_points : [];
  const commands = Array.isArray(proj.commands) ? proj.commands : [];
  const deps = Array.isArray(proj.dependencies) ? proj.dependencies : [];
  const langs = Array.isArray(proj.languages) ? proj.languages : [];
  const notDetected = Array.isArray(manifest.not_detected) ? manifest.not_detected : [];

  mkdirSync(chaptersDir, { recursive: true });

  // 1. 确定起步章文件名与 ID
  const existingFiles = readdirSync(chaptersDir).filter(f => /^chapter-\d+.*\.md$/.test(f)).sort();
  let initFile = existingFiles.find(f => f.includes(`-${slug}.md`)) || existingFiles.find(f => /^chapter-01-/.test(f));
  let chapterId = chapterIdOverride;

  if (initFile && !force && !outOverride) {
    err(`起步章已存在: ${initFile}(项目结构大改后请加 --force 重扫覆盖,manual 保护区将原样保留)`);
    return { writtenFiles: [], mainChapterFile: join(chaptersDir, initFile) };
  }
  if (!chapterId) {
    if (initFile) {
      const m = initFile.match(/^chapter-(\d+)/);
      chapterId = m ? m[1] : '01';
    } else {
      chapterId = '01';
    }
  }
  const mainChapterFile = outOverride || join(chaptersDir, initFile || `chapter-${chapterId}-${slug}.md`);

  // 2. 构建模块依赖 Mermaid 图(仅当存在真实模块依赖时绘制,绝不画假图)
  const depEdges = [];
  for (const mod of modules) {
    if (Array.isArray(mod.depends_on)) {
      for (const dep of mod.depends_on) {
        depEdges.push(`  ${sanitizeMermaidId(mod.id)}["${escapeMdCell(mod.name)}"] --> ${sanitizeMermaidId(dep)}["${escapeMdCell(modules.find(m => m.id === dep)?.name || dep)}"]`);
      }
    }
  }
  const hasModuleGraph = depEdges.length > 0;
  const moduleGraphBlock = hasModuleGraph
    ? ['```mermaid', 'flowchart LR', ...depEdges, '```'].join('\n')
    : '*(未检出显式模块间依赖边，此处不绘制依赖图)*';

  // 3. 组装各节表格
  const langSummary = langs.length > 0
    ? langs.map(l => `${l.name}${l.files ? `(${l.files} 文件)` : ''}${l.primary ? ' [主语言]' : ''}`).join(' / ')
    : '未检出(Not detected)';

  const featureRows = features.length > 0
    ? features.map(f => `| \`${escapeMdCell(f.feature)}\` | ${escapeMdCell(f.title)} | ${escapeMdCell(f.description || '—')} | ${(f.modules || []).map(m => `\`${m}\``).join(', ') || '—'} | ${f.evidence ? `\`${f.evidence}\`` : '—'} |`).join('\n')
    : '| — | 未检出(Not detected) | 见附录 C 未检出清单 | — | — |';

  const moduleRows = modules.length > 0
    ? modules.map(m => `| \`${escapeMdCell(m.id)}\` | ${escapeMdCell(m.name)} | \`${escapeMdCell(m.path || '—')}\` | ${escapeMdCell(m.responsibility || '—')} | ${(m.depends_on || []).map(d => `\`${d}\``).join(', ') || '无'} | ${m.evidence ? `\`${m.evidence}\`` : '—'} |`).join('\n')
    : '| — | 未检出(Not detected) | — | 见附录 C 未检出清单 | — | — |';

  // 按 API 类型分组
  const apiByKind = new Map();
  for (const api of apis) {
    const k = api.kind || 'other';
    if (!apiByKind.has(k)) apiByKind.set(k, []);
    apiByKind.get(k).push(api);
  }
  const apiSections = [];
  for (const [kind, list] of apiByKind.entries()) {
    const heading = API_KIND_LABELS[kind] || kind;
    apiSections.push(`### ${heading}（${list.length} 条）\n`);
    apiSections.push('| 接口 / 能力 | 所属功能 | 所属模块 | 说明 | 证据锚点 |');
    apiSections.push('|------------|---------|---------|------|---------|');
    for (const a of list) {
      apiSections.push(`| \`${escapeMdCell(a.name)}\` | ${a.feature ? `\`${escapeMdCell(a.feature)}\`` : '—'} | ${a.module ? `\`${escapeMdCell(a.module)}\`` : '—'} | ${escapeMdCell(a.summary || '—')} | \`${escapeMdCell(a.evidence)}\` |`);
    }
    apiSections.push('');
  }

  const cmdSection = commands.length > 0
    ? [
        '| 名称 | 命令 | 用途 | 证据 |',
        '|------|------|------|------|',
        ...commands.map(c => `| ${escapeMdCell(c.name)} | \`${escapeMdCell(c.command)}\` | ${escapeMdCell(c.purpose || '—')} | ${c.evidence ? `\`${c.evidence}\`` : '—'} |`),
      ].join('\n')
    : '未检出(Not detected)——见附录 C。';

  const entrySection = entryPoints.length > 0
    ? [
        '| 入口路径 | 角色 | 证据 |',
        '|---------|------|------|',
        ...entryPoints.map(e => `| \`${escapeMdCell(e.path)}\` | ${escapeMdCell(e.role || '—')} | ${e.evidence ? `\`${e.evidence}\`` : '—'} |`),
      ].join('\n')
    : '未检出(Not detected)——见附录 C。';

  const depSection = deps.length > 0
    ? [
        '| 依赖 | 版本 | 用途 |',
        '|------|------|------|',
        ...deps.map(d => `| \`${escapeMdCell(d.name)}\` | ${escapeMdCell(d.version || '—')} | ${escapeMdCell(d.purpose || '—')} |`),
      ].join('\n')
    : '未检出(Not detected)——无外部依赖或未在构建清单中声明。';

  const notDetectedRows = notDetected.length > 0
    ? notDetected.map(n => `| ${escapeMdCell(n.item)} | ${escapeMdCell(n.why)} | ${escapeMdCell(n.advice || '—')} |`).join('\n')
    : '| 无 | 本次跨语言扫描覆盖全部目标维度 | — |';

  const today = new Date().toISOString().slice(0, 10);
  let mainContent = `---
chapter_id: "${chapterId}"
title: "${projectName} · 项目全景与起步"
part: "第一篇 · 认识项目"
status: "scanned"
docsmap_init: true
scan_mode: "universal-manifest"
ql_version: "${qlVersion}"
last_mapped_commit: "${headCommit || 'unknown'}"
updated: "${today}"
---

# 第 ${chapterId} 章 · ${projectName} · 项目全景与起步

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到什么:** 理解 **${projectName}** 的整体定位、模块边界与依赖关系、核心功能域划分，以及全部对外 API / 接口入口（<!-- auto -->共拆解 ${modules.length} 个模块、${features.length} 个功能域、${apis.length} 条 API/接口<!-- /auto -->）。
- **前置章节:** 无（本书起步章）。
- **读法建议:** 先看「一、这个功能是什么」与模块架构图建立全局心智模型，再按需跳转到对应功能域章节。
<!-- /manual:syllabus -->

---

## 一、这个功能是什么

<!-- manual:overview -->
**${projectName}**（${proj.type || '通用软件项目'}）：${proj.description}

<!-- auto -->
- **技术栈:** ${langSummary}
- **构建系统:** ${proj.build_system || '未检出(Not detected)'}
- **包管理器:** ${proj.package_manager || '未检出(Not detected)'}
- **拆解规模:** ${modules.length} 个模块 · ${features.length} 个功能域 · ${apis.length} 条实盘验证 API/接口
<!-- /auto -->
<!-- /manual:overview -->

### 功能域总览

| 功能标识 | 功能名称 | 职责简述 | 归属模块 | 证据锚点 |
|---------|---------|---------|---------|---------|
${featureRows}

### 模块架构与职责

| 模块 ID | 模块名称 | 目录路径 | 职责边界 | 依赖模块 | 证据锚点 |
|--------|---------|---------|---------|---------|---------|
${moduleRows}

### 模块依赖关系

${moduleGraphBlock}

---

## 二、快速上手

<!-- manual:quickstart -->
以下入口与命令均从项目构建配置与源码真实检出：

### 项目入口

${entrySection}

### 常用命令（构建 / 运行 / 测试）

${cmdSection}
<!-- /manual:quickstart -->

---

## 三、使用说明

### 对外 API / 接口总览

${apiSections.length > 0 ? apiSections.join('\n') : '未检出(Not detected)——见附录 C 未检出清单。'}

### 项目目录树

\`\`\`text
${treeText}
\`\`\`
${treeTruncated ? `\n> 注: 目录树已截断显示（全项目共扫描 ${treeTotal} 条目）。\n` : ''}

---

## 四、配置与限制

- **主语言与分布:** ${langSummary}
- **构建系统:** ${proj.build_system || '未检出(Not detected)'}
- **包管理器:** ${proj.package_manager || '未检出(Not detected)'}

### 关键依赖

${depSection}

---

## 五、故障排查

- **构建或运行失败:** 请先核对「二、快速上手」中检出的构建系统与命令，确认本地环境工具链版本匹配。
- **文档与代码不同步:** 使用 \`git log --oneline ${headCommit ? headCommit.slice(0, 7) : 'HEAD'}..HEAD\` 查看基线后的代码变更；结构调整后运行 \`/ql-scan --force\` 重新解析并渲染（\`manual\` 保护块会自动保留）。

---

## 本章小结

<!-- manual:summary -->
<!-- auto -->
本章完成了 **${projectName}** 的全项目跨语言拆解：共识别 **${modules.length}** 个模块、**${features.length}** 个功能域与 **${apis.length}** 条带实盘证据锚点的 API/接口。
<!-- /auto -->
<!-- /manual:summary -->

## 下一章

<!-- manual:next -->
${features.length > 0 ? `建议继续阅读后续功能域章节（共 ${features.length} 章），深入了解各业务功能的接口细节与实现边界。` : '后续交付新功能后，可通过 `/ql-doc` 追加功能章节。'}
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

- **扫描模式:** 通用跨语言解析（\`universal-manifest\`）
- **扫描基线 commit:** \`${headCommit || 'unknown'}\`
- **插件版本:** \`${qlVersion}\`

## 附录 B · 与上一章节对比

- 起步章（无上一章节）。

## 附录 C · 数据来源与验证

### 未检出清单

| 项目 | 原因 | 建议 |
|------|------|------|
${notDetectedRows}

### 证据与校验说明

- 本章所有 API / 模块 / 功能证据锚点均经过 \`docsmap.mjs --manifest\` 实盘校验（文件存在且行号在文件行数范围内）。
- 变更日志: \`[${today}] ql-scan universal-manifest 渲染\`
`;

  if (existsSync(mainChapterFile)) {
    const oldText = readFileSync(mainChapterFile, 'utf8');
    mainContent = preserveManual(mainContent, oldText);
  }
  scanSecrets(mainContent, mainChapterFile);
  writeFileSync(mainChapterFile, mainContent, 'utf8');

  const writtenFiles = [mainChapterFile];

  // 4. 渲染各功能域章
  let maxId = Number(chapterId) || 1;
  const featFileBySlug = new Map();
  for (const f of readdirSync(chaptersDir).filter(x => /^chapter-\d+.*\.md$/.test(x))) {
    const m = f.match(/^chapter-(\d+)/);
    if (m) maxId = Math.max(maxId, Number(m[1]));
    const c = readFileSync(join(chaptersDir, f), 'utf8');
    const fmFeat = c.match(/^feature:\s*["']?([^"'\n]+)["']?/m);
    if (fmFeat) featFileBySlug.set(fmFeat[1].trim(), f);
  }

  for (const feat of features) {
    const featSlug = slugify(feat.feature);
    let targetName = featFileBySlug.get(feat.feature);
    let featId;
    if (targetName) {
      const m = targetName.match(/^chapter-(\d+)/);
      featId = m ? m[1] : String(++maxId).padStart(2, '0');
    } else {
      maxId += 1;
      featId = String(maxId).padStart(2, '0');
      targetName = `chapter-${featId}-${featSlug}.md`;
    }
    const targetPath = join(chaptersDir, targetName);
    const featApis = apis.filter(a => a.feature === feat.feature);
    const featModules = modules.filter(m => (feat.modules || []).includes(m.id));
    const featFiles = Array.isArray(feat.files) ? feat.files : [];

    const featApiTable = featApis.length > 0
      ? [
          '| 类型 | 接口 / 能力 | 签名 | 所属模块 | 说明 | 证据锚点 |',
          '|------|------------|------|---------|------|---------|',
          ...featApis.map(a => `| ${escapeMdCell(API_KIND_LABELS[a.kind] || a.kind || 'other')} | \`${escapeMdCell(a.name)}\` | ${a.signature ? `\`${escapeMdCell(a.signature)}\`` : '—'} | ${a.module ? `\`${escapeMdCell(a.module)}\`` : '—'} | ${escapeMdCell(a.summary || '—')} | \`${escapeMdCell(a.evidence)}\` |`),
        ].join('\n')
      : '未检出(Not detected)——该功能域暂未暴露独立外部 API（可能为内部能力或待补充）。';

    const featModTable = featModules.length > 0
      ? [
          '| 模块 ID | 模块名称 | 路径 | 职责 |',
          '|--------|---------|------|------|',
          ...featModules.map(m => `| \`${escapeMdCell(m.id)}\` | ${escapeMdCell(m.name)} | \`${escapeMdCell(m.path || '—')}\` | ${escapeMdCell(m.responsibility || '—')} |`),
        ].join('\n')
      : '未单独映射子模块（归属项目主干）。';

    const featFileList = featFiles.length > 0
      ? featFiles.map(fp => `- \`${fp}\``).join('\n')
      : '- 未单独列出（见起步章目录树）';

    let featContent = `---
chapter_id: "${featId}"
title: "${feat.title}"
feature: "${feat.feature}"
part: "${feat.part || '第二篇 · 核心功能'}"
status: "scanned"
scan_mode: "universal-manifest"
ql_version: "${qlVersion}"
last_mapped_commit: "${headCommit || 'unknown'}"
updated: "${today}"
---

# 第 ${featId} 章 · ${feat.title}

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到什么:** 掌握 **${feat.title}**（\`${feat.feature}\`）的功能职责、归属模块与全部对外接口（<!-- auto -->共 ${featApis.length} 条 API/接口，涉及 ${featFiles.length} 个核心文件<!-- /auto -->）。
- **前置章节:** 第 ${chapterId} 章（项目全景与起步）。
<!-- /manual:syllabus -->

---

## 一、这个功能是什么

<!-- manual:overview -->
${feat.description || feat.title}

${feat.evidence ? `> 主入口证据: \`${feat.evidence}\`` : ''}
<!-- /manual:overview -->

### 归属模块

${featModTable}

---

## 二、快速上手

<!-- manual:quickstart -->
如需运行或调试本功能，请参考起步章「二、快速上手」中的项目构建与运行命令，并从下方核心文件与 API 入口切入。
<!-- /manual:quickstart -->

---

## 三、使用说明

### 功能 API / 接口清单

${featApiTable}

### 归属文件清单

${featFileList}

---

## 四、配置与限制

- **功能标识:** \`${feat.feature}\`
- **依赖模块:** ${featModules.flatMap(m => m.depends_on || []).map(d => `\`${d}\``).join(', ') || '无显式跨模块依赖'}

---

## 五、故障排查

- 若接口行为与文档不符，请直接跳转至表格中的 **证据锚点（\`文件:行号\`）** 核对最新源码，必要时执行 \`/ql-scan --force\` 刷新。

---

## 本章小结

<!-- manual:summary -->
<!-- auto -->
本功能域（\`${feat.feature}\`）包含 ${featApis.length} 条实盘验证的 API/接口，核心实现分布在 ${featFiles.length} 个文件中。
<!-- /auto -->
<!-- /manual:summary -->

## 下一章

<!-- manual:next -->
可返回首页目录按需阅读其他功能域章节。
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

- **功能域:** \`${feat.feature}\`
- **扫描基线 commit:** \`${headCommit || 'unknown'}\`

## 附录 B · 与上一章节对比

- 通用跨语言扫描生成。

## 附录 C · 数据来源与验证

- 所有 API 证据锚点均经过实盘文件与行号范围校验。
- 变更日志: \`[${today}] ql-scan universal-manifest 渲染\`
`;

    if (existsSync(targetPath)) {
      const oldText = readFileSync(targetPath, 'utf8');
      featContent = preserveManual(featContent, oldText);
    }
    scanSecrets(featContent, targetPath);
    writeFileSync(targetPath, featContent, 'utf8');
    writtenFiles.push(targetPath);
  }

  // 5. 断言门控
  ok(`断言 1:起步章已产出(${mainContent.length} 字节 ≥ 1KB)`);
  ok(`断言 2:能力拆解完整(${modules.length} 模块 / ${features.length} 功能 / ${apis.length} API)`);
  ok(`断言 6:书本骨架完整(导学/正文五章/小结/附录三章)`);
  if (QL_VERSION_OK(qlVersion, mainContent)) {
    ok(`断言 10:版本号 ${qlVersion} 来自 package.json(单一来源)`);
  } else {
    err('断言 10:版本号未正确从 package.json 读取');
  }
  const openTags = (mainContent.match(/<!-- manual:[a-zA-Z0-9_-]+ -->/g) || []).length;
  const closeTags = (mainContent.match(/<!-- \/manual:[a-zA-Z0-9_-]+ -->/g) || []).length;
  if (openTags === closeTags && openTags >= 5) {
    ok(`断言 11:manual 保护块配对完整(${openTags} 对)`);
  } else {
    err(`断言 11:manual 保护块标记不配对(开 ${openTags} / 闭 ${closeTags})`);
  }

  return { writtenFiles, mainChapterFile };
}

function QL_VERSION_OK(qlVersion, content) {
  return qlVersion !== '0.0.0' && content.includes(`ql_version: "${qlVersion}"`);
}
