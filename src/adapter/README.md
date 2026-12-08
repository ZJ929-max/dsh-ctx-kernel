# adapter 边界

`coordinator.mjs` 是唯一允许排序副作用的地方；它仍然不 import 宿主。
宿主适配器负责：

1. 把会话事件映射成 `Snapshot`（tool 名 → 语义 kind，路径归一化）；
2. 注入 Policy（来自 profile 配置，不来自环境变量分支）；
3. 提供 `apply({events, receipts, revertToSeq})`：回退 + 追加 + 原子提交；
4. 提供持久 `ledger`（实现与 `memory.mjs` 同形）；
5. 维护 `host.compactionInFlight` 与 lease 的可观测性（日志/状态面板）。

接线点候选与风险见 `docs/INTEGRATION-WEAVE.md`（upstream-scribe 产出）。
