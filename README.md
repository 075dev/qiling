# 器灵 Zcode 工作流插件(讨论驱动 · 骨架先行 · 波次并行 · 独立评审)

> 基于 GSD 阶段循环理念,精简为**三步循环**,面向 Zcode (Z.ai) 设计。
> **品牌**:器灵(`qiling`,`ql-*` 命令前缀)
> **核心**:讨论出 API 和事件流程 → AI **波次并行**构建 Walking Skeleton → 填充真实逻辑 → 自动验证 + **独立评审** → 交付。

## 安装

```bash
# 方式 1:本地安装(开发或私有使用)
zcode plugin install 075dev/qiling

# 方式 2:从 GitHub 直接安装
zcode plugin install https://github.com/075dev/qiling

# 方式 3:克隆后手动安装
git clone https://github.com/075dev/qiling
cd qiling
zcode plugin install .
```

安装后可用命令(名称直白,一眼看懂):

```bash
/ql-scan       # 扫描代码,生成文档树(项目初始化)
/ql-design     # 定方案:讨论产出 OpenAPI 契约 + Mermaid 流程图
/ql-build      # 写代码:波次并行骨架 + 填充 + 验证 + 独立评审
/ql-deliver    # 交付:推送 PR + 章节留档
/ql-doc        # 章节文档生成(独立触发)
/ql-fix        # 修 Bug:复现 → 根因 → 最小修复 → 回归测试
/ql-add        # 加功能:定位章节 → 补契约 → 增量构建 → 同步文档
/ql-next       # 下一步提示:从磁盘事实推导当前位置,推荐下一步(只读零副作用)
/ql-update     # 升级迁移:插件更新后,一键把项目工件(.qiling/planning/)迁移到新版格式
```

### 让工作流出现在 ZCode 工作流列表(0.28.0+)

ZCode 的动态工作流**只扫描** `.zcode/workflows/`(项目级)与 `~/.zcode/workflows/`(全局级),不扫描插件包,也不识别 `plugin.json` 的 `workflows` 字段。安装插件后跑一次投放即可:

```bash
/ql-init                    # 推荐:生成 AGENTS.md 的同时投放工作流
# 或单独投放
node <插件目录>/scripts/install-workflows.mjs           # 默认全局(~/.zcode/workflows/)
node <插件目录>/scripts/install-workflows.mjs --check   # 漂移检测
node <插件目录>/scripts/install-workflows.mjs --refresh # 插件升级后刷新稳定入口
```

投放后工作流列表即可见 `ql-build` / `ql-deliver` / `ql-add` / `ql-replace` / `ql-fix` / `ql-scan` / `ql-ddd` 七套。工作流里的脚本路径指向 **`~/.zcode/qiling` 稳定入口**(不含插件版本号),因此插件升级只需 `--refresh` 重写 `root.json`,工作流文件永不失效;目标项目也不需要自带 `scripts/`。

---

## 核心理念

### 三步循环 + 两条旁路(替代 GSD 的五步)

```text
讨论(ql-design) → 构建(ql-build,波次并行) → 交付(ql-deliver)
       ↓
   (Walking Skeleton:先打通最小流程,再填充)

旁路:ql-fix(修 Bug)   —— 循环外的缺陷修复,复现优先
旁路:ql-add(加功能)   —— 往现有章节体系补功能,可指定落点或自动判断
维护:ql-update(升级迁移)—— 插件更新后一键迁移项目工件到新版格式
```

每步防范一类失败:

| 步骤 | 产出 | 防范的失败 |
|-----|------|----------|
| **讨论** | OpenAPI 3.1 契约 + Mermaid 事件流程图 | 在错误假设上开发 |
| **构建** | Walking Skeleton(并行)+ 填充(并行)+ 自动验证 + 独立评审 | 串行太慢、流程未跑通就开始堆功能、**实现者自查盲区** |
| **交付** | PR、归档、循环复位 | 完成的工作未沉淀 |
| **修 Bug(旁路)** | bugfix 报告 + 回归测试 | 没复现就改、修症状不修根因、修完复发 |
| **加功能(旁路)** | 更新的契约 + 章节文档 + 增量代码 | 代码加了契约没加、功能进错章节、文档与代码脱节 |
| **升级迁移(维护)** | 迁移后的工件 + 版本锚点 + 备份 | 插件升级了、项目工件停在旧格式,新旧机制静默漂移 |

