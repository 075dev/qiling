#!/usr/bin/env node
/**
 * docsmap 通用跨语言 manifest 渲染与实盘证据校验自测(零外部依赖)。
 *
 * 覆盖场景:
 *   1. 纯非 Node.js 项目(Python + Go,无 package.json)完整解析渲染
 *   2. 起步章 + 功能域章 + 索引 README.md 生成与模块依赖 Mermaid 图
 *   3. 实盘证据门控:行号越界与文件不存在均被硬拦截(exit 1)
 *   4. --force 重扫保留 <!-- manual:ID --> 人工保护区
 *   5. --check 漂移检测全绿通过
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCSMAP = join(__dirname, '..', 'docs', 'docsmap.mjs');

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log(`  ✅ ${msg}`); }
  else { failed++; console.error(`  ❌ ${msg}`); }
}

const tmp = mkdtempSync(join(tmpdir(), 'ql-docsmap-test-'));
try {
  // 构造一个不含 package.json 的 Python + Go 混合项目
  mkdirSync(join(tmp, 'src', 'auth'), { recursive: true });
  mkdirSync(join(tmp, 'cmd', 'worker'), { recursive: true });
  mkdirSync(join(tmp, '.qiling', 'scan'), { recursive: true });

  writeFileSync(join(tmp, 'pyproject.toml'), '[project]\nname = "polyglot-demo"\nversion = "0.1.0"\n');
  writeFileSync(join(tmp, 'src', 'auth', 'service.py'), [
    'def verify_token(token: str) -> bool:',
    '    return token.startswith("ok_")',
    '',
    'def login(user: str, pwd: str) -> str:',
    '    return "ok_" + user',
  ].join('\n'));
  writeFileSync(join(tmp, 'cmd', 'worker', 'main.go'), [
    'package main',
    'import "fmt"',
    'func main() {',
    '    fmt.Println("worker started")',
    '}',
  ].join('\n'));

  const manifestPath = join(tmp, '.qiling', 'scan', 'manifest.json');
  const validManifest = {
    schema_version: '1.0',
    project: {
      name: 'Polyglot Demo',
      slug: 'polyglot-demo',
      type: 'Python + Go 多语言微服务',
      description: '验证 ql-scan 跨语言拆解功能、模块与 API 的非 Node.js 示例项目',
      languages: [
        { name: 'Python', files: 1, primary: true },
        { name: 'Go', files: 1, primary: false },
      ],
      build_system: 'Poetry + Go Modules',
      package_manager: 'uv / go',
      entry_points: [
        { path: 'cmd/worker/main.go', role: 'Go 后台 Worker 入口', evidence: 'cmd/worker/main.go:3' },
      ],
      commands: [
        { name: 'run-worker', command: 'go run ./cmd/worker', purpose: '启动后台 Worker', evidence: 'cmd/worker/main.go:3' },
      ],
      dependencies: [
        { name: 'fastapi', version: '^0.115', purpose: 'Python HTTP API 框架' },
      ],
    },
    modules: [
      { id: 'auth', name: '认证模块', path: 'src/auth', responsibility: '处理登录与令牌验签', depends_on: ['worker'], evidence: 'src/auth/service.py:1' },
      { id: 'worker', name: '后台任务模块', path: 'cmd/worker', responsibility: '执行异步作业', depends_on: [], evidence: 'cmd/worker/main.go:1' },
    ],
    features: [
      {
        feature: 'user-auth',
        title: '用户认证',
        part: '第二篇 · 核心功能',
        description: '提供用户登录与令牌校验能力',
        modules: ['auth'],
        files: ['src/auth/service.py'],
        evidence: 'src/auth/service.py:4',
      },
    ],
    apis: [
      { kind: 'sdk', name: 'verify_token(token)', feature: 'user-auth', module: 'auth', summary: '校验令牌合法性', signature: 'verify_token(token: str) -> bool', evidence: 'src/auth/service.py:1' },
      { kind: 'http', name: 'POST /login', feature: 'user-auth', module: 'auth', summary: '用户登录签发令牌', signature: 'login(user: str, pwd: str) -> str', evidence: 'src/auth/service.py:4' },
      { kind: 'cli', name: 'worker', feature: '', module: 'worker', summary: '启动 Go Worker 进程', evidence: 'cmd/worker/main.go:3' },
    ],
    not_detected: [
      { item: '事件总线', why: '示例项目未接入消息队列', advice: '无' },
    ],
  };
  writeFileSync(manifestPath, JSON.stringify(validManifest, null, 2));

  // 测试 1: 正常渲染非 Node.js 项目
  const r1 = spawnSync(process.execPath, [DOCSMAP, '--root', tmp, '--manifest', manifestPath], { encoding: 'utf8' });
  assert(r1.status === 0, `非 Node.js 项目(Python+Go)渲染成功 (exit=${r1.status})`);

  const ch01 = join(tmp, '.qiling', 'docs', 'chapters', 'chapter-01-polyglot-demo.md');
  const ch02 = join(tmp, '.qiling', 'docs', 'chapters', 'chapter-02-user-auth.md');
  const idx = join(tmp, '.qiling', 'docs', 'README.md');
  assert(existsSync(ch01) && existsSync(ch02) && existsSync(idx), '起步章、功能域章与索引文件均已生成');

  const ch01Text = readFileSync(ch01, 'utf8');
  assert(ch01Text.includes('flowchart LR') && ch01Text.includes('auth["认证模块"] --> worker["后台任务模块"]'), '起步章包含真实模块依赖 Mermaid 图');
  assert(ch01Text.includes('src/auth/service.py:4') && ch01Text.includes('cmd/worker/main.go:3'), '起步章包含实盘验证的跨语言证据锚点');

  // 测试 2: --check 漂移检测通过
  const rCheck = spawnSync(process.execPath, [DOCSMAP, '--root', tmp, '--check'], { encoding: 'utf8' });
  assert(rCheck.status === 0, `docsmap --check 对通用清单产物校验全绿 (exit=${rCheck.status})`);

  // 测试 3: --force 保留 manual 人工保护区
  const edited = ch01Text.replace('<!-- manual:overview -->', '<!-- manual:overview -->\n[人工补充的架构说明]');
  writeFileSync(ch01, edited);
  const rForce = spawnSync(process.execPath, [DOCSMAP, '--root', tmp, '--manifest', manifestPath, '--force'], { encoding: 'utf8' });
  assert(rForce.status === 0, '--force 重扫成功');
  assert(readFileSync(ch01, 'utf8').includes('[人工补充的架构说明]'), '--force 重扫原样保留 manual 人工保护区');

  // 测试 4: 实盘证据门控拦截行号越界与不存在文件
  const badManifest = structuredClone(validManifest);
  badManifest.apis[0].evidence = 'src/auth/service.py:999';
  const badPath = join(tmp, '.qiling', 'scan', 'bad.json');
  writeFileSync(badPath, JSON.stringify(badManifest, null, 2));
  const rBad = spawnSync(process.execPath, [DOCSMAP, '--root', tmp, '--manifest', badPath, '--force'], { encoding: 'utf8' });
  assert(rBad.status !== 0 && (rBad.stderr + rBad.stdout).includes('行号越界'), '行号越界被实盘证据门控硬拦截');

  const badManifest2 = structuredClone(validManifest);
  badManifest2.apis[0].evidence = 'src/not_exists.py:1';
  writeFileSync(badPath, JSON.stringify(badManifest2, null, 2));
  const rBad2 = spawnSync(process.execPath, [DOCSMAP, '--root', tmp, '--manifest', badPath, '--force'], { encoding: 'utf8' });
  assert(rBad2.status !== 0 && (rBad2.stderr + rBad2.stdout).includes('文件不存在'), '不存在文件被实盘证据门控硬拦截');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n📊 docsmap-test 结果: ✅ ${passed} 通过 / ❌ ${failed} 失败`);
process.exit(failed === 0 ? 0 : 1);
