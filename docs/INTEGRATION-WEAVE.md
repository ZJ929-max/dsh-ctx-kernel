# INTEGRATION-WEAVE — 与 weave 0.8.1 的接线取证

> 历史文档：接线结论已并入 SCHEMA-EVIDENCE.md（宿主 API）与 UPSTREAM-PR.md（是否需要上游改动）；
> 本文件保留符号/行号取证，升级 weave 后行号会漂移。

- 状态：v0.2 接线方案（供工程评审）
- 日期：2026-12-08
- 目标：回答"内核在哪个时刻被调用、如何拿 Snapshot、如何把 Plan 交给宿主、lease 如何与压缩互斥"，
  并给出"不改 weave 源码"的可行性判断。
- 证据标签：`[observed]` 本机安装产物直接读到；`[inference]` 推导；`未验证` 需要 spike。

## 0. 被检查的产物

| 项 | 值 |
|---|---|
| 包 | `dsh-compaction-weave@0.8.1`（`package.json`；`"license": "MIT"`）`[observed]` |
| 目录 | `<HOME>\\.dsh\\profiles\\desktop\\node_modules\\dsh-compaction-weave` `[observed]` |
| 入口 | `lib/bundle-index.mjs`（619,313 bytes，14,123 行）`[observed]` |
| 引擎 | `lib/bundle-engine.mjs`（2,252,028 bytes，49,143 行）`[observed]` |
| bundle 指纹 | 两个 bundle 头均为 `sourceSha256=f0be3292696bf6d6c1ed44e2018aab19d63cc574a03310d87ff646f85029f227` `[observed]` |
| 形态 | esbuild 单文件 bundle；内部保留 `// lib/<module>.js` 分隔注释，因此可按模块名定位 `[observed]` |

> 行号均指**本机 0.8.1 bundle**。升级后行号会漂移，接线实现必须以**符号名**定位，不能硬编码行号。
> 本文件中的行号只用于评审定位，不作为运行时依赖。

检查方式 `[observed]`：先用 `Select-String` 按符号名 grep，再用 `Get-Content -Skip/-First` 读局部；
没有把 2.25 MB 的 `bundle-engine.mjs` 整文件读入上下文。

---

## 1. weave 当前执行链（与本内核相关的部分）

`[observed]` 由 `bundle-engine.mjs` 的 `_registerPreStepHook` / `compactIfNeededInner` / `prepareAutoCompaction` 串起来：

```
agent/pre-step（每个模型请求前）
  ├─ recoverPending(session)                        // 未完成事务恢复
  ├─ spillTailToolOutputs / guardVisibleImageBudget
  ├─ proactive.consume(...)
  ├─ _compactBeforeResume(...)                      // idle compaction
  ├─ if config.auto: compactIfNeeded(agent,"pressure")
  │     └─ prepareAutoCompaction()
  │           ├─ measure(session) -> spec.thresholdTokens
  │           ├─ if total < threshold: return null   // ★ 触发/阈值
  │           ├─ initialTargetRange = selectCachePreservingRange(...) ?? selectCompactableRange(...)
  │           ├─ _runPreCompactHook(...)             // ★ 唯一公开的压缩前钩子
  │           └─ _busy.add(session)
  │     └─ runAutoStage1Masking(...)                 // ★ Stage-1：observation mask / microcompact
  │           ├─ planObservationMask(...) / planMicrocompact(...)
  │           └─ commitObservationMask(...) / commitMicrocompact(...)
  │                 ├─ session.append("compaction/prune", {...})
  │                 └─ session.append("tool/result", nextData, {surfaceOp:{op:"replace",...}})
  │     └─ 自动摘要批处理
  │           └─ commitSpanTransaction(...)
  │                 ├─ transactionAdapter.stage/commit（原子路径）
  │                 └─ 或 commitPublicSurfaceSync(...)
  │                       ├─ append("compaction/summary", {...})
  │                       └─ append("user/message", checkpoint, {surfaceOp:{op:"replace",startSeq,endSeq}})
  └─ next()
```

---

## 2. 候选接线点（≥3，逐项给符号 / 行号 / 作用 / 风险）