### 三条核心原则

1. **讨论产出机器可执行** —— OpenAPI + Mermaid 是行业标准,AI 可直接消费
2. **Walking Skeleton 骨架先行** —— 先打通最小流程,再填充真实逻辑
3. **波次并行构建** —— 多个端点/事件同时进行,自动分析依赖、自动合并

---

## 并行策略(关键特性)

### 全自动波次并行

```
OpenAPI 契约
    ↓
[builder-coordinator] 分析依赖图
    ↓
划分波次(Wave 1, Wave 2, ...)
    ↓
Wave 1:无依赖的端点/事件(并行)
    ├── worker-1 (git worktree-1) 处理 GET /users
    ├── worker-2 (git worktree-2) 处理 GET /orders
    ├── worker-3 (git worktree-3) 处理 POST /events
    └── worker-N (git worktree-N) 处理 ...
    ↓
合并波次 → 运行端到端验证
    ↓
Wave 2:依赖 Wave 1 的端点(并行)
    ↓
... 直至所有完成
```

### 关键机制

| 机制 | 作用 |
|------|------|
| **依赖分析** | 从 OpenAPI schema `$ref` + 路径前缀自动推导依赖;**共享依赖面分析**:Produces 被 ≥2 个后续任务消费的共享接口(dispatch 签名/公共类型),定稿前移 Wave 1 显式产出,防多 worker 撞同一堵墙各自绕行 |
| **波次划分** | Kahn 拓扑排序,同一波次内并行无冲突 |
| **Git Worktree 隔离** | 每个 worker 独立 worktree,完成后 merge;基于特性分支,绝不基于 main,禁止嵌套;**清理回执**:三查实测(worktree list / 目录 / 分支)全空才可声明已清理 |
| **原子提交** | 每个端点一个 commit,合并时按拓扑顺序 |
| **协调器精简** | 协调器只负责派发、合并、验证,~15% 上下文 |
| **派发通道门控** | 协调器启动先探测 worker 子代理类型是否真实可用;不可用立即报 `DISPATCH_CHANNEL_UNAVAILABLE` 停止——绝不自行降级外部 CLI/子进程(`--yolo` 类尤禁),由主会话改内联模式或换宿主 |
| **Worker 全新上下文** | 每个 worker 200k token 上下文,只读必要输入;标准验证从 package.json scripts 自动探测(test/typecheck/lint 存在即必须跑) |
| **独立评审** | 验证通过后,全新上下文的 reviewer 对照规范 + diff + 验证摘要给三结论(契约合规/正确性/一致性),critical 阻断交付 |
| **派发决策门** | 构建前三问(产物体积/独立性/交互性)+ 内联阈值(默认 2):小项目主会话内联构建,不付子代理冷启动开销;修复优先续接原 worker;任务卡共享前缀提升缓存命中 |
| **实现基线** | 绿地(骨架=最小 mock,缺省)/ 棕地(spec-as-is:契约对齐存量实现,禁止 mock 化)双基线;design 冻结门做棕地检测并落决策,build 据此生成 worker 任务卡 |
| **非 HTTP 项目支持** | design 勘察即判项目形态(HTTP 服务型 / 插件·CLI·MCP 型),后者按契约转译表落字段(servers→宿主入口、paths→命令/工具标识),不硬造 HTTP 假设;scan 提取器覆盖命令/工具注册与 `EventEmitter.fire`,`--patterns` 支持自定义提取器 |
| **教科书式项目书** | /ql-scan、/ql-doc 产出为一本书:首页 = 前言 + 分篇目录 + 参考汇总 + 术语表;起步章(/ql-scan)= 导学 → 正文五章(是什么/快速上手/使用说明/配置与限制/故障排查)→ 小结/下一章 → 附录三章;交付章(/ql-doc,功能章制)= 导学 → 是什么/快速上手/使用说明/工作原理/设计取舍/实战案例 → 小结/掌握自检 → 附录三章;章节内 `<!-- manual -->` 块供人工撰写,重扫自动保留 |
| **决策轨迹** | 讨论中每个非显然设计选择落痕(决策/理由/否掉的备选/代价)到 decisions.md,append-only——worker 按设计意图填充,评审区分"实现错"与"契约滞后",加功能不静默推翻既有决策 |
| **反套路评审** | reviewer 对照 8 条 AI 代码套路清单(mock 冒充实现、吞错误、契约字段未消费等)显式扫描,扫描结果可核 |
| **AGENTS.md 全局管控** | /ql-init 把"按场景选命令"触发表、宪法铁律速览、契约纪律、STATE 快照渲染进项目根 AGENTS.md 的 `ql:managed` 管理块——宿主每轮会话自动注入,未敲 /ql- 命令的会话也按场景路由;确定性层(scripts/agents.mjs 提取工件渲染,幂等 + --check 测漂移)+ 手写区(管理块外永不触碰)双层(决策 D11) |
| **DDD 结构审阅** | /ql-ddd 消费 /ql-scan 产出的 `manifest.json`,做四维度确定性体检(限界上下文边界 / 分层与依赖方向 / 战术建模要素 / 通用语言一致性),评分 A/B/C/D 并输出带证据位置的问题清单;再由 AI 生成分步重构方案——**只诊断建议,不改代码**,落地走 /ql-add 或 /ql-replace(决策 D20) |
| **Fresh evidence** | 每条验证命令记一行 PASS/FAIL/PRE-EXISTING;子代理报告只算声明,主会话亲自复核后才算通过 |
| **不自动收尾** | 交付前呈现 branch/base/head,由用户选:创建 PR / 仅推送 / 保留本地 |

