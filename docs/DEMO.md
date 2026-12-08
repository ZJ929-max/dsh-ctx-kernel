# 5 分钟离线 demo

不需要宿主、不需要模型、不需要网络：

```powershell
$env:ELECTRON_RUN_AS_NODE=1
& $env:DSH_NODE_EXECUTABLE examples/demo.mjs
```

预期输出（节选）：

```text
plan: ok decisions: 1
  - rule=superseded-reread seq=1 freedBytes=880
after apply: nodes = 2,3,4
receipts: [not retained] a.ts — superseded by a byte-identical reread (seq 3) (recall:...)
recall bytes: 880 text length: 880
summary: {"passes":1,"appliedPasses":1,"decisions":1,"freedBytes":880,"recallEntries":1,"recallBytes":880,...}
```

它演示了完整链路：规则命中 → 计划 → 纯函数替换 → 账本写入被删原文 → 召回长度一致。
