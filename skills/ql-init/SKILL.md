---
name: ql-init
description: "AGENTS.md 全局管控生成 + ZCode 动态工作流投放——把器灵工作流纪律(按场景选命令触发表、宪法铁律速览、契约与决策纪律、STATE 位置快照)渲染进项目根 AGENTS.md 的 ql:managed 管理块(scripts/agents.mjs,幂等可重复、--check 测漂移),并把 .dwf.ts 模板投放到 ~/.zcode/workflows/ 让 ZCode 工作流列表真正可见(scripts/install-workflows.mjs,经 ~/.zcode/qiling 稳定入口转发,插件升级只需 --refresh)。手写区(管理块外)永不触碰。宪法/契约/STATE 演进后重跑同步。"
argument-hint: "[--check] [--workflows global|project|skip]"
allowed-tools:
  - Read
  - Write
  - Edit
  - Bash
  - Glob
  - Grep
  - TodoWrite
---

<runtime_note>
**Zcode:**
- 生成在主会话内联执行,不派子代理(串行小活:两次脚本调用 + 至多一次手写区补写)
- 手写区已有内容时,跳过项目概述补写——一个字都不动是硬纪律,不是建议
- `--check` 报漂移时只转述漂移事实并重跑渲染器,不手工编辑管理块"顺手修"
- 工作流投放默认全局级(`~/.zcode/workflows/`,本机所有项目可见、项目仓库零污染);`--workflows project` 才投到项目 `.zcode/workflows/`(会烘焙带版本号的插件路径,升级须重跑)
- 全局工作流经 `~/.zcode/qiling` 稳定入口转发到真实插件脚本:插件升级后只需 `--refresh`,工作流文件不动
</runtime_note>

<objective>
执行 AGENTS.md 全局管控生成(决策 D11)+ ZCode 动态工作流投放(决策 D21):

1. **环境确认** —— `.qiling/planning/` 存在?AGENTS.md 现状(无/有管理块/漂移)?
2. **手写区(仅首次)** —— 文件不存在或无项目概述时,AI 勘察后写一段简短概述(只写代理推不出来的东西);已有内容一个字不动
3. **确定性渲染** —— `node <插件目录>/scripts/agents.mjs --root <项目根>`:从宪法/契约/STATE/章节索引/package.json 提取,渲染 ql:managed 管理块合并落盘(块外原样保留,内容未变不写)
4. **动态工作流投放** —— `node <插件目录>/scripts/install-workflows.mjs`(默认全局):把 `.dwf.ts` 投放到 ZCode 真正扫描的 `~/.zcode/workflows/`,并把 `__QL_PLUGIN_ROOT__` 替换为不含版本号的稳定入口 `~/.zcode/qiling`(内含 `root.json` + 转发器),使任意项目都能定位插件脚本且插件升级不失效;`--workflows skip` 时跳过并在报告中说明
5. **校验收尾** —— `agents.mjs --check` 与 `install-workflows.mjs --check` 均应退出 0;报告管理块规模、手写区处置与工作流投放结果

边界:宪法/契约/决策是提取源只读不写;用户手写内容永不修改不重排;`--check` 模式只检测不修改。
</objective>
