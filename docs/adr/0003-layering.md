# ADR-0003：高内聚 / 低耦合的分层

- 状态：接受
- 日期：2026-12-08

## 决定

依赖方向严格单向：

```
contracts  <- policy  <- core/rules  <- core/engine
contracts  <- ledger (接口；实现由适配器注入)
```

- `contracts` 零 import。
- `platform/` 是唯一允许使用 node: 内置模块的通用层（编码、哈希）；`ledger/` 同样允许。
- `core/` 禁止 import 宿主包、禁止 import `policy/defaults.mjs`（只接收 Policy 值）。
- 规则模块之间禁止互相 import：每条规则只依赖 contracts 与自身。
- 适配器可以 import core；core 永远不知道适配器存在。
- 一个文件一个概念；模块公开面 = 具名导出，不导出内部辅助函数。

## 强制

`scripts/audit-layering.mjs` 在测试前跑：任何反向 import、跨规则 import、
core 中出现 `node:` 之外的宿主依赖 → 失败。
