---
chapter_id: "chapter-01"
title: "@qiling/zcode-workflow"
part: "第一篇 · 认识项目"
phase: init
generated_at: "2026-10-06T14:27:09.313Z"
generated_by: "器灵工作流 v0.21.0 / ql-scan"
ql_version: "0.21.0"
last_mapped_commit: "93c9fc12e3d08d993e9f74056e25c6c9a3ed9e37"
status: "initialized"
docsmap_init: true
scan_path: "."
scanned_entries: 91
routes_detected: 0
events_detected: 2
commands_detected: 3
custom_extracts: 0
endpoints: 0
events: 2
---

# 第 01 章 · @qiling/zcode-workflow(起步)

> 本章是全书的**第一章**:认识并跑起来。由 `/ql-scan` 阅读代码自动生成。
> `<!-- manual -->` 块内的内容欢迎人工撰写润色(重扫自动保留);其余机器节不要手改——项目结构变化后用 `/ql-scan --force` 重扫覆盖。

**一句话:** 器灵 Zcode 工作流插件——三步循环:定方案(ql-design)→ 写代码(ql-build)→ 交付(ql-deliver),外加修 Bug(ql-fix)、加功能(ql-add)、功能替换(ql-replace)、升级迁移(ql-update)。

## 本章导学

<!-- manual:syllabus -->
- **本章你将学到:** @qiling/zcode-workflow 的 8 个 npm 命令、2 个事件、3 处命令/工具注册怎么用——从把项目跑起来,到按证据核对每一项能力。
- **前置章节:** 无——本章是全书第一章,从零开始。
- **读法:** 只想查用 → 直接进 [§三 使用说明](#三使用说明);完整了解 → 按顺序读;赶时间 → 先读章末"本章小结"再回看正文(教科书惯例)。

(以上为生成器初稿;欢迎人工改写学习目标与前置章节)
<!-- /manual:syllabus -->

## 一、这个功能是什么

<!-- manual:overview -->
**覆盖能力:**

| 能力 | 数量 | 明细位置 |
|------|------|----------|
| npm 命令 | 8 | [§3.1](#三使用说明) |
| 事件发布 | 2 | [§3.3](#三使用说明) |
| 命令/工具注册 | 3 | [§3.4](#三使用说明) |

**项目形态:** Node.js 生态项目(`package.json` 检出)

(以上为生成器初稿;欢迎人工补充:这个项目解决什么问题、什么时候用、不适用什么场景)
<!-- /manual:overview -->

## 二、快速上手

<!-- manual:quickstart -->
1. **环境:** Node.js 生态项目(`package.json` 检出);包管理器:未检出(无 lockfile)
2. **安装:** 未检出 lockfile,安装方式以项目说明为准(见附录 C)
3. **运行:** 启动方式未自动检出——先完成安装,再按 `package.json` 的 `scripts` 人工确认(排查见 §五)
4. **下一步:** 常用命令清单见 [§3.1](#三使用说明),挑一个命令试跑(如 `npm run validate`)

(以上为生成器初稿;欢迎人工补充第一次跑通项目的完整步骤与易踩的坑)
<!-- /manual:quickstart -->

## 三、使用说明

> 本节所有能力条目均从代码反推,每条附 `文件:行号` 证据;与 OpenAPI 契约的对应关系待 `/ql-design` 后补全。

### 3.1 命令清单(package.json scripts,原样列出)

| 命令 | 实际执行 |
|------|----------|
| `npm run validate` | `node scripts/validate.mjs` |
| `npm run rename` | `node scripts/rename.mjs` |
| `npm run verify:flow` | `node scripts/flow-verify.mjs` |
| `npm run chapter:render` | `node scripts/chapter-render.mjs` |
| `npm run docsmap` | `node scripts/docsmap.mjs` |
| `npm run migrate` | `node scripts/migrate.mjs` |
| `npm run migrate:test` | `node scripts/migrate.mjs --self-test` |
| `npm run verify:schema` | `node scripts/jsonschema-check.mjs templates/config-schema.json templates/config.json` |

### 3.3 事件发布

| 事件名 | 动作 | 证据(文件:行) |
|--------|------|------------------|
| `onDidX` | fire | `scripts/docsmap.mjs:261` |
| `onX` | fire | `scripts/docsmap.mjs:509` |

### 3.4 命令 / 工具注册

| 名称 | 注册方式 | 证据(文件:行) |
|------|----------|------------------|
| `ql.xxx` | registerCommand | `scripts/docsmap.mjs:277` |
| `name` | mcp-tool | `scripts/docsmap.mjs:279` |
| `name` | cli-command | `scripts/docsmap.mjs:281` |

### 3.6 项目结构(目录树,深度 ≤ 4,忽略 node_modules/dist/build/.git 等)

```
📄 .gitignore
📁 agents/
  📄 agents/ql-builder-coordinator.md
  📄 agents/ql-builder-worker.md
  📄 agents/ql-design-coach.md
  📄 agents/ql-reviewer.md
📄 CHANGELOG.md
📁 commands/
  📄 commands/ql-add.md
  📄 commands/ql-build.md
  📄 commands/ql-chapter.md
  📄 commands/ql-deliver.md
  📄 commands/ql-design.md
  📄 commands/ql-discuss.md
  📄 commands/ql-doc.md
  📄 commands/ql-docsmap.md
  📄 commands/ql-fix.md
  📄 commands/ql-next.md
  📄 commands/ql-scan.md
  📄 commands/ql-ship.md
  📄 commands/ql-update.md
📁 docs/  # 项目文档(推断)
  📄 docs/ARCHITECTURE.md
  📄 docs/CHAPTER-ARCHITECTURE.md
  📄 docs/PARALLELIZATION.md
  📄 docs/REFERENCES.md
  📄 docs/RELEASE-CHECKLIST.md
  📄 docs/REVIEW-REPORT.md
  📄 docs/VERIFICATION-REPORT.md
  📄 docs/WALKING-SKELETON.md
📄 LICENSE
📄 marketplace.json
📄 package.json
📄 README.md
📁 scripts/  # 构建/工具脚本(推断)
  📄 scripts/chapter-render.mjs
  📄 scripts/convertClaudeAgentToZcodeAgent.mjs
  📄 scripts/convertClaudeCommandToClaudeSkill.mjs
  📄 scripts/docsmap.mjs
  📄 scripts/flow-verify.mjs
  📄 scripts/jsonschema-check.mjs
  📄 scripts/migrate.mjs
  📄 scripts/rename.mjs
  📄 scripts/validate.mjs
📁 skills/
  📁 skills/ql-add/
    📄 skills/ql-add/SKILL.md
  📁 skills/ql-build/
    📄 skills/ql-build/SKILL.md
  📁 skills/ql-deliver/
    📄 skills/ql-deliver/SKILL.md
  📁 skills/ql-design/
    📄 skills/ql-design/SKILL.md
  📁 skills/ql-doc/
    📄 skills/ql-doc/SKILL.md
  📁 skills/ql-fix/
    📄 skills/ql-fix/SKILL.md
  📁 skills/ql-next/
    📄 skills/ql-next/SKILL.md
  📁 skills/ql-scan/
    📄 skills/ql-scan/SKILL.md
  📁 skills/ql-update/
    📄 skills/ql-update/SKILL.md
📁 templates/
  📄 templates/bugfix-report.md
  📄 templates/build-report.md
  📄 templates/chapter-index.md
  📄 templates/chapter.md
  📄 templates/config-schema.json
  📄 templates/config.json
  📄 templates/constitution.md
  📄 templates/decisions.md
  📄 templates/event-flow.md
  📄 templates/openapi-spec.yaml
  📄 templates/review.md
  📄 templates/skeleton-plan.md
  📄 templates/state.md
  📄 templates/verification.md
  📄 templates/wave-report.md
📁 workflows/
…(共 91 项,已截断显示前 80 项;完整清单请直接浏览目录或收窄 --scan-path)
```

---

## 四、配置与限制

### 4.1 技术栈

**语言分布(按文件扩展名统计):**

| 扩展名 | 文件数 | 占比 |
|--------|--------|------|
| .md | 59 | 80.8% |
| .mjs | 9 | 12.3% |
| .json | 4 | 5.5% |
| .yaml | 1 | 1.4% |

**包管理器:** 未检出(无 lockfile)

**入口(main/bin):** `.zcode-plugin/plugin.json`


---

## 五、故障排查

**把项目跑起来**

- 启动链路未能自动检出(原因见附录 C):先确认依赖已安装,再按 `package.json` 的 `scripts` 与项目 README 人工确认启动方式。

**能力清单看起来太少?**

- 本扫描器识别 npm scripts、HTTP 路由(`app.get()` 类惯例)、事件发布(`emitter.emit()` / `this._onX.fire()` 惯例)、命令/工具注册(`registerCommand` / MCP tool / CLI command)。项目若用其他注册风格,用 `--patterns` 自定义提取器补充后重扫。

**怀疑文档过期?**

- 用附录 C 的基线 commit 自查:`git log --oneline <基线>..HEAD`;项目结构大改后用 `/ql-scan --force` 重扫。

---

## 本章小结

<!-- manual:summary -->
- 本章认识了 @qiling/zcode-workflow:8 个 npm 命令、2 个事件、3 处命令/工具注册。
- 启动链路未自动检出,排查方式见 §五 与附录 C。
- 完整能力清单与证据在 [§三](#三使用说明);配置与限制在 [§四](#四配置与限制)。

(以上为生成器初稿;欢迎人工改写要点回顾)
<!-- /manual:summary -->

## 下一章

<!-- manual:next -->
- 全书目前只有这一章(起步);每次 `/ql-deliver` 交付后会追加新的功能章,并归入目录中的篇(见首页目录)。
- 想先动手?回到 [§二 快速上手](#二快速上手) 把命令跑一遍。

(以上为生成器初稿;欢迎人工按学习路径指定下一章——不必等于交付顺序)
<!-- /manual:next -->

---

## 附录 A · 交付与开发留档

(本附录面向维护者与 AI 审计,使用者可跳过)

### A.1 扫描信息

| 字段 | 值 |
|------|---|
| 来源命令 | /ql-scan |
| 扫描路径 | . |
| 扫描基线 commit | 93c9fc12e3d08d993e9f74056e25c6c9a3ed9e37 |
| 扫描条目数 | 91(目录树显示 80) |
| 生成时间 | 2026-10-06T14:27:09.313Z |

### A.2 新代码放哪(推断指引)

| 要新增的内容 | 建议位置(推断) |
|--------------|------------------|
| API 端点 | 遵循项目现有分层;若无路由目录,建议新建 routes/ 并在入口注册 |
| 业务逻辑 | 与现有模块就近放置,保持单一入口 |
| 测试 | 新建 tests/ 并与源码结构镜像 |

### A.3 下一步

- 尚无 OpenAPI 契约 → 运行 `/ql-design` 生成契约(§3.2 路由清单可作为讨论输入)
- 已有 OpenAPI 契约 → 运行 `/ql-build` 直接构建

---

## 附录 B · 与上一章节对比

无(本章节为初始化章节,是文档树的第一个节点;后续交付章节的对比见各章节附录 B)。

---

## 附录 C · 数据来源与验证

### C.1 关联文档

- [文档树索引](../README.md)
- 项目状态:[../planning/STATE.md](../planning/STATE.md)
- OpenAPI 契约:[.qiling/planning/context/openapi.yaml](../planning/context/openapi.yaml)

### C.2 未检出清单

| 项 | 状态 | 原因 | 建议 |
|----|------|------|------|
| 依赖声明 | 未检出(Not detected) | package.json 中没有 dependencies / devDependencies | 可能是零依赖项目,以 package.json 为准人工确认 |
| HTTP 路由 | 未检出(Not detected) | 未在路由语境文件(`*routes*`/`*router*`/`*controller*` 或 `app.xxx()` 调用)中发现端点声明 | 若使用装饰器/配置式等其他路由风格,用 `--patterns` 自定义提取器补充,或运行 `/ql-design` 生成契约 |
| 已知框架 | 未检出(Not detected) | 依赖中未匹配常见框架词典 | 可能是纯库/非框架项目,以 `package.json` 为准人工确认 |
| 启动链路 | 未检出(Not detected) | package.json 无 start/dev 脚本 | 以项目 README 或 `package.json` 的 scripts 为准人工确认 |

### C.3 证据与推断约定

- §三 各表中的 `文件:行号` 是**证据锚点**——每条能力均从代码反推,可对照源码核实。
- 带"(推断)"的内容(目录职责、依赖用途、新代码位置)来自命名约定词典,**是推断而非事实**,以实际代码为准。
- 新鲜度:frontmatter `last_mapped_commit` 即生成时的 git HEAD;运行 `git log --oneline <基线>..HEAD` 判断文档是否过期。

### C.4 变更日志

| 日期 | 操作 | 说明 |
|------|------|------|
| 2026-10-06T14:27:09.313Z | 自动生成 | 由 `/ql-scan` 初始化,基线 commit `93c9fc12` |
