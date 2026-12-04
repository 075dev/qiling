# 事件流程(器灵 v0.16.0,spec-as-is)

> 本文件与 openapi.yaml 同为讨论阶段产出。器灵无消息队列,"事件"以
> **工件文件驱动**:STATE.md 状态流转、构建报告追加、决策账本追加
> 即协作事件,下游命令/agent 从磁盘读取,不依赖内存传递。

## 组件协作(sequenceDiagram)

### 场景 1:主线三步循环(design → build → deliver)

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant C as /ql-* 命令(Zcode 宿主)
    participant W as workflows/*.md
    participant CO as 协调器(coordinator)
    participant WK as worker(并行,worktree 隔离)
    participant RV as reviewer(独立评审)
    participant SC as scripts/*.mjs
    participant P as .planning/ 工件

    Note over U,P: 设计(ql-design + 可视化伴侣)
    U->>C: /ql-design
    C->>W: design.md
    W->>P: 视觉类架构/状态机写 design-draft.md → ql_design_panel(tab=draft) 实时看图拍板
    W->>P: 冻结后产出 openapi.yaml / event-flow.md / decisions.md
    W->>P: STATE.status = discussed(冻结门通过后)

    Note over U,P: 构建(ql-build)
    U->>C: /ql-build [--single-pass] [--review-depth=quick|standard|deep]
    C->>SC: scripts/build-prep.mjs(确定性产出 plan.json + briefs/ 切片)
    C->>W: build-skeleton.md(绿地) / build-fill.md(棕地单阶段直填)
    W->>CO: 派发(消费 plan.json,不再重推依赖)
    CO->>CO: 步骤 0 派发通道门控 + 批处理判断
    CO->>WK: 按波次并行派发(只读单任务 briefs/*.md,禁全量 cat)
    WK->>SC: test / typecheck / lint / build(存在即必须跑)
    WK-->>CO: 各端点实现 + 验证全绿
    C->>SC: 单次新鲜验证(主会话直跑,写带 HEAD SHA 的 verification.md)
    C->>SC: scripts/review-pack.mjs(过滤 diff + 静态 S3/S7 预检 → review-package.md)
    C->>RV: 独立评审(1 次 Read 包,禁全仓爬虫/禁重跑新鲜绿灯)
    RV-->>P: STATE.status = reviewed(approved)

    Note over U,P: 交付(ql-deliver)
    U->>C: /ql-deliver
    C->>W: deliver.md
    W->>P: 双门检查(验证过 + 评审 approved)
    W->>U: 提交 PR + 归档 → STATE.status = shipped
```

### 场景 2:旁路修 Bug(ql-fix,不推进章节阶段)

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant C as /ql-fix
    participant W as fix.md
    participant P as .planning/context/decisions.md

    U->>C: /ql-fix <bug 描述>
    C->>W: 复现优先
    W->>W: 固化失败测试(未复现不进入定位)
    W->>P: 查决策轨迹——是缺陷还是设计如此
    W->>W: 根因结论(未出结论禁止改代码)
    W->>W: 最小修复 + 回归测试
    alt 连续失败
        W->>U: 升级为设计层讨论(转 /ql-design 增量)
    else 通过
        W-->>U: 修复报告(--no-review 可跳过评审)
    end
```

### 场景 3:旁路功能替换(ql-replace,置换既有功能)

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant C as /ql-replace
    participant W as replace.md
    participant P as .qiling/planning/ 工件

    U->>C: /ql-replace <替换描述>
    C->>W: 定位待替换功能 + scripts/blast-radius.mjs 两跳影响面分级(certain/likely/unlikely)
    W->>P: (多任务/草案模式) scripts/change-delta.mjs create 隔离写入 changes/<id>/
    W->>U: 呈现新行为方案 + 替换策略(deprecated 过渡 | remove 立即移除)
    U->>W: 确认冻结(歧义度 ≤ 0.2)
    W->>P: 修订 openapi.yaml(或随交付由 change-delta archive 归并) + decisions.md 追加/取代 D-N
    W->>W: 增量构建:新端点实现 + 旧端点处置 + 调用方引用改写
    W->>W: 全量回归(证明 certain/likely 影响方全绿)+ 独立评审(查旧痕迹残留)
    W->>P: 章节正文更新为最新态 + 演进史附录追加
    W-->>U: 替换报告(.qiling/planning/replace/NNN-<slug>.md)
```

### 场景 4:可视化文档面板(ql_docs_panel,只读视图,0.24.0 起)

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户
    participant M as 模型/面板页面
    participant S as qiling-ui MCP 服务
    participant D as .qiling/docs/ 文档树

    U->>M: 要求查看项目书/章节文档
    M->>S: ql_docs_panel
    S->>D: 读 README.md 索引 + chapters/*.md(现算,不缓存)
    D-->>S: 文档树(frontmatter/篇目/正文/mermaid 块)
    S-->>U: 宿主打开 docs 面板(三栏:章节树/正文/本页目录)
    M->>S: ql_docs_data 或资源读取 ql://docs/data.json(兜底通道)
    S-->>M: 结构化 JSON(workspace/index/chapters/errors)
```

### 场景 5:AGENTS.md 全局管控生成(ql-init,0.25.0 起)

```mermaid
sequenceDiagram
    autonumber
    actor U as 用户/宿主会话
    participant C as /ql-init(主会话)
    participant A as scripts/agents.mjs
    participant W as 工件(.qiling/ + package.json)
    participant F as AGENTS.md(项目根)

    U->>C: /ql-init
    C->>W: 前置检查(.qiling/planning 存在?)
    C->>C: 首次生成:分析项目写项目概述(手写区;已有则不动)
    C->>A: node scripts/agents.mjs --root <项目根>
    A->>W: 提取宪法原则/契约版本与端点数/STATE 快照/章节索引/npm scripts
    A->>A: 渲染 ql:managed 管理块(触发表 + 铁律速览 + 纪律 + 位置)
    A->>F: 合并落盘(管理块外内容原样保留;内容未变不写)
    A-->>C: AgentsSummary(行数/版本/端点数/手写区保留)
    C-->>U: 报告 + 下一步提示
    Note over U,F: 此后宿主每轮会话自动注入 AGENTS.md——<br/>未敲 /ql- 命令的会话也按场景路由命令(全局管控)
```

## 关键状态机(stateDiagram)

`.planning/STATE.md` 的 `status` 字段(九值,全局唯一阶段状态源):

```mermaid
stateDiagram-v2
    [*] --> discussing: /ql-design 启动
    discussing --> discussed: 冻结门通过(ambiguity ≤ 0.2)
    discussed --> skeleton_complete: /ql-build 骨架阶段
    skeleton_complete --> verified: 验证全绿(test/typecheck/lint/build)
    verified --> reviewed: 独立评审 approved
    reviewed --> shipped: /ql-deliver 双门通过
    shipped --> [*]: 循环关闭,可开下一阶段

    discussed --> gaps: 评审发现契约缺口
    gaps --> discussing: 回讨论补契约
    skeleton_complete --> verification_failed: 验证失败
    verification_failed --> skeleton_complete: 定向修复后重验
    skeleton_complete --> blocked: 派发通道不可用
    verified --> blocked: 评审 rejected
    blocked --> discussing: 人工决策后回到对应阶段

    note right of gaps: 缺口态——契约与实现不一致,需补讨论
    note right of blocked: 受阻态——含 DISPATCH_CHANNEL_UNAVAILABLE
```

## 事件消息契约(工件驱动)

| 事件 | 写入时机 | Payload(文件与字段) | 消费方 |
|------|----------|------------------------|--------|
| `state.transitioned` | 每次阶段推进 | `STATE.md`(status, current_phase) | /ql-next 决策表、/ql-update 迁移 |
| `build.reported` | 每波合并后 | `.planning/build/` 报告 + progress 台账 | 协调器断点续跑、评审、/ql-doc |
| `decision.appended` | 每条新决策 | `decisions.md` 新行(append-only) | worker(设计意图)、/ql-fix(根因判定)、评审 |
| `contract.amended` | /ql-add 增量补契约 | `openapi.yaml` 就地修改 + Clarifications 行 | 增量构建 worker、评审 |
| `docs.refreshed` | ql-scan / ql-doc 产出 | `.qiling/docs/` 文档树 + INDEX | /ql-add 定位、后续阶段导航 |
| `agents.synced` | ql-init / scripts/agents 落盘后 | 项目根 `AGENTS.md` 管理块(ql:managed,含生成版本;不含日期——日期与 --check 漂移门互斥) | 宿主会话注入(每轮自动加载)、/ql-init --check 漂移检测 |
| `change.staged` | /ql-add / /ql-replace 建草案或归档后 | `.qiling/planning/changes/<id>/{meta.json,proposal.md,delta.yaml}` → 归档至 `changes/archive/<id>/` | /ql-next 多任务盘点、ql_design_panel 在途变更视图、/ql-deliver 交付归并 |
| `workflows.published` | ql-init / ql-update / 手动投放后(D21) | `~/.zcode/workflows/*.dwf.ts`(7 套,占位符已替换为稳定入口)+ `~/.zcode/qiling/{root.json,scripts/*.mjs,manifest.json}` | ZCode 工作流列表发现、`CreateWorkflow({ saved })` 按名调用、`install-workflows --check` 三重漂移检测 |

## 边缘场景(spec-as-is:存量既有行为,非待实现)

| 场景 | 期望行为(存量) |
|------|------------------|
| 派发通道不可用(Agent 工具未暴露 ql-builder-worker) | 协调器返回 DISPATCH_CHANNEL_UNAVAILABLE 并停止;禁止降级外部 CLI、禁止亲自实现 |
| .planning/ 存在但缺 STATE.md / config.json | migrate.mjs 显式警示块列出缺失项,不输出裸"无需迁移";/ql-next 指向 /ql-design 或 /ql-scan(不指 /ql-update) |
| worker 验证清单缺 lint / typecheck | 从 package.json scripts 自动探测:存在而没跑 = 未完成,整波回炉 |
| 共享接口被 ≥2 任务消费 | 共享依赖面分析强制前移 Wave 1 显式定稿(shared_interface),禁止各 worker `as unknown as` 绕行 |
| 验证失败 | stop_on_verify_failure = true:停止推进,不进入评审 |
| 交付时工作树脏 / 双门未过 | BLOCKED_BY_GATE:阻断交付 |
| 决策与既有 D-N 冲突 | 走"取代 D-N"流程修订契约,禁止静默推翻 |
