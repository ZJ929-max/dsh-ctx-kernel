# 路线图

## P0 — 内核（当前）

- [x] 契约 + 运行时校验
- [x] 确定性规则：stale-read / superseded-reread / duplicate-bytes / empty-search
- [x] 全有或全无的 Plan 守卫
- [x] 回执 + 内存账本 + 逐字节召回
- [x] 适配器协调器（lease / compaction-in-flight / 先账本后应用）
- [x] 属性测试 + 硬编码/分层审计
- [x] 上游取证与 weave 接线点

## P1 — DSH 适配器（已完成，含真实宿主 spike）

- [x] 事件映射基础：工具表 / 路径归一化 / 字节与哈希注入（`src/adapter/mapping.mjs`）
- [x] Plan → 宿主无关的 replace 操作（`src/adapter/ops.mjs`）
- [x] 失败工具结果不进候选（`tool.outcome`）
- [x] 事件映射：`session.surface.nodes` / `eventAt` → Snapshot（假会话已测）
- [x] 提交层：`session.append("tool/result", ..., {surfaceOp})` + flush（假会话已测）
- [x] 持久账本：SQLite（`node:sqlite`）已实现并测试
- [x] 纯运行时：observe / apply / blocked 三路径
- [x] 宿主 Cordis 入口：`mount.mjs`（注入式；失败只告警，不阻断 step）
- [x] `tool/call` 形状取证与解析器（`createSessionToolResolver`）
- [x] 独立 profile spike：pre-step 顺序 / replace 语义 / 缓存代价（`docs/SPIKE-P1.md`）
- [x] 降级方案与上游最小 PR 面（`docs/UPSTREAM-PR.md`）
- [x] 观测：`scripts/report.mjs` 汇总 passes/decisions/freedBytes/账本条目
- [x] 召回：`scripts/recall.mjs`（人类侧，唯一打印正文的入口）
- [x] 代码自审：死导出清理 + `audit-dead-exports`（见 docs/MAINTENANCE.md）
- [x] 规则边界用例：多文件交叉 / 大小写路径 / 超长结果 / 图片结果
- [x] 插件 apply 端到端测试（replace 形状 + 回执 + 规则分布）
- [x] 多会话共享账本测试（3 个 session 写入同一 SQLite，重启后可读）
- [ ] 缓存归因（需要真实请求的 cacheRead 数据）

## P2 — 与 weave 合并（进行中）

- [x] 真实管线跑通：规则 → 计划 → replace → 账本（`docs/SPIKE-P2.md`）
- [x] weave 装进隔离 profile 并并存运行（prepend 顺序已解决，无需上游 PR）
- [x] 离线回放工具（`examples/dsh-spike/replay.mjs`）：复现真实决策
- [x] 上界估算（`src/replay/estimate.mjs`）：freedBytes × 剩余请求数
- [ ] 受控 A/B（待用户追加授权；预计 2 组 × 6–8 次请求）
- 把 `planPass` 接在 weave Stage-1 之前，作为零模型调用的预清理
- 用 weave 的归档事务承担账本，避免第二套持久化
- 用 weave 的 bench harness 跑 A/B：token 账单 / 召回 / 质量三列
- 当前**不需要**上游改动（见 docs/UPSTREAM-PR.md）；只有想让 weave 接管账本或支持并发时才提
- [x] v0.1 可安装化：dsh-ctx-kernel 包 + cordis.patch.yml（默认 observe + 空工具表，安全空转）
- [x] 安装/配置/回滚文档（docs/INSTALL.md）
- [x] 打包验证（pnpm pack，62 KB tarball，manifest 含 dsh.bundle.patch）
- [x] Release 一页纸（docs/RELEASE.md）
- [x] 卸载演练：add → remove → bundles 恢复，无残留
- [x] 安装路径实测：临时 DSH_HOME 里 `dsh plugin add` → bundles 注册 → dump-config 通过

## P4 — 模型侧召回工具（提案）

- [x] ctx_recall 工具实现（scope 限定、超长截断、插件自动注册）
- [ ] 在线验证模型能调用（待一次授权测试）

## P3 — 检查点锚点（lcm 机制）

- 在 v2 四节检查点里增加枚举式锚点清单 + `(seq N)` 指针
- [x] 确定性锚点提取与渲染（`src/checkpoint/anchors.mjs`，见 `docs/P3-ANCHORS.md`）
- [x] 锚点噪音初测（fixture + 类真实混合文本）
- [ ] 用真实代码会话校准噪音率（只统计，不打印正文）
- [x] 锚点注入器（append 第五节 + 去重 + 字符预算）
- [ ] 接进 weave 检查点渲染（需要上游或渲染层 patch）

## 不做的

- 不接管 `ctx.compaction`（ADR-0001）
- 不做代理层（ADR-0001）
- 不引入模型裁决（v0.1；keeplines/forgetall 等有独立证据后再评估）
