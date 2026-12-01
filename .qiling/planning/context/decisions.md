---
decisions_version: '1.0'
updated: 2026-12-01
active_count: 13
superseded_count: 0
---

# 决策轨迹(Decision Trace)

> 设计决策的留痕账本:**选了什么、为什么、否掉了什么、代价是什么**。
> 消费方:/ql-build 的协调器与 worker(理解设计意图,契约没规定的细节按决策精神补齐)、
> /ql-fix 的根因判定(行为异常先查"是缺陷还是设计如此")、独立评审(评审设计参照)。

## 决策记录(append-only)

| # | 决策(decision) | 理由(reason) | 否掉的备选(alternatives) | 代价(tradeoff) | 状态 | 日期 |
|---|----------------|---------------|--------------------------|-----------------|------|------|
| D1 | 设计目标 = 全量 spec-as-is 契约,不改任何实现 | v0.16.0 当日刚发,13 命令 + 7 脚本存量已全且无待设计新功能;先落基线,后续新能力一律走 /ql-add 增量,改造有契约与评审锚点 | 设计 0.17.0 新功能(无候选想法在案);子模块试点契约(试点后仍需全量,多一轮开销) | 20 端点一次性回填、契约体量大;纯对齐无新行为,需靠评审防"顺手改实现" | active | 2026-09-20 |
| D2 | 覆盖面 = 命令 + npm 脚本两层;4 个 agent 不进 paths | 用户面(/ql-*)与维护者面(npm scripts)是两个真实调用方;agent 是宿主派发机制的内部组件,属于时序图而非能力清单,混入会让 /ql-add 误把派发角色当可加端点 | 仅 13 命令(脚本行为无契约可依,评审对 migrate/docsmap 无据);全量含 agent(混淆用户面与内部派发面) | 多维护 7 个脚本端点;docsmap 的 8 个 CLI 参数面须随演进手动同步契约 | active | 2026-09-20 |
| D3 | 旧别名命令(ql-chapter/ql-discuss/ql-docsmap/ql-ship)收录并标 deprecated | 4 个旧名是存量可触发行为(输出改名提示),spec-as-is 忠实收录 + deprecated 让 /ql-build 与评审把它们当"存量不回归"对象而非待改造对象 | 不进契约(存在契约未覆盖的存量行为,后续增量改造时易被误伤) | 契约多 4 个仅转发条目,信息密度低 | active | 2026-09-20 |
| D4 | 棕地项目,契约对齐存量实现(spec-as-is),构建阶段禁止将存量实现 mock 化/重写 | 本仓库契约项全部在存量代码已有实现;无此决策则 /ql-build 缺省按绿地"骨架=mock"推进,worker 会把存量实现当障碍物清掉 | 无(冻结门棕地检测的二值判定,不落即错) | 构建阶段只能"存量不回归 + 契约缺口补齐",不能借构建之名重构 | active | 2026-09-20 |
| D5 | servers 转译为自定义 scheme `zcode-plugin://qiling` | 转译表有 vscode:// / bin:// / mcp:// 先例但无 ZCode 插件条目;按同一惯例自定 scheme,语义 = 插件宿主 + marketplace 安装态 | http://localhost(发明不存在的端口,误导 worker);省略 servers(丢宿主信息,评审无从判定运行环境) | 非标准 scheme,通用 OpenAPI 工具不识别,仅器灵链路内自洽 | active | 2026-09-20 |
| D6 | 动词转译:ql-next 唯一 GET,其余命令与全部脚本 POST | 转译表"动词 = 操作语义":ql-next 自我声明"只读零副作用",是唯一查询语义;旧别名虽仅输出提示但触发会话动作仍属执行;scripts 均为执行型 | 全部 POST(丢掉只读语义,/ql-next 的零副作用承诺在契约层不可见) | 混合动词要求消费方注意 GET 不产工件——恰与只读承诺一致 | active | 2026-09-20 |
| D7 | 新增 /ql-replace 功能替换技能,语义 = 置换(新端点上线 + 旧端点退役处置),与 add(纯追加)/fix(缺陷修复)划界 | 用户需求:功能的需求前后差异需要"针对性替换某个功能";替换必然带端点退役语义,复用 /ql-add 会让"顺带删旧"绕过门控,复用 /ql-fix 会混淆缺陷与设计变更 | 用 refactor 技能承载(2026-10-06 曾提出,但重构 = 行为不变的内部重组,无契约退役,与本需求不同,refactor 仍暂缓);不设技能、每次手工 /ql-design + /ql-add(退役语义无门控,契约与实现易漂移) | 多一个命令的文档与评审面;replace 与 add 触发场景相近,依赖 SKILL description 区分(替换 = 有既有功能退场,新增 = 纯追加) | active | 2026-10-10 |
| D8 | 替换策略默认"deprecated 过渡"(旧端点标 deprecated + 指向替代物),remove(立即移除)须用户显式确认且契约 major +1 | 本仓惯例:legacy-aliases 收录标 deprecated(D3),旧能力作为"存量不回归"对象保留到显式清理;默认过渡让替换可逆,调用方(其他 workflow/skill 引用)有时间迁移 | 默认立即移除(替换即删,调用方引用断裂,违背"存量不回归"纪律) | 过渡期契约中新旧并存,读者须看 deprecated 标记辨别现行;旧端点清理需要后续显式 major | active | 2026-10-10 |
| D9 | 0.22.0 漂移补录:MCP 工具纳入契约(新 tag mcp-tools,/mcp-tools/<名>),并补录漏录脚本 migrate:test / build:ui / verify:ui;动词转译沿用 D6(GET = 只读),ql_panel_data 成为第二个 GET——D6 的"唯一"是 0.16.0 存量快照的观察而非规则本身,D6 的转译原则继续有效 | 0.22.0 UI Plugin 轮在流程外实施,新增能力未走 /ql-add 契约门;D4 spec-as-is 要求契约与存量一致;MCP 工具是模型/面板可调用的真实能力面,不进契约则评审与后续增量对其无据 | 只补脚本不补 MCP 工具(能力面不完整,面板链路无契约依据);维持契约 0.16.0 不动(漂移固化,后续轮次继续失真) | 契约多一个 tag 层与 PanelSummary schema;转译表多一行 /mcp-tools 语义 | active | 2026-10-10 |
| D10 | 可视化文档面板(add-002):新增 docs surface(ui://qiling/docs.html + ql://docs/data.json + 工具 ql_docs_panel/ql_docs_data),markdown 渲染**自写轻量渲染器**(子集:标题/段落/表格/列表/代码块/行内代码/粗斜体/引用/链接/mermaid 直渲),不 vendored marked;markdown 源不动,可视化增值全在面板层 | 用户需求"文档应随插件 UI 能力进化为可视化文档";调研 Starlight/VitePress(三栏布局 + 章节树 + 本页 TOC)、Scalar/Redoc standalone(单文件模式 + 方法徽章)、docsify(运行时渲染)后取:三栏布局 + 单文件 + 运行时渲染,与 0.22.0 契约面板同架构(复用 qiling-ui 服务与 vendored mermaid);文档树实际用到的 markdown 子集小,自写渲染器零 XSS 面(输出节点全部走安全文本路径)、不引第三个 vendored 库(延续零 npm 运行时依赖红线) | vendored marked(~40KB,渲染能力强但直通原始 HTML 引入 XSS 面,还需另配 sanitize);生成独立 HTML 文档站点(脱离宿主,与 UI Plugin 方向相悖);改 docsmap.mjs 让 markdown 源更结构化(生成器域变更,超出"只构建新增部分"纪律,列为后续建议) | 自写渲染器不支持全部 markdown 语法(文档树用到的不在支持列表的语法会以纯文本呈现);渲染器代码由本仓自维护 | active | 2026-10-11 |
| D11 | AGENTS.md 全局管控生成(add-003):新增 /commands/ql-init + /scripts/agents,采用"**确定性管理块 + AI 手写区**"两层——scripts/agents.mjs 从工件(宪法/契约/STATE/章节索引/目标 package.json)提取事实渲染 `<!-- ql:managed:start/end -->` 管理块(按场景选命令触发表、宪法铁律速览、契约与决策纪律、STATE 位置快照、npm scripts),幂等可重复、--check 测漂移;AI 层(/ql-init)仅在首次生成时分析项目写一段项目概述进**手写区**(管理块外),脚本对手写区永不触碰 | 用户需求"插件没能通过 AGENTS.md 对项目全局管控"——未敲 /ql- 命令的会话不知道路由纪律,管控存在旁路;调研 agents.md 标准(根目录 Markdown/活文档/精简非默认约定)、ZCode /init(原生读根目录 AGENTS.md)、Claude Code /init(≤200 行、@path 模块化、社区警示自动生成易臃肿需策展)后取:管控事实从工件提取 = 可复现、幂等、--check 可测漂移(与 migrate/docsmap 同纪律),手写区保留 = 活文档由人迭代,直接回应"自动生成覆盖人工策展"的已知失败模式 | 全 AI 生成(Claude /init 式:每次输出漂移大、不可复现、易臃肿,--check 无从谈起);只生成不维护(宪法/契约演进后管控块过期即误导,无检测门);写 CLAUDE.md(器灵宿主是 ZCode,原生读 AGENTS.md,跨工具兼容留给需求出现再做) | 管控块与宪法/契约演进后须重跑 /ql-init(或脚本)才同步,过期靠 --check 提示;管理块标记是器灵私有约定,其他工具按普通注释忽略(无害但不识别) | active | 2026-10-11 |
| D12 | ql-scan 架构替换(replace-001):从"纯 Node.js/Web 静态正则脚本"替换为"**AI 跨语言深度解析 → `.qiling/scan/manifest.json` → `docsmap.mjs --manifest` 确定性渲染与实盘证据校验**"两段式;旧静态扫描降级为无 manifest 时的 deprecated 兜底 | 用户指出 ql-scan 仅支持 Node.js/Web 生态,需要解析任意语言整个项目并拆解功能/模块/API;静态正则无法跨语言(Python/Go/Rust/Java/C++/C#/Unreal/Monorepo)且无法做语义级功能与模块拆解;两段式让 AI 负责跨语言语义理解与拆解,脚本负责实盘校验每条 `file:line` 证据(文件存在且行号在界内,防幻觉)、确定性渲染文档树与索引、保留 manual 块与密钥扫描 | 为每种语言写独立静态解析器/AST(维护成本爆炸且违背零 npm 运行时依赖红线);全由 AI 直接手写全部 Markdown 章节(易丢失骨架/索引一致性/manual 保护区/密钥扫描/行号幻觉) | 完整 `/ql-scan` 需由 AI 先产出 `manifest.json`(不能仅靠离线单条 CLI 命令完成语义拆解);但产出 manifest 后可无限次确定性重渲染与 `--check` 校验 | active | 2026-12-01 |
| D13 | 集成 ZCode Dynamic Workflow(add-004):在 `templates/workflows/` 内置 `ql-scan.dwf.ts`、`ql-build.dwf.ts`、`ql-deliver.dwf.ts` 三套标准动态工作流模板,并在对应 SKILL.md 中联动 `CreateWorkflow` | 原型验证(dwfrun-fc67d4ca)一次跑通 4 模块/12 功能/51 API 并 0 轮修复通过 67 条实盘证据门控;Dynamic Workflow 的 `phase()` 阶段图、`artifact.board` 实时看板、`world.run` 确定性硬门控与 `ResumeWorkflowRun`/`AmendWorkflow` 断点缓存正好补齐纯 Markdown 提示词编排的短板 | 彻底废弃 Markdown 工作流全改 `.dwf.ts`(破坏无 Dynamic Workflow 宿主的兼容性);只放文档示例不随插件分发(用户需每次手写) | 多维护 3 份 `.dwf.ts` 模板,需随器灵流程演进保持与 `workflows/*.md` 同步 | active | 2026-12-01 |

## 质量标准(三条硬标准,不达标不算决策轨迹)

1. **reason 绑定具体细节** —— 必须引用本次讨论/本项目的事实(既有 schema、用户场景、宪法条文),不写"更优雅""业界最佳实践"这类万金油
2. **alternatives 是真选项** —— 必须是讨论中真实考虑过的命名方案,不是故意立起来打倒的稻草人
3. **tradeoff 是真代价** —— 写清这个选择"更差在哪"(性能、灵活性、迁移成本),不写审美托词("不够简洁")

## 不登记(显式排除)

- 用户显式指令 → 记 openapi.yaml 的 `## Clarifications`(那是 Q→A 记录,不是决策分析)
- 宪法已有条文 → 引用宪法编号即可,不重复成文
- 显然无争议的实现细节(文件命名、函数拆分)→ 不 trace,防账本被琐碎淹没

## 追加纪律

- 编号单调递增,不复用、不重排
- 推翻旧决策:旧行 status 改 `superseded(取代者:D-N)`,新行首列写 `取代 D-M`——**旧决策的分析过程是历史事实,删了它,后来者会重蹈覆辙**
- /ql-add 的每条新决策与本账本既有条目冲突时,必须走"取代"流程,**不允许静默另起炉灶**
