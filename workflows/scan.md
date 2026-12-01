<!-- ql:loop-host
step: docsmap
points: docsmap:pre, docsmap:post
agent-roles: orchestrator
produces: .qiling/scan/manifest.json, .qiling/docs/README.md, .qiling/docs/chapters/chapter-NN-*.md
consumes: 项目目录树、构建配置(任意语言)、核心源码
-->

<purpose>
**通用项目解析与文档树生成（两段式架构，replace-001 / D12）** —— 彻底摆脱 Node.js / Web 生态限制，通过「AI 跨语言深度解析 + 脚本确定性渲染与实盘证据校验」，解析任意语言的整个项目，拆解项目的**功能（Features）**、**模块（Modules）**与**API/接口（APIs）**，产出与 `/ql-doc` 格式完全一致的教科书式文档树。

**与 `workflows/doc.md` 的关系:**
- `scan.md`:从真实代码反推项目全景、功能域、模块架构与 API（项目初始化 / 接手 / 刷新）
- `doc.md`:从 OpenAPI + 构建报告渲染（持续交付）
- **两者产出布局相同**:`.qiling/docs/README.md` + `.qiling/docs/chapters/chapter-NN-*.md`
</purpose>

<process>

## 阶段 A: AI 跨语言深度解析（产出 `.qiling/scan/manifest.json`）

### 步骤 A1: 勘察目录与识别项目生态

1. 浏览项目顶层目录与文件树（忽略 `.git`、`node_modules`、`target`、`build`、`dist`、`__pycache__`、`.venv`、`Binaries`、`Intermediate` 等构建产物目录）。
2. 根据实际存在的文件识别生态与构建系统（**禁止假设存在 `package.json`**）：
   - **Python**: `pyproject.toml`、`setup.py`、`requirements.txt`、`Pipfile`、`uv.lock`
   - **Go**: `go.mod`、`Makefile`、`cmd/`
   - **Rust**: `Cargo.toml`、`crates/`
   - **Java / Kotlin**: `pom.xml`、`build.gradle(.kts)`、`settings.gradle`
   - **C / C++ / Unreal**: `CMakeLists.txt`、`Makefile`、`meson.build`、`*.uproject`、`*.uplugin`、`*.Build.cs`
   - **C# / .NET**: `*.sln`、`*.csproj`
   - **Node.js / TS**: `package.json`、`tsconfig.json`、`pnpm-workspace.yaml`
   - **其他 / 多语言 Monorepo**: `Makefile`、`Justfile`、`Dockerfile`、`docker-compose.yml`、各子项目清单
3. 读取构建配置与 README（若有），提取真实的构建、安装、运行、测试命令与关键依赖。

### 步骤 A2: 深度拆解模块、功能与 API

阅读核心源码文件（若项目较大、顶层模块 ≥ 4 个，可并行派发 `Explore` 子 Agent 分模块阅读，主会话汇总去重），按四层拆解：

1. **项目全貌 (`project`)**: 名称、slug、形态描述、语言分布、构建系统、包管理器、入口文件列表、构建/运行/测试命令、关键依赖。
2. **模块架构 (`modules`)**: 按真实代码边界划分内部子系统/模块（id、名称、目录路径、职责边界、真实依赖的其他模块 `depends_on`、核心文件、`evidence`）。
3. **功能域 (`features`)**: 按对外提供的业务能力/用户可见功能拆解（一章 = 一个功能域：slug、中文标题、所属篇章 `part`、职责说明、归属模块 ID 列表、核心文件列表、`evidence`）。
4. **API / 外部接口清单 (`apis`)**: 提取所有对外暴露的能力入口，按 `kind` 分类：
   - `http`: REST / GraphQL / WebSocket 路由
   - `rpc`: gRPC / Thrift / JSON-RPC / IPC
   - `cli`: CLI 子命令 / 参数入口
   - `sdk`: 对外导出的公共函数 / 类 / Trait / 接口 / C++ `UFUNCTION` 等
   - `event`: 事件发布/订阅、消息队列、Webhook、Signal/Slot
   - `command`: IDE/编辑器插件命令、MCP Tool、Bot 指令
   - `hook`: 生命周期钩子、扩展点、回调
   - `other`: 其他外部接口
   - **硬规则**: 每一条 API 必须附带**真实读取到的 `相对路径:行号`**（`evidence`），严禁凭记忆估算行号！
5. **未检出清单 (`not_detected`)**: 确实不存在的维度（例如纯 CLI 工具无 HTTP 接口）显式记录原因与建议。

### 步骤 A3: 写入 `.qiling/scan/manifest.json`

创建 `.qiling/scan/` 目录，将上述结构化结果写入 `.qiling/scan/manifest.json`（格式严格符合 `scripts/docsmap-manifest.mjs` 的 Schema）。

---

## 阶段 B: 确定性渲染与实盘证据校验（`scripts/docsmap.mjs --manifest`）

### 步骤 B1: 运行渲染与门控脚本

```bash
mkdir -p .qiling/docs/chapters
# 在目标项目根执行(若需覆盖已有起步章加 --force,manual 块原样保留)
node <插件路径>/scripts/docsmap.mjs --root . --manifest .qiling/scan/manifest.json
# 重扫覆盖:
node <插件路径>/scripts/docsmap.mjs --root . --manifest .qiling/scan/manifest.json --force
```

脚本内部自动执行全部确定性门控（任一项失败即退出码非 0）：
1. **Schema 校验**: 校验 `manifest.json` 必填字段与 `modules[].depends_on` 引用合法性。
2. **实盘证据校验（防幻觉）**: 逐条检查所有 `evidence`（`相对路径:行号`），验证**文件真实存在**且**行号在 `[1, 文件总行数]` 范围内**。若报错，必须核对真实源码修正 `manifest.json` 后重跑。
3. **确定性渲染**: 生成起步章 `chapter-01-<slug>.md`（含模块依赖 Mermaid 图、功能域总览、API 总览、目录树）+ 各功能域章 `chapter-NN-<feature>.md` + 合并共享索引 `.qiling/docs/README.md`。
4. **人工保护区与安全门控**: `--force` 重扫时原样保留 `<!-- manual:ID -->` 块；执行全量密钥扫描（sk-/ghp_/AKIA/私钥头等）与书本骨架断言。

### 步骤 B2: 报告

全绿后向用户汇报：
- 产出的 `.qiling/scan/manifest.json`、`.qiling/docs/README.md` 与各章节路径
- 拆解统计：语言/构建系统、模块数、功能域数、实盘验证通过的 API 条数
- 下一步指引：可在 ZCode 中说"打开文档面板"可视化阅读，或进入 `/ql-design` 冻结 API 契约。

</process>

<integration>
- 重建索引统一走 `node <插件路径>/scripts/docsmap.mjs --root . --update-index`
- 漂移检测统一走 `node <插件路径>/scripts/docsmap.mjs --root . --check`
- 旧版无 `--manifest` 的静态扫描已标记 `[deprecated]`，仅作为未提供 manifest 时的向后兼容兜底。
</integration>