| # | 符号（文件:行） | 作用 | 风险 |
|---|---|---|---|
| **A** | `CompactionEngine._registerPreStepHook` → `ctx.on("agent/pre-step", ...)`（`bundle-engine.mjs:46559-46560`；由 `_registerHooks` 在 `46555` 调用） | **最自然的 Stage-0.5 入口**：每个模型请求前、weave 自己的 pressure 检查之前。payload 含 `agent`（`agent.session`）、`messages`、`signal`、`modelSelection`。weave 在这里做恢复、idle、pressure compaction；我们可以在同一事件里先做确定性清理。 | ① 事件监听顺序不保证（见 §4.1）；② 处理器抛错会中断整个 step（weave 自己就 `throw this._automaticFailure`）；③ 每个 step 都跑，必须自带"无候选/pressure 不足就零成本返回"；④ 改写历史会击穿 prompt cache（见 §5）。 |
| **B** | `runAutoStage1Masking`（`37517`）→ `planObservationMask`（`19418`）/ `commitObservationMask`（`19511`）；`planMicrocompact`（`32908`）/ `commitMicrocompact`（`33253`）；水位 `resolveStage1Watermarks`（`19402`，low=threshold×0.68，exit=min(threshold−1, threshold×0.95)） | weave 自带的"Stage-1 折叠/掩码"：把大工具输出**原地截断**成 head/tail + 标记，或把重复 read 折叠。它的提交原语 **恰好就是** `session.append("tool/result", nextData, {surfaceOp:{op:"replace",startSeq:seq,endSeq:seq}})`（`19585-19596`），与我们的 Plan 应用形态一致。 | ① 与我们的 stale/duplicate 语义**重叠**，两边都跑会重复计费/重复改写；② 它依赖 `archive.writeSpan`、`toolSourceStats`、`session.deriveEventMessage`，我们若先删/先替换，可能破坏其 source refs/深度统计；③ 它要求 `inspectCompactionEntryState(session).openTurn !== null`（`19515, 19558`）——只在 turn 内跑，不是 at-rest。 |
| **C** | `prepareAutoCompaction`（`37385`）；阈值判定 `if (total < spec.thresholdTokens) return null;`（`37430`）；pre-compact 调用 `_runPreCompactHook`（`37487`） | **压缩触发/阈值**是 Stage-0.5 的"前后分界"。清理若让 total 降到阈值以下，weave 本轮就完全不压缩——这正是 Stage-0.5 的价值；反过来，若清理不够，weave 继续走摘要。 | ① 阈值来自 token meter（`spec.thresholdTokens`），我们的 Snapshot.usage 必须与它同源，否则会误判；② `37430` 之前还有 `minGrowthTokens`、circuit breaker、checkpoint-only precheck 等早退（`37385-37480`）；③ 清理降低 total 后，`initialReductionTarget` 与 target range 都会改变，不能复用旧 range。 |
| **D** | `commitSpanTransaction`（`45315`）；原子分支 `transactionAdapter.probeSupport/stage/commit`（`45408` 起）；公开回退 `commitPublicSurfaceSync`（`45293`）；替换写入 `session.append("user/message", checkpoint, {surfaceOp:{op:"replace",startSeq,endSeq}, sourceEventSeqs:[...]})`（`45294-45299`） | **历史替换提交点**：weave 把 `[start,end]` 的 surface 节点替换成一条 checkpoint user/message。这是宿主的 `surfaceOp:replace` 语义，也是我们 Plan 最终要落成的形态。 | ① 原子路径依赖 `engine.transactionAdapter` 与 `session.restoreCompactionSurface`，第三方插件**没有公开的 stage/commit 入口** `[inference]`；② 只支持 `replace` / `append`，没有观察到 `delete`（`surfaceOp` 全量 grep 只出现 `replace` 与 `"append"`）；③ 绕过 journal 会导致 `compaction/start` 悬挂 → 下次恢复把会话判成 busy（`inspectCompactionEntryState` 逻辑 `18350`）。 |
| **E** | `weave/pre-compact` 钩子：`runPreCompactHooks`（`15824`），weave 侧调用 `_runPreCompactHook`（`46263`，实际调用在 `37487` / `region.js` 路径）；payload = `{sessionId, trigger, manual, focusInstruction, totalTokens, range, continuation}` | **唯一公开的"压缩前"扩展点**：可以 `{cancelled:true, reason}` 阻止压缩，或返回 `{additionalContext, focusInstruction}`（additionalContext 上限 1,000 字符；默认 5s 超时，`DEFAULT_HOOK_TIMEOUT_MS` `15645`；默认 fail-open）。 | ① **payload 没有 session 对象**，只有 `sessionId`，拿不到 surface/events，不能在这里直接跑清理 `[observed]`；② 返回值限制为 context/focus/cancel，不能提交 history；③ 超时/失败默认放行（`failClosed:false`），不能当作可靠性边界。 |
| **F** | `compactionWeaveRuntime` / `compactionWeaveGate` 服务：常量 `12326-12327`，提供 `13522` / `13543`；runtime 方法 `getEngineForSession` / `getDefaultEngine`（`12549` 附近） | 只读发现：拿到当前 session 的 weave engine，用于读取 `engine.config` / `engine._busy` / `_lastSpec` 等做**互斥与阈值判断**。 | ① `_busy`、`_measure`、`_lastSpec` 都是**下划线私有**，升级会碎（本机 `bundle-index.mjs:12523` 自己就在用）；② gate 服务只暴露 `{owner, ready, rewrites}`（`13543-13550`），**没有锁 API**；③ 注释明确 "load order is not guaranteed"（`13553`）。 |

