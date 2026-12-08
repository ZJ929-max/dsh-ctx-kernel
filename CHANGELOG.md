# Changelog

## 0.1.21 — 2026-12-08

- 证据 journal 记录挂载诊断：mounted 行含 recallTool 状态（pending/registered/failed/unavailable/disabled）；
- 便于在线复测时直接用 evidence 判断注册是否成功，不必翻 stderr；

## 0.1.20 — 2026-12-08

- ctx_recall 注册改为 ctx.inject(['tools'], …) 延迟到服务就绪；无 inject 的宿主回退 ctx.get；
- 原因：插件挂载时 tools 服务可能尚未提供，直接读 ctx.tools 会静默跳过注册；

## 0.1.19 — 2026-12-08

- 修复 ctx_recall 未注册到宿主：Cordis 服务需通过 ctx.get('tools') 读取（ctx.tools 在未 inject 时不可见）；
- 首次在线测试证实：模型侧工具列表里没有 ctx_recall，根因即此；

## 0.1.18 — 2026-12-08

- 新增 scripts/compare.mjs + src/replay/compare.mjs：对比两个录制会话的逐步骤 usage 与总 token/缓存；
- 2 个单测；

## 0.1.17 — 2026-12-08

- ctx_recall 的参数 schema 收敛为 defineTool 编译后的形状（只保留 type/properties/required），
  避免宿主校验器拒绝额外关键字；

## 0.1.16 — 2026-12-08

- 实现模型侧 ctx_recall 工具（RFC 落地）：按 recall id 返回被删原文，scope 限定当前会话、超长截断；
- 插件在宿主提供 ctx.tools.register 时自动注册，可用 config.recallTool=false 关闭；
- SQLite 账本增加 scope 列（含旧库迁移）；policy 增加 recallMaxChars；
- 新增 6 个单测（工具命中/跨会话/截断/注册开关/shape）；

## 0.1.15 — 2026-12-08

- 插件对未知 config key 打 warning（不再静默忽略），配置漂移可见；
- 新增单测：未知 key 不阻断挂载，warning 含 key 名；

## 0.1.14 — 2026-12-08

- 新增 scripts/audit-fs.mjs：src 里只有 platform/journal.mjs 允许文件写入，其他模块写盘即失败；
- gate 增加 audit-fs 一步（六步）；

## 0.1.13 — 2026-12-08

- 新增 scripts/audit-network.mjs：src 不得引用 http/https/net/tls/dgram/child_process，也不得调用 fetch/WebSocket；
- gate 增加 audit-network 一步；

## 0.1.12 — 2026-12-08

- P3：新增 src/checkpoint/inject.mjs，把锚点清单注入检查点（跳过已出现项、按字符预算截断）；
- 3 个单测覆盖注入、去重、预算；

## 0.1.11 — 2026-12-08

- verify.ps1 输出一行机器可读 SUMMARY（每步 PASS/FAIL、failed、total）；

## 0.1.10 — 2026-12-08

- 新增 scripts/self-test.mjs：无宿主构建临时账本+证据，联测 trail / markdown / verify-recall / summary；
- verify.ps1 的 gate 增加 self-test 一步；

## 0.1.9 — 2026-12-08

- 新增 scripts/audit-docs.mjs：检查 Markdown 里引用的仓库路径是否都存在（含上游路径白名单）；
- 修正 ADR-0004 的 vocabulary 路径与 SPIKE-P2 的文件名；

## 0.1.8 — 2026-12-08

- 新增 scripts/audit-report.mjs：把审计流水渲染成 Markdown（会话汇总表 + 逐事件表）；
- 纯函数 src/report/render-trail.mjs + 2 个单测；

## 0.1.7 — 2026-12-08

- 新增 scripts/audit-trail.mjs：按会话汇总每条 pass（时间、状态、规则、字节、召回号及账本字节）；
- 纯函数 src/report/audit-trail.mjs + 2 个单测；

## 0.1.6 — 2026-12-08

- 新增 scripts/verify-recall.mjs：核对证据里记录的每个 recallId 是否仍在账本中；
- 纯函数 src/report/verify-recall.mjs + 3 个单测；

## 0.1.5 — 2026-12-08

- 回执措辞改为 `(recall id <id>; recoverable by the operator)`：明确这是操作者侧召回，不是模型工具；
- 证据 journal 增加 recallIds，便于运维核对；

## 0.1.4 — 2026-12-08

- 修复严重缺陷：宿主提交路径把**回执**写进了账本，导致 recall 取回的是回执而不是被删内容。
  现在账本存被删工具结果的原文，回执只作为模型可见的替换文本。
- 新增回归测试：recall 必须逐字等于被删原文。
- 新增离线 demo：examples/demo.mjs（plan → apply → recall，5 秒跑完）。

## 0.1.3 — 2026-12-08

- recall id 加入 session scope：相同 seq+text 在不同会话里不再撞 id（跨会话召回歧义的修复）。
- 修正保留策略测试的时钟，避免同时刻并列导致断言不稳定。

## 0.1.2 — 2026-12-08

- 账本保留上限：policy.recallMaxEntries（默认 5000，0 = 不限）；超出时删除最旧条目。
  被裁掉的 recall id 会失效，回执里的编号可能已过期。

## 0.1.1 — 2026-12-08

- 回执追加 recall id（`[not retained] … (recall recall:xxxx)`），人类读 transcript 时可直接召回；
  配置 `annotateRecall: false` 可关闭。

## 0.1.0 — 2026-12-08

首个可评审版本：纯内核 + DSH 适配层 + 真实宿主证据。

### 内核
- 四条确定性规则：stale-read / superseded-reread / duplicate-bytes / empty-search-episode
- 全有或全无的 Plan 守卫；跨规则内容存活守卫（ADR-0007）
- 回执 + 内存/SQLite 账本，逐字节召回

### 宿主适配
- session.surface.nodes / eventAt → Snapshot
- session.append("tool/result", …, { surfaceOp: replace, sourceEventSeqs }) 提交
- tool/call ↔ tool/result 按 callId 配对（失败工具结果不参与）
- Cordis 挂载：{ prepend: true }，先于压缩引擎执行；失败只告警

### 工具
- scripts/report.mjs：结构汇总（passes / decisions / freedBytes / 规则分布）
- scripts/recall.mjs：人类侧按 recallId 召回
- examples/dsh-spike/replay.mjs：离线回放真实会话，复现决策并估算上界

### 安装
- 包 dsh-ctx-kernel，dsh.bundle.patch，默认 observe + 空工具表（安全空转）

### 验证
- 90 项测试；硬编码审计与分层审计 0 违规
- 真实宿主：一次删除（2835 bytes）经会话日志与账本双向核对