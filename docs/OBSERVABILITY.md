# 观测与召回

## 汇总报告（只读，不打印正文）

```bash
node scripts/report.mjs <evidence.jsonl> <ledger.sqlite>
```

输出示例（真实 spike 数据）：

```json
{"passes":11,"appliedPasses":1,"decisions":4,"freedBytes":11340,
 "recallEntries":1,"recallBytes":2835,"lastAt":1796728053587,"rules":{}}
```

- `passes`：pre-step 触发次数（每次模型请求前一次）；
- `appliedPasses`：真正执行了替换的次数；
- `decisions/freedBytes`：计划层面的删除与字节数（observe 也算，所以会重复计数）；
- `recallEntries`：账本里可召回的条目数。

## 召回（人类侧）

```bash
node scripts/recall.mjs <ledger.sqlite> <recallId>
```

这是**唯一**会打印被删正文的入口；它不在宿主进程里运行，也不暴露给模型。

回执本身（模型看得见的文本）会带 `(recall id recall:xxxx; recoverable by the operator)`——
明确这是操作者侧召回，模型没有对应工具。读 transcript 的人可以直接用上面的命令召回。
证据 journal 的每条 pass 也记录 `recallIds`，便于运维核对。

## 会话对比（为 A/B 准备）

```bash
node scripts/compare.mjs <a.jsonl.zstd> <b.jsonl.zstd>
```

输出两边逐步 usage、总 token、总缓存读，以及每步 delta；只读结构，不打印正文。

## 按会话的审计流水

```bash
node scripts/audit-trail.mjs <evidence.jsonl> <ledger.sqlite>
```

输出每个会话的 passes / applied / freedBytes / recalls / missing，以及逐条事件的时间线；
`missing` 表示证据引用了但账本里已不存在的召回号（被保留策略裁掉或账本不匹配）。

## Markdown 报告

```bash
node scripts/audit-report.mjs <evidence.jsonl> <ledger.sqlite> [out.md]
```

输出会话汇总表 + 逐事件表；示例见 `examples/dsh-spike/audit-report.md`。

## 召回一致性检查

```bash
node scripts/verify-recall.mjs <evidence.jsonl> <ledger.sqlite>
```

核对证据里每个 recallId 是否仍在账本（可能被保留策略裁掉），输出 referenced/present/missing。

## 设计边界

- 汇总只输出结构数字，避免把工具输出带进日志/会话；
- 证据文件是 append-only JSONL，失败写不影响宿主；
- 账本是 SQLite，重启后可读；删除存储目录即清除。
- 默认最多保留 5000 条（`policy.recallMaxEntries`），超出删最旧；被裁掉的 recall id 会失败。
- recall id 的哈希包含 session id：不同会话里相同的 seq+text 不会撞 id。