---

## 3. 推荐的 v0.2 接线方案

### 3.1 组件与调用时刻

`[inference]` 推荐新增一个**独立的薄适配器插件**（例如 `ctx-kernel-dsh`），内核本身保持零宿主依赖：

```
DSH plugin (adapter)
  ├─ on "agent/pre-step"  ← 主入口（候选 A）
  │    1. 取 session = payload.agent.session
  │    2. 快速门禁：policy 开关、无候选、pressure 不足、compaction-in-flight → 直接 next()
  │    3. 取 lease（§3.4）
  │    4. 构建 Snapshot（§3.2）
  │    5. planPass(snapshot, policy) → Plan
  │    6. Plan.status !== ok → 记录 + 释放 lease + next()
  │    7. 写账本（receipts）→ 逐条 apply（§3.3）→ flush
  │    8. 释放 lease → next()
  └─ 可选：on "session/event" 只做观测/审计，不写
```

**为什么是 pre-step 而不是 pre-compact**：pre-compact 只有 `sessionId`，拿不到 session 句柄（§2-E），
无法构造 Snapshot 或提交替换；pre-step 是唯一同时满足"早于 weave pressure 判定"和"拿得到 session"的位置。

**执行时机建议分两阶段**：
- v0.2：pre-step，在**每个请求前**跑，但只在 `usage.promptTokens >= policy.triggerFloor` 时构建完整 Snapshot；否则 O(1) 返回。
- v0.3：优先在**turn 结束后 / idle** 跑（缓存已冷、不会击穿前缀缓存），pre-step 只做兜底。

### 3.2 如何拿 Snapshot（宿主事件 → 契约）

宿主侧可直接使用（weave 自己就是这么用的）`[observed]`：

| 需要 | 宿主调用 | 说明 |
|---|---|---|
| surface 事件序列 | `session.surface.nodes`（seq 数组） | **不要用数组下标当 seq**；`events[seq]` 在持久化日志有 header 记录时会错位（lcm `src/events.js:44-76` 的教训同样适用） |
| 单事件 | `session.eventAt(seq)` | 返回事件对象；weave 全篇使用 |
| 规范消息 | `session.deriveEventMessage(event)`（存在时） | 与模型实际看到的投影一致；weave `commitObservationMask` / `context-collapse` 都这样取 |
| 事件类型 | `event.type === "tool/result"` | 对应 `EVENT_KIND.TOOL_RESULT` |
| 工具名 / 路径 | 从对应的 tool call 事件或 host 的 tool locator 解析 | weave 有 `findToolLocator` / `toolSourceStats`；我们**不应 import weave 私有模块**，由适配器自己配对 call/result |
| 字节数 | `Buffer.byteLength(renderedText, "utf8")` | 必须与哈希/比较用同一份字节；图片块要按 policy 跳过或单列 |
| 用量 | host token meter 服务（与 weave `spec.thresholdTokens` 同源） | `engine._measure` 是私有方法，**不要在适配器里调用** `[inference]` |
| 压缩锁 | 自己扫描事件：未配对 `compaction/start` / `compaction/end`（算法同 `inspectCompactionEntryState` `18350`） | 只读、稳定；不要依赖 `engine._busy` |
| 缓存代数 | `session.surface.replaceGeneration`（若存在） | 用于 CAS；lcm 把它纳入缓存键 |

