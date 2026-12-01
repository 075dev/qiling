# replace-001: ql-scan 升级为跨语言通用项目解析（两段式）

- **日期:** 2026-12-01
- **替换策略:** `deprecated`（向后兼容过渡；契约 `0.19.0` → `0.20.0`）
- **关联决策:** `D12`

## 1. 定位结论（三源证据）

1. **契约证据:** `.qiling/planning/context/openapi.yaml` 中的 `/commands/ql-scan` 与 `/scripts/docsmap`
2. **章节证据:** `.qiling/docs/chapters/chapter-08-ql-scan.md`
3. **调用方引用面:**
   - `skills/ql-scan/SKILL.md`（主入口技能，需重写为两段式通用解析）
   - `workflows/scan.md`（工作流定义，需重写为两段式通用解析）
   - `scripts/docsmap.mjs`（渲染与校验内核，新增 `--manifest` 主路径，旧静态扫描降级为 deprecated 兜底；保留 `--update-index` / `--check` 完全兼容）
   - `workflows/add.md`、`workflows/replace.md`、`workflows/doc.md`、`package.json`、`scripts/validate.mjs`（引用 `--update-index` / `--check` / 脚本存在性，保持完全兼容）

## 2. 替换方案

- **阶段 A（AI 跨语言解析）:** 识别任意项目生态（Python/Go/Rust/Java/C++/C#/Unreal/Node/多语言），通读源码拆解项目全貌、模块架构与依赖（`modules`）、功能域（`features`）、对外 API/接口清单（`apis`），每条强制附带真实 `文件:行号` 证据，写入 `.qiling/scan/manifest.json`。
- **阶段 B（确定性渲染与实盘校验）:** `scripts/docsmap.mjs --manifest <file>` 执行 Schema 校验 + 实盘证据校验（校验每个 `path:line` 文件存在且行号在文件行数范围内）+ 渲染起步章与各功能域章 + 合并索引 `.qiling/docs/README.md` + 保留 `<!-- manual -->` + 密钥扫描 + 骨架断言。
