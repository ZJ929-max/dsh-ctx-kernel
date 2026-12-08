# 验收记录

- 日期：2026-12-08
- 范围：ctx-kernel v0.1（纯内核 + 契约 + 适配器协调器）

## 命令

```powershell
pwsh -File scripts/verify.ps1
```

Windows 桌面运行时是 Electron：**不向父 shell 暴露退出码**，且沙箱禁止子进程命名管道。
因此每个脚本打印 `RESULT: PASS|FAIL`，`verify.ps1` 以该行判定，不用退出码。

## 结果

| 检查 | 结果 |
|---|---|
| 单元 + 契约 + 属性测试 | **131 / 131 pass** |
| 随机属性测试 | 240 个固定种子快照，二次 plan 均为 empty |
| 硬编码审计 | 12 个源文件 / 4 条规则，0 违规 |
| 分层审计 | 12 个源文件 / 19 imports / 4 规则，0 违规 |
| 负向 fixture | 硬编码 4 违规、分层 8 违规，均正确 FAIL |
| 报表自检（0.1.10 起） | self-test 联测 trail / markdown / verify-recall / summary，PASS |

## 对抗发现并修复的缺陷（本轮）

| # | 缺陷 | 发现者 | 修复 | 回归 |
|---|---|---|---|---|
| 1 | duplicate-bytes 的 keeper 被 stale-read 删掉 → 同 hash 内容全部消失 | rules-smith | engine survivor guard（ADR-0007） | survivor-guard 单测 |
| 2 | 守卫过宽：同 hash 两条空搜索被分两轮删，永不稳态 | adversary（seed 1844960726） | 规则分冗余/有效性两类；有效性类不参与守卫；顺序调整 | 稳态单测 + 随机测试 |
| 3 | `RULE_TRAIT` 键名笔误（`EMPTY_SEARCH_EPISODE`）→ 出现 `"undefined"` 键 | adversary | 改为 `RULE.EMPTY_SEARCH` | 键集断言 |

## P1 增量（同一日，第二轮）

- 契约新增 `tool.outcome`：失败的工具结果永不进入候选，失败的 write 不构成 stale 证明。
- `src/adapter/mapping.mjs`：工具表/路径归一化/字节与哈希全部注入，未知工具跳过而不猜。
- `src/adapter/ops.mjs`：Plan → 有序 `replace` 操作，回执与 recall id 贯通。

## P1 spike（隔离 profile，2026-12-08）

- pre-step 顺序：注册顺序稳定（order-a → order-b），payload 含 `agent`/`signal`。
- replace：`surfaceOp:{op:"replace",startSeq:18,endSeq:18}` 被接受，回读文本与 `toolCallId` 正确，模型可见。
- 缓存：替换点前 6528 cached tokens 不变；总量 6706 → 6635。
- usage 来源：最近 `assistant/message.data.usage`（含 `cacheReadTokens`）。
- 详见 `docs/SPIKE-P1.md`。

## P2 真实管线（隔离 profile，2026-12-08）

- `src/plugin.mjs` 以 YAML 配置挂载，规则命中后 `applied:true`；
- 会话日志 seq 30 为 `surfaceOp:{op:"replace",startSeq:23,endSeq:23}`，receipt 文本正确；
- 账本 `ctxk-ledger.sqlite` 含召回条目（2835 bytes）；详见 `docs/SPIKE-P2.md`。

## 未覆盖 / 下一阶段

- 宿主适配器（事件映射、apply、持久账本）：P1。
- weave 接线顺序需 spike；严格互斥需改 weave 约 <40 行（见 INTEGRATION-WEAVE §4）。
- 适配器契约要求：READ 仅映射 hit read，WRITE 仅映射成功 write（UPSTREAM §2.1）。
## v0.1 验收（2026-12-08，最终重跑）

- 测试：90/90 pass；硬编码审计 0 违规；分层审计 0 违规。
- 回放真实 apply 会话（--pre-apply）：决策 superseded-reread seq 23 / 2835 bytes，
  与实际应用的替换（seq 30 → 目标 23）完全一致；上界估计 1418 tokens。
- 汇总：passes 11 / appliedPasses 1 / decisions 4 / freedBytes 11340 / recallEntries 1。
- 安装：cordis.patch.yml 可组合（dump-config exit 0，id 存在）。
- tarball 安装（0.1.2）：临时 DSH_HOME 内 add tgz → bundles 注册 → dump-config 通过。
- 卸载演练（0.1.15 后）：add → remove → bundles 恢复为 base+headless，无残留。