映射到 `CtxEvent` 时至少填：`seq`（surface seq，不是数组下标）、`kind`、`bytes`、`tool{name,kind,path,callId}`、`content{hash,text}`、`protected`。
**适配器契约**（写进 `src/adapter/README.md` 的 v0.2 版本）：
- 只有 **hit** 的 read 映射为 `TOOL_KIND.READ`；失败 read 要么不映射，要么增加到 `ToolRef.outcome`；
- 只有**成功**的 write 映射为 `TOOL_KIND.WRITE`；
- system / user / assistant / checkpoint / 事件本身永不为候选；
- `protected:true` 用于 open-turn 的最近事件、checkpoint、system head、图片/附件等 Policy 指定内容。

### 3.3 Plan 如何交给宿主应用

**关键发现** `[observed]`：weave 的 Stage-1 与正式压缩都只用 `session.append(type, data, {surfaceOp})`，
且 `surfaceOp` 的 `op` 在本 bundle 中只出现 `"replace"`（`19591, 35896, 39669, 45296, 45424`）与 `"append"`（`29503`）。
**没有 `delete` / `drop` 操作**。因此 `Plan.applyTo()` 返回"删掉事件后的新数组"只是纯函数视图，
**不能直接作为 host 提交格式**。

推荐的 apply 序列（镜像 `commitObservationMask` `19585-19605`）：

```js
// 每条 decision 独立、可回退；先账本，后替换
for (const d of plan.decisions.sort((a,b)=>a.unitSeq-b.unitSeq)) {
  // 1) 审计/可回查记录（宿主已有的事件类型；weave 掩码也这么做）
  session.append("compaction/prune", {
    shadowedRange: { start: d.unitSeq, end: d.unitSeq },
    shadowedSeqs: [d.unitSeq],
    shadowedTokenCount: estimateOriginalTokens,
  });

  // 2) 用"回执"替换原 tool/result；保持 toolCallId / role / 配对不变
  const nextData = {
    ...originalEvent.data,
    message: { ...originalMessage, content: [{ type: "text", text: d.receipt.text }] },
  };
  session.append("tool/result", nextData, {
    surfaceOp: { op: "replace", startSeq: d.unitSeq, endSeq: d.unitSeq },
    sourceEventSeqs: [d.unitSeq],
  });
}
await host.flushSession(session);   // 持久化后才算提交
```

注意：
- **必须复用原 `tool/result` 的 call id**。若把它替换成 `user/message`，会破坏 tool-call/result 配对；weave 的掩码保持 `tool/result` 类型正是这个原因。
- 回执文本来自 `decision.receipt.text`（已含 `recallId` 时一并写入）。
- 每条替换是单 seq，交错删除非连续区间也成立；但**顺序固定为 unitSeq 升序**，保证追加事件 seq 可复现。
- 若宿主提供 `transactionAdapter` / `restoreCompactionSurface`，优先走原子路径；第三方插件能否拿到该适配器 **未验证**。拿不到时，逐条替换 + 账本先行的语义是"每条删除独立可回退"，不是跨条原子；这需要在 ADR-0002 里明确（"全有或全无"是**决策校验**的全有或全无，不是崩溃原子性）。

### 3.4 Lease 与压缩互斥

lease 必须是**跨进程/跨会话**的文件锁，不能只是内存标志：

```json
{
  "schema": 1,
  "leaseId": "lease:<uuid>",
  "sessionId": "<session id>",
  "pid": 12345,
  "acquiredAtMs": 1760000000000,
  "baseHeadSeq": 1234,
  "baseReplaceGeneration": 7,
  "planId": "plan:<uuid>"
}
```

- 路径：宿主可写的 state 目录下，按 `sessionId` 哈希分片；**不放在插件源码目录**。
- 获取：`open(path, "wx")` 原子创建；失败则读文件，若 `pid` 不存活或超过 `leaseTtlMs` 则接管（记录接管原因）。
- 释放：`finally` 删除；进程崩溃留下的 stale lease 由下一次获取时按 TTL/PID 接管。
- **与 weave 的互斥现状** `[observed]`：weave 完全不读我们的 lease。它自己的互斥是
  `engine._busy` + `activeTransactions` + `progressTracker.hasActiveRun` + 未配对 `compaction/start`（`isSessionLockBusy` `36487`；`inspectCompactionEntryState` `18350`）。
  因此"lease 与压缩互斥"在**不改 weave**的前提下只能做到：
  1. **顺序互斥**：我们的 pre-step 处理器在返回 `next()` 前完成全部 apply + flush；weave 的 pressure 压缩在同一 hook 链中排在我们之后（**前提是监听顺序可控**，见 §4.1）。
  2. **提交前 CAS**：每次 append 前重读 `session.seq`、`session.surface.replaceGeneration`、未配对 `compaction/start`；与 lease 中记录的 base 不一致 → 立即停止剩余 decision，账本标记 "partial/aborted"，不 flush 半条。
  3. **手动/region 压缩兜底**：scan 到未配对 `compaction/start` 或 `activeTransactions` 迹象就整轮放弃。仍有"检查后、append 前"的微小竞态窗口 `[inference]`。
