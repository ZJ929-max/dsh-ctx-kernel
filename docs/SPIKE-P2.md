# P2 真实管线里程碑：ctx-kernel 在活宿主里完成一次删除

> 历史记录：关键结论已并入 ACCEPTANCE.md / RELEASE.md；本文保留完整证据链。

- 日期：2026-12-08
- 环境：隔离 profile `ctxk-spike`（headless），provider `xiaomi/mimo-v2.6-flash`
- 挂载：`src/plugin.mjs`（`file:///`，YAML 配置工具表与策略，不装 npm 包）

## 结果

用"`read` 同一个文件两次"制造一对字节相同的读取，交由**自己的规则引擎**判定，
再由**自己的适配器**提交替换。全程没有手工构造 replace。

### 1. 规则与计划（`examples/dsh-spike/evidence-pass.jsonl`）

```json
{"mode":"observe","status":"ok","applied":false,"decisions":1,"freedBytes":2835}
{"mode":"apply","status":"ok","applied":true,"decisions":1,"freedBytes":2835}
```

### 2. 宿主会话日志（apply 运行）

```json
{"seq":23,"type":"tool/result","surfaceOp":"append","sourceEventSeqs":[22],
 "callId":"call_628ce0eec7274896acb0aa27","text":"<path>...big.txt..."}

{"seq":30,"type":"tool/result",
 "surfaceOp":{"op":"replace","startSeq":23,"endSeq":23},
 "sourceEventSeqs":[23],"callId":"call_628ce0eec7274896acb0aa27",
 "text":"[not retained] big.txt — superseded by a byte-identical reread (seq 28)"}
```

→ 被删节点 23 被**同一 callId 的回执**替换；模型下一轮看到的工具输出就是回执。
→ 规则来源是 `superseded-reread`（第二次读取 seq 28 与 seq 23 字节相同）。

### 3. 账本（`examples/dsh-spike/ctxk-ledger.sqlite`）

```json
[{"recall_id":"recall:fe72e4beb0c753ac07be7168","unit_seq":23,"bytes":2835,
  "t":"[not retained] big.txt — superseded by a"}]
```

→ 删除可逐字节召回；账本是持久 SQLite，重启后仍可读。

### 4. 缓存（指示性，不是受控 A/B）

| 运行 | 第 2 步 | 第 3 步 | 第 4 步 |
|---|---|---|---|
| observe | input 67 / cache 6784 | 816 / 6848 | 858 / 7616 |
| apply | 73 / 6784 | 820 / 6848 | **942 / 6784** |

→ apply 的第 4 步 cacheRead 停在 6784，observe 已涨到 7616：替换点之后的后缀失效，
约 **832 tokens** 由缓存读变成普通输入。freed 2835 bytes（约 700 tokens）。
→ 两个会话内容与步数不完全对齐，**只能作为方向性证据**；长会话的净收益需专门的 A/B。

## 结论

- 规则、引擎、适配器、账本、挂载点已经在真实宿主里串通，不是模拟。
- 单次删除的"省字节"与"缓存失效"同量级；胜负取决于**后续还有多少轮会重新读同一段**。
- 下一步（P2 剩余）：把 weave 装进同一个隔离 profile，做受控 A/B，回答"Stage-0.5 是否降低 weave 的总成本"。

## 复现

见 `examples/dsh-spike/patch.yml`（mode observe/apply 可切）与 `work/big.txt`；
凭据从 `~/.dsh/.credentials.yaml` 读入环境变量，不打印。
## 与 weave 并存（同 profile）

- 已把 `dsh-compaction-weave@0.8.1` 装进 `ctxk-spike`（bundles 里可见），
  `--dump-config` 显示 weave 的 gate 条目在 bundle 层、ctx-kernel 在 patch 层。
- **顺序问题已解决，不需要上游 PR**（Cordis 中间件链：调用 next() 才进入下一个监听器；我们 await 完成清理再 next()，weave 看到的是清理后的上下文）：Cordis 的 `ctx.on` 支持监听器选项
  （源码注释：a boolean is shorthand for `prepend`），本插件默认
  `ctx.on("agent/pre-step", handler, { prepend: true })`，因此 Stage-0.5 先于
  weave 的 pre-step 执行，与加载顺序无关。
- 真机验证：weave 在场时插件正常加载并产出计划（`decisions:1, freedBytes:2835`）。

## 受控 A/B 的限制

weave 的压缩阈值（默认 80%）在本次小任务上不会触发，所以"有/无 Stage-0.5 对
weave 总成本的影响"无法用这个样本回答。要回答它，需要一个接近阈值的会话或
一个可重复的长任务（下一步）。
### A/B 待授权

受控 A/B 需要连续多次模型请求（预计每组 6–8 次，共 2 组），
超出此前"1–2 次小请求"的一次性授权，已被审批闸门拦下（未产生费用）。
需要用户追加授权后才能跑；离线替代方案是用已录制会话的 usage 做估算，
但那只能给出上界，不能替代真实对比。
## 离线回放（无需授权、不花钱）

`examples/dsh-spike/replay.mjs <session> [--pre-apply]` 会把真实会话日志重建成表面、
跑一遍计划、并列出实际应用过的 replace。输出只有结构（规则名、seq、字节数）。

在 apply 会话上回放（`--pre-apply`）：

```json
{"plan":{"status":"ok","decisions":[{"rule":"superseded-reread","seq":23,"freedBytes":2835}]},
 "applied":[{"seq":30,"target":23,"end":23}]}
```

→ 回放算出的决策与当时真实应用的替换**完全一致**：同一输入 → 同一计划。
→ 这个工具可以在任意已录制会话上估算"如果当时开了 ctx-kernel 会删什么"，
   不需要再发模型请求，可作为 A/B 的离线上界。
### 上界估算（`--estimate`）

回放结果附带一个刻意保守的"上界"：

```json
{"decisions":1,"freedBytes":2835,"estimatedSavedTokens":1418,
 "bytesPerToken":4,"method":"upper-bound"}
```

公式：`freedBytes / bytesPerToken × 删除点之后的请求数`，**忽略缓存定价与重读**，
所以只能当上界，不能当承诺。真实净收益仍需受控 A/B。
> 更正（0.1.4，2026-12-08）：当时账本行存的是**回执**文本，不是被删原文；
> 这是 0.1.3 已修复的缺陷。上面的证据记录保留原样，新的行为以 CHANGELOG 0.1.4 为准。