### 并行粒度

- **骨架阶段:** 每个端点 + 每个事件 = 一个独立 worker
- **填充阶段:** 每个端点 + 每个事件 = 一个独立 worker(在骨架基础上增量)
- **验证阶段:** 单 worker(需要全局视图)

### 默认并行度

从 `config.json` 读取:

```json
{
  "parallelization": {
    "enabled": true,
    "max_concurrent": 5,
    "isolation": "worktree",
    "auto_merge": true,
    "inline_threshold": 2
  }
}
```

`max_concurrent=5` 意味着同一波次最多同时 5 个 worker;`inline_threshold=2` 意味着端点+事件 ≤ 2 的小项目主会话内联构建,不派协调器。

---

## 快速上手

```bash
/ql-next         # 不确定从哪开始?先问它(只读,推荐下一步)
/ql-design       # 定方案:对话产出 OpenAPI + Mermaid 流程图
/ql-build        # 写代码:AI 波次并行生成 Walking Skeleton、填充、验证、评审
/ql-deliver      # 交付:提交 PR,归档,推进下一阶段
/ql-fix <描述>    # 修 Bug(随时可用,循环外)
/ql-add <描述>    # 加功能(项目已初始化后,循环外)
/ql-replace <描述> # 替换功能(需求变了,新实现置换旧能力,循环外)
/ql-ddd          # DDD 结构审阅:四维度确定性体检 + 重构方案(只诊断,不改代码)
/ql-update        # 插件升级后跑一次:迁移项目工件到新版格式(dry-run 预览,自动备份)
/ql-init          # AGENTS.md 全局管控生成:宿主每轮会话自动注入,未敲命令的会话也按场景路由
```

---

## 交互面板:契约/流程图(0.22.0+)与可视化文档(0.24.0+)

器灵自带两个 UI Plugin 交互面板(需 ZCode Desktop v3.15.1+ 本地工作区)。打开方式一致:

1. **模型打开**:对会话说"打开契约面板"/"打开文档面板",模型调用 `ql_design_panel` / `ql_docs_panel` 工具,面板在宿主内打开;
2. **侧栏手动打开**:会话侧栏选择「器灵契约面板」/「器灵文档面板」;
3. 面板内随时点"刷新"重新读取磁盘最新工件(数据每次现算,不缓存)。

**契约面板**(只读,不修改工件):