- 如果"严格互斥"是硬要求 → 必须改 weave（§4.3）。

---

## 4. "不改 weave 源码"可行性判断

### 4.1 不改源码能做什么

`[observed]` + `[inference]`：
- **读**：完全可行。`session.surface.nodes` / `eventAt` / `deriveEventMessage` / `surface.replaceGeneration` 都是 weave 正在用的宿主 API。
- **写**：可行。`session.append(..., {surfaceOp})` 是 weave 自己用的提交原语；第三方插件同样能调用。但没有官方文档保证其稳定性 `未验证`。
- **时序**：**不保证**。weave 在 `ctx.on("agent/pre-step")` 注册处理器；如果我们的插件也在同一事件注册，谁先执行取决于插件加载顺序，而 weave 自己的注释就说 gate 服务 "load order is not guaranteed"（`bundle-index.mjs:13553`）。因此"Stage-0.5 一定早于 weave"需要**实证 spike**，不能假设。
  - 兜底方案：即使我们排在 weave 之后，仍可清理**weave 本轮未消耗**的剩余工具结果；但那时 pressure 已经判定，Stage-0.5 的"阻止本轮压缩"价值消失。
  - 更稳的兜底：在插件配置中显式把 ctx-kernel 排在 weave 之前（若宿主支持 ordered plugin rows），并用 trace 证实。

### 4.2 不改源码的代价（必须写进 ADR）

1. **顺序不确定**（4.1）→ 需要一个"load-order 断言"的启动自检：在第一轮 pre-step 记录两个 handler 的先后，若顺序错误则降级为只读/告警。
2. **严格互斥做不到**：weave 不读我们的 lease；手动 `/compact` 与 region compaction 可能并发。只能用 CAS + 放弃剩余 decision 降低风险。
3. **prompt cache 击穿**：weave 默认 `cachePreservePrefix: true`（`8245`），并用 `selectCachePreservingRange`（`29145`）尽量保留前缀缓存。我们在历史中间替换 tool/result，会让该点之后的缓存前缀失效。收益必须按"省下的 token" vs "缓存 miss 成本"计价，不能只看 freedBytes。建议 Policy 增加 `cacheBreakEvenRatio` 或在 idle（缓存已冷）执行。
4. **与 Stage-1 重复**：默认 `observationMaskingEnabled:true` / `microcompactEnabled:true`（`DEFAULT_CONFIG` `8177-8198` 附近），weave 会先做截断/重复 read 折叠。若不希望在 Stage-0.5 之后再被 weave 改一遍，建议 v0.2 显式关闭这两个开关（纯配置，不改源码），或让 ctx-kernel 只处理 weave 不覆盖的规则（stale write / duplicate across sources）。

### 4.3 如果必须改 weave：最小改动面

按侵入度从低到高（**优先向上游提 PR，不 fork**）：

1. **给 pre-compact 钩子补 session 句柄**：`bundle-index.mjs` / 源 `lib/engine.js` 的 `_runPreCompactHook`（`46263-46288`）payload 增加 `session`（或新增 `weave/stage0` 事件）。约 1-3 行。收益：Stage-0.5 可在**确定的压缩前**执行，不再依赖 pre-step 顺序。
2. **在压缩入口检查外部 lease**：`prepareAutoCompaction`（`37385`，在 `engine._busy.add` 之前）与 `compactRegionInner`（`44113`，同样在 `_busy.add` 之前）各加一个 `ctx.get("ctxKernelLease")?.held(session.id)` 检查 → 返回 `null` / 抛 `busy`。约 2×4 行。收益：真正互斥。
3. **pre-step 顺序/优先级**：`_registerPreStepHook`（`46559`）接受一个外部注册的 `priority`，或在 `agent/pre-step` 链上暴露 `registerPreStepTask`。约 5-10 行。收益：不再赌 load order。

