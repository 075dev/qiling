# 模块目录与依赖规则模板

> 目标:**跨模块只允许 import 对方 `public/` 下的类型与接口。**
> 内部实现(domain/infrastructure/internal-*)对外不可见——这样内部怎么重构都不会波及调用方。

## 典型目录(以 TypeScript 为例,其他语言同理)

```text
src/
├── adventure/                        # 冒险模块(限界上下文)
│   ├── public/                       # ★ 对外契约:唯一允许被外部 import 的位置
│   │   ├── adventure-api.ts          # 对外接口(API 接口定义)
│   │   ├── adventure-commands.ts     # 命令参数类型
│   │   ├── adventure-views.ts        # 只读视图类型
│   │   └── adventure-events.ts       # 可选:对外发布的领域事件
│   ├── application/                  # 用例编排(应用服务)
│   ├── domain/                       # 领域模型:聚合/实体/值对象/规则
│   ├── infrastructure/               # 持久化、外部服务实现
│   └── internal-utils/               # 模块内共享工具(不再对外)
├── combat/                           # 战斗模块
│   ├── public/
│   ├── application/
│   ├── domain/
│   │   ├── scheduling/               # 子模块:行动调度
│   │   ├── targeting/                # 子模块:目标选择
│   │   ├── effects/                  # 子模块:效果结算
│   │   └── triggers/                 # 子模块:技能触发
│   └── infrastructure/
├── content/                          # 游戏内容(配置)模块
│   ├── public/
│   └── internal/
├── progression/                      # 局外成长模块
│   └── ...
└── presentation/                     # 界面/控制器(最外层)
```

## 依赖铁律

1. **跨模块只允许 import 对方 `public/` 中的类型与接口**;禁止 import 对方 `domain/`、`infrastructure/`、`internal-*/*` 的实现。
2. **依赖方向**:`presentation → 各模块 → 仅依赖其他模块的 public`;模块内 `application → domain → public`。
3. **多个模块都需要的通用内容/配置,收敛到一个独立内容模块**——一方不因使用它而成为"它的父模块"。
4. **同一模块内部**:优先普通函数/类直接调用,不为每一层强造门面/接口。

## 用各语言的机制落地边界

| 语言 | 可用机制 |
|---|---|
| TypeScript | 单包多模块时用 `package.json` 的 `exports` 白名单;或按包拆分只导出契约类;配合 `eslint-plugin-boundaries` / `no-restricted-imports` |
| Java / Kotlin | 模块系统(JPMS)或 Gradle/Maven 多模块;只把 public 契约置为 exported 包 |
| Python | 包级 `__init__.py` 显式导出 + `__all__`;内部前缀 `_`;配合 `import-linter` 定义契约 |
| C# | `internal` 关键字 + `InternalsVisibleTo` 白名单 |
| Go | 内部目录 `internal/`(编译器强制);跨包只导出契约类型 |
| Rust | `pub(crate)` 收敛可见性;workspace 分 crate |
| Unity / 其他引擎 | 程序集定义(Assembly Definition)之间仅引用契约 asmdef |

> **处方:** 如果语言层面只能靠约定(没有编译期/静态检查),在 CI 中加一个依赖检查脚本(grep import 路径或 AST 解析)作为护栏。
> 器灵已内置这条护栏:`ddd-review.mjs` 的 `cross-module-private-import` 规则(见下)。

## 器灵内置检查:`cross-module-private-import`

审阅器扫描跨模块 import 语句,检出绕过对方 `public/` 直连私有实现的违规:

```text
违规:  import { Order } from '../combat/domain/order.js'          ← 直连对方 domain
违规:  from billing.infrastructure.repository import Repo          ← 直连对方 infrastructure
允许:  import type { CombatView } from '../combat/public'          ← 走公开契约
允许:  import { x } from './domain/order.js'                       ← 同模块内部
```

规则要点:

- **识别层**:按 import 路径解析出目标模块与目标子目录(domain/application/infrastructure/internal-*)。
- **判定**:跨模块 + 目标是私有子目录 → `critical`。
- **证据**:报告输出 `file:line` 与实际 import 语句,可直接定位。
- **诚实边界**:动态语言、动态 import、路径别名(`@/`)、monorepo 跨包路径无法完全解析时,归入 `unverified`,不冒充已检查。

## 多人版本 / 联机注意事项

- 客户端与服务端各自采用上述结构;整体是否拆成多服务由部署/团队需求决定,**不因架构原因强拆**。
- 战斗/结算这类"决定胜负"的逻辑**不能放在不可信客户端**:服务端运行,或使用可信本地进程;结果提交必须带校验(签名 / 回放 / 服务端重算其一)。

## 新功能的推进顺序

1. 判定该功能涉及哪些模块(各模块做什么 / **不做什么**)。
2. 定义跨模块交换的数据与契约(新 Command / 事件 / 字段)。
3. 明确禁止事项(哪一方不得绕过对方直接改状态)。
4. 实现时只改被涉及的模块及必要的 `public` 契约。