- **契约**:按 tag 分组浏览端点,展开参数/请求体/响应,`$ref` 点击跳转对应 schema;
- **流程图**:渲染 event-flow.md 全部 Mermaid 图(时序图/状态图/流程图),可查看源码;
- **Schemas**:全量 components.schemas 树形展开与搜索。

数据源:当前工作区 `.qiling/planning/context/{openapi.yaml, event-flow.md}` + `STATE.md`(兼容旧 `.planning/` 布局)。

**文档面板**(0.24.0+,只读):把 `.qiling/docs/` 文档树(项目书 + 章节文档)渲染成三栏可视化文档——左侧篇目章节树、中部 markdown 正文(表格/代码块/mermaid 直渲)、右侧本页目录随滚动高亮;支持章节标题搜索与章内跳转,跟随宿主明暗主题。数据源:当前工作区 `.qiling/docs/README.md` + `chapters/*.md`。

Web 端/远程工作区暂不渲染面板(工具调用不受影响)。

---

## 目录结构

```
qiling/(器灵)
├── commands/                  # 12 个命令入口
│   ├── ql-scan.md             # 扫描代码 → 文档树
│   ├── ql-design.md           # 定方案(契约 + 流程图)
│   ├── ql-build.md            # 写代码(波次并行)
│   ├── ql-deliver.md          # 交付(PR + 归档)
│   ├── ql-doc.md              # 章节文档生成
│   ├── ql-fix.md              # 修 Bug
│   ├── ql-add.md              # 加功能
│   ├── ql-replace.md          # 替换功能(旧能力退场 + 新实现上线)
│   ├── ql-ddd.md              # DDD 结构审阅(四维度体检 + 重构方案)
│   ├── ql-next.md             # 下一步提示(状态感知入口)
│   ├── ql-update.md           # 升级迁移(工件 → 新版格式)
│   └── ql-init.md             # AGENTS.md 全局管控生成(管理块确定性渲染)
├── skills/                    # 嵌套式 SKILL.md(与命令同名)
│   ├── ql-scan/SKILL.md
│   ├── ql-design/SKILL.md
│   ├── ql-build/SKILL.md
│   ├── ql-deliver/SKILL.md
│   ├── ql-doc/SKILL.md
│   ├── ql-fix/SKILL.md
│   ├── ql-add/SKILL.md
│   ├── ql-replace/SKILL.md
│   ├── ql-ddd/SKILL.md
│   ├── ql-next/SKILL.md
│   ├── ql-update/SKILL.md
│   └── ql-init/SKILL.md
├── workflows/                 # 14 个工作流实现
│   ├── scan.md                # 目录扫描 → 文档树
│   ├── design.md              # 讨论引导 → 契约
│   ├── build-skeleton.md      # 波次并行骨架
│   ├── build-fill.md          # 波次并行填充 + 自动验证
│   ├── review.md              # 独立评审(验证通过后,交付前)
│   ├── deliver.md             # 交付编排
│   ├── doc.md                 # 章节渲染
│   ├── fix.md                 # 修 Bug 指导
│   ├── add.md                 # 加功能指导(定位 → 契约 → 增量构建)
│   ├── replace.md             # 替换功能指导(定位旧功能与调用方 → 策略冻结 → 处置旧端点)
│   ├── ddd.md                 # DDD 结构审阅(四维度体检 → 重构方案,不改代码)
│   ├── next.md                # 状态判定 → 下一步建议(决策表)
│   ├── update.md              # 升级迁移(dry-run → 备份 → 迁移 → 提示)
│   └── init.md                # AGENTS.md 全局管控生成(手写区智能层 + 管理块确定性层)
├── agents/                    # 4 个子智能体
│   ├── ql-design-coach.md         # 讨论引导
│   ├── ql-builder-coordinator.md  # 协调器(分析依赖、划分波次、派发、合并)
│   ├── ql-builder-worker.md       # Worker(单端点/事件的全新上下文执行)
│   └── ql-reviewer.md             # 独立评审者(全新上下文,三结论,只评审不修复)
├── templates/                 # 15 个工件模板
│   ├── openapi-spec.yaml
│   ├── event-flow.md
│   ├── decisions.md           # 决策轨迹(design 产出,add 追加,build/review/fix 消费)
│   ├── constitution.md        # 项目宪法(MUST/SHOULD 红线,design 阶段可选建立)
│   ├── state.md
│   ├── skeleton-plan.md
│   ├── build-report.md        # 骨架/填充报告(含旅程日志)
│   ├── wave-report.md         # 波次报告(每个 worker 一份)
│   ├── verification.md        # 验证报告(命令级证据)
│   ├── review.md              # 独立评审报告
│   ├── bugfix-report.md       # Bug 修复报告
│   ├── chapter.md / chapter-index.md
│   ├── config.json / config-schema.json
│   ├── ddd-blueprint.md       # DDD 改造蓝图(讨论会冻结制:子域/上下文/语言表/聚合/路线图/复检记录)
│   └── workflows/             # ZCode Dynamic Workflow 模板(ql-scan / ql-build / ql-deliver / ql-add / ql-replace / ql-fix / ql-ddd)
├── .zcode-plugin/                # Zcode 插件市场元数据
│   ├── plugin.json              # 插件清单
│   └── capability.json          # 运行时适配
├── docs/
│   ├── ARCHITECTURE.md
│   ├── WALKING-SKELETON.md
│   ├── PARALLELIZATION.md     # 并行策略详细文档
│   ├── CHAPTER-ARCHITECTURE.md # 章节文档架构(教科书骨架与严谨性约定)
│   ├── RELEASE-CHECKLIST.md   # 发版检查单(机械层 validate 断言 + 梳理层)
│   ├── REFERENCES.md          # 参考项目与借鉴点
│   ├── REVIEW-REPORT.md       # 评审报告样例
│   └── VERIFICATION-REPORT.md # 验证报告样例
├── scripts/validate.mjs       # 骨架 + 自描述一致性验证
├── scripts/migrate.mjs        # 升级迁移引擎(ql-update 的确定性层)
├── scripts/agents.mjs         # AGENTS.md 管控块渲染器(ql-init 的确定性层)
├── scripts/install-workflows.mjs # 动态工作流投放器(全局 + ~/.zcode/qiling 稳定入口)
├── scripts/build-prep.mjs     # 构建前确定性预编译(波次 + 单任务 briefs)
├── scripts/review-pack.mjs    # 评审前确定性预打包 + 静态预检
├── scripts/blast-radius.mjs   # 爆炸半径两跳影响面分析
├── scripts/change-delta.mjs   # 增量规格草案 changes/ 与归并
├── scripts/ddd-review.mjs     # DDD 四维度结构审阅
├── scripts/rename.mjs
├── scripts/convertClaudeCommandToClaudeSkill.mjs
├── scripts/convertClaudeAgentToZcodeAgent.mjs
├── LICENSE
├── CHANGELOG.md
└── package.json
```