改动合计 **约 3 个文件、< 40 行**，但会触碰 weave 的 busy/lock 语义，必须与其测试套件一起跑（`scripts/test.mjs` / `--host`）。

---

## 5. 风险清单（评审用）

| 风险 | 等级 | 证据 / 缓解 |
|---|---|---|
| pre-step 监听顺序不确定，Stage-0.5 可能晚于 weave | 高 | `13553` 注释；启动自检 + 插件排序 + 兜底只读 |
| 改写历史击穿 prompt cache，净收益为负 | 高 | `8245` 默认 `cachePreservePrefix:true`；`29145` 选择保留前缀；Policy 加 break-even 或 idle 执行 |
| 手动/region 压缩与 apply 并发 | 高 | weave 不读外部 lease；CAS + 放弃剩余 decision；要严格互斥需 §4.3-2 |
| 失败 read / 失败 write 被适配器误映射为可证明对象 | 高 | CREMATOR 明确排除（`stale.ts:23-24, 50-51`）；适配器契约必须过滤 |
| hash-only 去重碰撞 | 中 | 上游用 `equalBytes` 二次确认（`level1-families.ts:120-153`）；我们需 bytes 或可信内容 |
| 只按单 seq replace，可能破坏 tool-call/result 配对 | 中 | 保持 `tool/result` 类型与 call id（weave 掩码同款）；提交前用 host pairing 校验 |
| `compaction/prune` / `surfaceOp` 是未文档化宿主契约 | 中 | `未验证`；升级 weave/DSH 时跑集成 spike |
| 图片/附件/二进制字节被当文本计 bytes | 中 | Snapshot `Content` 需按 block 类型计量；Policy 决定是否跳过 |
| surface seq ≠ 事件数组下标 | 中 | lcm `events.js:44-76` 已有 off-by-one 教训；只用 `eventAt(seq)` |
| 事务原子性：第三方拿不到 `transactionAdapter` | 中 | `未验证`；逐条替换 + 账本先行，ADR 明确"校验原子 ≠ 崩溃原子" |
| Stage-1 与我们重复改写同一结果 | 中 | 关掉 weave `observationMaskingEnabled`/`microcompactEnabled`，或按规则分工 |
| 升级后行号/私有字段变化 | 低-中 | 只依赖符号名与公开事件；私有 `_busy/_measure` 不进入生产路径 |

---

## 6. 上线前必须做的 spike（验收）

1. **顺序 spike**：同时安装 ctx-kernel adapter 与 weave 0.8.1，在 pre-step 打 trace，确认 ctx-kernel 的 handler 在 weave 的 pressure 判定之前；记录插件加载顺序。
2. **提交 spike**：在测试 session 上执行一次 `session.append("tool/result", nextData, {surfaceOp:{op:"replace",startSeq:seq,endSeq:seq}})`，确认：
   - `session.surface.nodes` 仍含该 seq；
   - `deriveEventMessage` 返回回执文本；
   - tool-call/result 配对仍平衡（weave 有 `toolPairingBalancedBefore/After` 可对照）；
   - `flush` 后重启进程仍能恢复。
3. **互斥 spike**：在 apply 过程中人为启动 `/compact`，验证 CAS 能检测到未配对 `compaction/start` 并放弃剩余 decision；记录竞态窗口是否可接受。
4. **缓存 spike**：测量一次 Stage-0.5 前后下一请求的 cache read/write 与成本，验证 Policy 的 break-even 阈值。
5. **语义 spike**：用 CREMATOR 的四个条件构造 fixture，确认 v0.2 规则与上游输出一致，尤其是 duplicate 保留最早、superseded 保留最新、closed miss episode 保留 unknown。

---

## 7. 结论（给评审的一句话）

`[inference]` **v0.2 可以不改 weave 源码跑通**：用 `agent/pre-step` 取 session、构建 Snapshot、产出 Plan，
再用 weave 同款的 `session.append(..., {surfaceOp:{op:"replace"}})` 逐条替换；前提是接受"监听顺序需实证、
严格互斥靠 CAS 而非 lease、prompt cache 会失效"这三个代价。
若产品要求"Stage-0.5 必须在 weave 之前且与所有压缩严格互斥"，则需要 §4.3 的约 40 行上游改动（优先 PR，不 fork）。