---

## 与 GSD Core 的差异

| 维度 | GSD Core | 本骨架 |
|-----|----------|--------|
| 核心循环 | 5 步 | **3 步 + 3 旁路 + 1 维护 + 状态入口** |
| 命令 | 70+ | **11** |
| 子智能体 | 35+ | **4**(coach + coordinator + worker + reviewer) |
| 工作流 | 110+ | **13** |
| 适配运行时 | 17+ | **1**(Zcode) |
| 讨论产出 | 模糊决策记录 | **OpenAPI + Mermaid** |
| 构建方法 | 串行+波次并行 | **全自动波次并行 + Worktree 隔离** |
| 质量门 | 人工评审 | **契约验证 + 独立评审(全新上下文,三结论)** |
| 增量演进 | 无专门路径 | **/ql-fix(修 Bug)+ /ql-add(加功能,自动定位章节)** |
| 状态入口 | /gsd-next | **/ql-next(磁盘推导 + 决策表,只读零副作用)** |
| 上下文腐化防御 | 全新上下文子智能体 | **保留:每个 worker/reviewer 全新 200k 上下文** |

---

## 详细文档

- [架构说明](docs/ARCHITECTURE.md)
- [Walking Skeleton 方法论](docs/WALKING-SKELETON.md)
- [并行策略详细文档](docs/PARALLELIZATION.md)
- [参考项目](docs/REFERENCES.md)

---

## 许可证

MIT