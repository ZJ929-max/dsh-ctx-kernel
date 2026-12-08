# UPSTREAM — 上游复用取证与语义核对

- 状态：v0.1 取证（供工程评审）
- 日期：2026-12-08
- 范围：本文件只回答两件事：
  1. 我们**复用了谁的什么**，以什么方式复用（逐字 / 语义 / 仅 schema 参考），许可证是否允许；
  2. CREMATOR 的四类确定性删除**真实条件**是什么，与 `src/core/rules` 的 v0.1 实现差在哪里，尤其"保留哪一份"。
- 证据标签：
  - `[observed]` 直接读到的源码、提交元数据或本机安装产物；
  - `[inference]` 由观察推导、上游代码未直接断言；
  - `未验证` 本机无法核对，必须由后续实验补齐。

> 取证方式 `[observed]`：GitHub Contents API `/repos/<owner>/<repo>/contents/<path>?ref=<sha>`
> 返回 base64 后本地解码；tree 列表用 `/git/trees/<sha>`（大仓库改用目录级 contents）。
> raw.githubusercontent.com 作为交叉校验（同一 SHA 返回 200）。所有引用固定到下面的 commit，
> 不使用 `main/master` 浮动引用。

---

## 1. 复用清单

| 上游 | 许可证 | 我们复用/参考的内容 | 复用方式 | 出处（路径 @ commit） |
|---|---|---|---|---|
| **Agent-Memory-CREMATOR** | Apache-2.0 `[observed]` | 四类确定性删除的**证明条件**与 receipt 形状：`stale-read`、`superseded-read`、`byte-identical-duplicates`、`closed-episode`（即我们的 `empty-search-episode`）；"一个节点一次 burn"、survivor 规则、at-rest + revertHistory 门槛、`barBytes=512` | **语义移植**（重写为纯 ESM；不复制 TypeScript 源码）；保留出处与 NOTICE | 仓库 `zman406986/Agent-Memory-CREMATOR` @ `c65cb78fd53b000d21f1d610342fd57adca77b3c`（main，2026-11-26） |
| **dsh-lcm** | MIT `[observed]` | checkpoint 的**锚点格式**与 **seq 指针最小 schema**：`shadowedRange{start,end}`、`shadowedSeqs[]`、`surfaceOp{op:"replace",startSeq,endSeq}`、`sourceEventSeqs[]`、逐字锚点 `(seq N)`、双价位（heuristic/route）、prep 哈希 | **仅 schema / 设计参考**（v0.1 无代码复制）；为 v0.2 的 Plan/回执字段提供依据 | 仓库 `zy-xyz/dsh-lcm` @ `8beff90ba428343c7030193ed4b7f8bda4deab38`（master，2026-12-08） |
| **dsh-compaction-weave** | MIT `[observed]` | **宿主事实**：Stage-1 掩码/微压缩、`agent/pre-step`、阈值触发、`surfaceOp:replace` 提交点、`compaction/start`、`compaction/end` 寿命协议、busy/lock 判据 | **设计参考 + 运行时证据**；v0.1 不复制代码（ADR-0001/0005） | 本机安装 `dsh-compaction-weave@0.8.1`：`<HOME>\\.dsh\\profiles\\desktop\\node_modules\\dsh-compaction-weave`；bundle 头 `sourceSha256=f0be3292696bf6d6c1ed44e2018aab19d63cc574a03310d87ff646f85029f227` |
| **billion-context** | MIT + 附加署名条款（ADR-0005） | 只借鉴观测指标定义，**不复制代码** | **不引入** | 本轮**未取证**；ADR-0005 已给出结论，保持不引入 |

许可证结论 `[observed]`：
- CREMATOR 仓库元数据 `license.spdx_id = "Apache-2.0"`；根 `LICENSE` 为 Apache License 2.0（11,351 bytes）。
- dsh-lcm 仓库元数据 `license.spdx_id = "MIT"`；根 `LICENSE` 为 MIT（1,066 bytes）。
- weave `package.json` 声明 `"license": "MIT"`，根 `LICENSE` 存在。
- 因此：**语义移植** CREMATOR 规则需要在派生文件头保留 `Port of <file> @ <commit>, Apache-2.0`，并在根 `NOTICE` 汇总；lcm / weave 只做 schema 参考时当前 `NOTICE` 的"none at v0.1"表述是准确的。
- 如果未来逐字复制 CREMATOR 的代码（而不是重写），还必须随分发附带 Apache-2.0 文本与其 NOTICE（Apache-2.0 §4）。本仓库自身以 MIT 发布不改变上游义务。

---

## 2. CREMATOR：四类确定性删除的真实语义

CREMATOR 的规则分两条执行路径，这一点必须先说清 `[observed]`：

1. **规则 pass（proof rules）**：`StaleReadRule`、`SupersededReadRule`，只在 `input.kind === "at-rest"` 且 `capabilities.revertHistory === true` 时产出（`packages/core/src/rules/proofs.ts:46-49`）。
2. **大清理 Level-1（prune lane）**：`closed-episode`、`stale-exact-reread`、`byte-identical-duplicates` 三个 family，按固定顺序跑在同一份 unit 列表上（`packages/core/src/prune/level1.ts:24-54`）。

两条路径共享同一个 `barBytes`（默认 512，`packages/core/src/config.ts:234`）和同一个 `UnitTracker`；证明都以"字节事实"为单位，不做语义判断。

### 2.1 stale read（读后文件被写过）

**上游真实条件** `[observed]`（`packages/core/src/rules/stale.ts:32-56`）：

- 主体必须是 `tool-result` 且证据 kind 为 **hit 的 read**；miss 的 read 不算，因为它返回的是错误而不是文件字节（`stale.ts:23-24`，`hitSpellings`）。
- 只检查**该 read 之后**的节点；写发生在读之前，read 已经反映了它，不构成证明（注释 `stale.ts:10-13`）。
- 后出现的写必须与 read 的 **hit spelling 集合有交集**：read 侧是 `hitSpellings`（仅命中的拼写），write 侧是 `writePathSpellings`（key、display form、declared target 的全部拼写）。
- **失败的 write 不产生任何拼写**，因此不算证明（`stale.ts:50-51`，注释引 ISSUE-328）。
- 时钟是**转录顺序**（数组下标 / 事件顺序），不是 wall clock。
- 删除对象是**较早的那次 read**；没有"保留副本"——它被证明过时，直接 burn。

**我们的 v0.1** `[observed]`（`src/core/rules/stale-read.mjs`）：

- 只认 `event.tool.kind === TOOL_KIND.READ` 且 `event.tool.path` 非空；
- 在 `index.byPath.get(path).writes` 里找 `seq > unit.seq` 的第一条 write，命中即删除该 read；
- receipt：`[not retained] <path> — read superseded by a later write (seq N)`；
- `revertToSeq = unit.seq`。

**差异（必须评审）**：

| 维度 | CREMATOR | ctx-kernel v0.1 | 影响 |
|---|---|---|---|
| read 是否必须 hit | 是 | 否（`ToolRef` 无 outcome 字段） | `[inference]` 若适配器把失败的 read 也映射为 READ，本规则会对"错误结果"产生未经证明的删除；建议适配器只映射 hit read，或给 `ToolRef` 增加 `outcome` |
| 路径同一性 | 拼写集合交集（可含别名/display form/declared target） | 单一 `path` 字符串严格相等 | 漏报（alias 造成的 stale read 检不出）；**不会误报**，方向安全 |
| write 是否必须成功 | 是（failed write 无拼写） | 未表达成功/失败 | 同 read：失败写可能导致误报，必须由适配器过滤 |
| 证明重算 | guard 从 snapshot 重新推导（`guard/checks-proofs.ts`） | 只做结构校验 `assertDecision` | v0.1 没有第二道语义 guard；建议在 engine 增加独立 prove 回调或在适配器层重算 |
| 删除粒度 | 整个 unit / 行范围 | 整个 event | v0.1 保守（ADR / `assertUnitIntegrity` 明确只支持 whole-unit drop） |

> 结论：v0.1 的 stale-read 是**更窄、更保守**的子集；真正的风险不在规则本身，而在**适配器如何填充 `ToolRef`**。适配器契约应写成："READ 只表示 hit read；WRITE 只表示成功的 write；否则不得进入 Snapshot。"

### 2.2 superseded reread（后一次读返回完全相同的字节）

**上游真实条件** `[observed]`（`packages/core/src/rules/superseded.ts:27-66`）：

- 主体是 read；`evidence.target` 必须非 null 且 `target.key` 非空（空 target 不分组，两次碰巧打印相同文本的无名 read 不是同一来源）。
- 只检查**该 read 之后**的同 target key 的 **read**；search/glob/other 不算 re-read。
- 比较的是 **unit span 的精确字节**：`equalBytes(later.bytes.slice(span), removed)`；不是"hash 相同"、不是"target 相同"。
- 后一次读的 body 更短、span 越界 → 不算（"a shorter later body is a different result"）。
- **witness 必须活过整批**：如果后一次 read 被同一批其它 plan 删掉（`reservedNodeIds`），不能引用它，否则 guard 必然拒绝（`superseded.ts:50-58`）。
- **保留后来（较新）的那一份，删除较早的那一份**（"the survivor is by construction the later one"）。

**我们的 v0.1**：`src/core/registry.mjs` 只注册了 `stale-read`。`superseded-reread` / `duplicate-bytes` / `empty-search-episode` / `call-echo` 只有 vocabulary 与 policy 开关，**尚未实现**。因此：
- 当前不存在"保留哪一份"的代码差异；
- 但 v0.2 实现时必须注意：`superseded-reread` 保留**最新**，`duplicate-bytes` 保留**最早**，两者方向相反，不能共用一个 survivor 规则。

### 2.3 duplicate bytes（跨 source 的字节完全相同）

**上游真实条件** `[observed]`（`packages/core/src/prune/level1-families.ts:158-201`）：

- 在 `closed-episode` 和 `stale-exact-reread` 处理完的剩余 unit 上做；
- 分组键 = `sha256 + byteLength`，组内再用 `equalBytes` 确认完全相等（hash 只用于分桶，最终判定是字节比较）；
- **保留每组最早出现的成员**（`head = members[0]`；代码注释：earliest 让 kept copy 在转录里最早，且 append-stable）；
- 其余成员删除，proof 记录 `keptUnitId`、`removedUnitIds`、`contentSha256`、`byteLength`；
- 三族跑完后有 **survivor gate**（`prune/level1.ts:44-49`）：如果某个删除会让某内容失去**最后一个 live copy**，或者它引用的 survivor 本身被本 plan 删除，则取消该删除（被取消的 unit 回到 kept/ask，不静默丢）。

**我们的 v0.1**：`src/core/indexer.mjs` 有 `byHash`（`content.hash` 非空即入桶），但 v0.1 没有规则消费它；`src/contracts/types.mjs` 的 `Content` 只有 `{hash?, text?, matches?}`，**没有原始 bytes**。`src/policy/defaults.mjs` 的 `exactBytes: true` 目前只是声明，core 无法强制执行字节级相等。

**差异/风险**：
- 只按 hash 分组会产生**哈希碰撞误删**；必须要求 `content.text` 或适配器提供可比较字节，并在规则内重新计算/比较。
- 必须保留**最早**一份；如果实现成"最新"，会与上游语义相反。
- 必须实现 survivor gate，否则可能删掉某内容的最后一份（尤其当同批 stale/superseded 也删了 keeper）。
- CREMATOR 的 duplicate 是 **Level-1 prune lane**，不是 proof rule；我们的 `RULE.DUPLICATE_BYTES` 若在普通 planPass 中执行，要单独补 survivor 校验。

### 2.4 empty search episode（closed miss-only episode）

**上游真实条件** `[observed]`：

- Episode 由 `EpisodeTracker` 按 `target.key` 聚合，id = `sha256(JSON.stringify([sessionId, target.key, ordinal]))`（`packages/core/src/episodes/tracker.ts:40`）；ordinal 是同一 target 在本 pass 的第几个 episode，**不依赖首个成员 node id**。
- 关闭原因只有 `path-idle` 与 `turn-end`；关闭条件由 `noNewPathSteps` / `completedThroughTurnOrdinal` 决定（`tracker.ts:78-120`）。
- 迟到的同 target result 会**重开**最近一个已关闭 episode，而不是开新 episode（`tracker.ts:188-200`）。
- Level-1 `closed-episode` 的资格（`level1-families.ts:27-51`）：`status === "closed"`、没有 hit node、没有任何 hit path、至少一个 miss node、`closedAtStep` 与 `closeReason` 非空。满足则删除 **miss body**；`unknown` body 保留（unknown 不是"不存在"的证据）。
- Seal 规则（另一条路径，`packages/core/src/rules/seal.ts:3-56`）额外要求：`sealMode === "append"`、`capabilities.atRest && capabilities.appendRecords`、`closedAtTurn` 非空、且 `currentTurnOrdinal - closedAtTurn <= sealMaxLatencyTurns`（默认 **1**，`config.ts:210`）。它不做删除，只 append 一条 `negative-fact` 记录。
- 注意：Level-1 closed-episode **没有** seal latency 上限；Seal 的 latency 是"何时落 negative fact"的条件，不是"能否删 miss body"的条件。

**我们的 v0.1**：`RULE.EMPTY_SEARCH` 只有 vocabulary / policy 开关，未实现；`CtxEvent` 没有 episode 概念，只有单事件 `tool.matches`（`src/contracts/types.mjs`）。因此 v0.2 需要适配器提供 episode 边界或至少 `{targetKey, status, hit/miss/unknown}`。

**命名差异**：我们的 `empty-search-episode` 比上游 **窄**。上游叫 closed miss-only episode，target 可以是 read 的路径，也可以是 search 的查询目标；不局限于 search 工具。建议二选一：
- 保留规则 id，但在 Policy/文档中明确"只处理 SEARCH target 的 miss-only episode"；或
- 改名为 `closed-miss-episode`（更准确，但属于 API 变更，需 ADR）。

### 2.5 "保留哪一份"总表

| 规则 | 删除谁 | 保留谁 | 证据 |
|---|---|---|---|
| stale read | 较早的那次 read | 无（被证明过时） | 写得更新，旧 read 字节不可能是文件现状 |
| superseded reread | 较早的 read | **最新**一次同 target 的等价 read | 后一次 read 已在转录里 |
| duplicate bytes | 同内容类中除最早者外的成员 | **最早**出现的一份 | 字节完全相同，保留最早使 plan append-stable |
| empty / closed miss episode | 该 episode 的 **miss** body | hit body、unknown body、所有非该 episode 内容 | miss 证明目标不存在；unknown 不证明 |
| call-echo（上游 ADR-0037） | 结果 payload 仅是自身 call 参数复述的 result | 无 | 未在我们的 v0.1 实现；`RULE.CALL_ECHO` 默认关闭 |

补充 `[observed]`：`call-echo` 在 `rules/types.ts` 的 `ProofKind` 中与三条规则并列，属于 proof family；我们的 vocabulary 已预留 `RULE.CALL_ECHO = "call-echo"`，policy 默认 `false`。

---

## 3. dsh-lcm：checkpoint 锚点与 seq 指针最小 schema

lcm 的 checkpoint 是"LLM 摘要 + 可回查的 seq 锚点"，不是纯确定性清理；我们**只**取它的锚点/指针 schema，不取摘要协议。

### 3.1 已观察到的字段（checkpoint / replacement / anchor）

| 字段 | 类型 / 含义 | 出处（`src/...` @ `8beff90`） |
|---|---|---|
| `compactionId` | UUID，整次压缩事务身份；start/summary/end 三处一致 | `src/region.js:412-418, 804-806, 846` |
| `sourceCommandId` | 可选，手动 `/compact` 来源 | `src/region.js:415, 806` |
| `turn` | 自动压缩时必须包在打开的 turn 里；手动为 null | `src/region.js:409-418` |
| `shadowedRange` | `{start, end}`，**inclusive** 的 surface seq 范围 | `src/region.js:808-811` |
| `shadowedSeqs` | 有序 surface seq 数组，实际被替换的节点 | `src/region.js:812` |
| `shadowedTokenCount` | heuristic 价格；token meter 折算 surface 用的持久价 | `src/region.js:553, 813` |
| `shadowedRouteTokenCount` | route 价格；缩小保证（shrink guarantee）的比较基准 | `src/region.js:554, 725` |
| `summary` | 摘要内容块数组 | `src/region.js:807` |
| `provider` / `model` / `maxTokens?` / `usage?` / `rawOutput?` | 生成来源与计量；deterministic rung 可缺省 | `src/region.js:814-826` |
| `surfaceOp` | `{op:"replace", startSeq, endSeq}`，**恰好三个 own keys**；其它形状会被 foldSurface 在提交时拒绝 | `src/region.js:828-838` |
| `sourceEventSeqs` | 来源事件 seq：start、summary、全部 shadowed seq | `src/region.js:839-843` |
| `startSeq` / `summarySeq` / `endSeq` | 事务结果里的三个位置指针 | `src/region.js:845-870` |
| `replaceGeneration` | surface 替换代数；lcm 用它检测"压缩期间 surface 是否被替换" | `src/index.js:869-883`（`agent.session.surface.replaceGeneration`） |

checkpoint 文本里的锚点 `[observed]`：
- header：`## LCM checkpoint: <N> nodes (seqs <start>-<end>, ~<shadowed> → ~<summary> tokens, <ratio>:1)`（`src/region.js:681`）。
- 逐字锚点行在**模型输出之后**由确定性代码追加 ` (seq N)`（`src/summarize.js:924-966`）；模型只被要求给字面串，不被要求给 seq。
- 已有指针的正则：`/\((?:seqs?\s+([\d,\s-]+))\)\s*$/`，支持 `(seq 39)` 与 `(seqs 1,3-5)`（`src/summarize.js:592`）。
- 归属算法：
  1. 只在该 checkpoint 的 `shadowedSeqs` 范围内，按事件渲染后的 body 建**大小写折叠**的 haystack（`src/summarize.js:632-742`）；
  2. 锚点必须在某个事件的渲染 body 中**逐字出现**；找不到则不追加指针（模型可能改写了它，猜一个指针会把 `lcm_expand` 带到错误文本）；
  3. 模型从子 checkpoint 抄来的指针是**CLAIM**，必须拿它命名的那个事件重新校验；失败则重归属到真正包含该串的事件，或只删指针保留文本（`src/summarize.js:942-966`）；
  4. 锚点节最多 **120 行**，超出按"有指针优先、低重复优先、模型原顺序"裁掉（`src/summarize.js:770, 872-1000`）。
- 逐字锚点节必须**排在摘要最前**，因为截断从尾部切（`src/summarize.js:34-41`）。
- 第二节是带类型的事实行：`主体.谓词 = 值 | 类型`，类型限定 `fact/number/time/event/preference/status/commitment`（`src/summarize.js:98-113`）。
- prep 哈希把 `shadowedSeqs` 与每个 seq 的 body 一起纳入，span 内容在相同 seq 下变化会 miss（`src/prep.js:33-45`）。

### 3.2 未来 v0.2 可采纳的最小字段清单

只列**对 ctx-kernel 有用**的字段，不照搬 lcm 的摘要协议：

| 我们的字段（建议） | 来源 | 用途 | 是否 v0.2 必需 |
|---|---|---|---|
| `planId` | lcm `compactionId` | 一次 pass 的幂等键 / lease 关联 | 是 |
| `sessionId` | lcm `lifecycle` | 账本分片、lease 键 | 是 |
| `baseHeadSeq` / `baseReplaceGeneration` | lcm 的 surface 稳定性检查（`shadowedSeqs` + `replaceGeneration`） | CAS：提交前发现 surface 变了就整轮放弃 | 是 |
| `decisions[].unitSeq` | lcm `shadowedSeqs` / `startSeq` | 精确定位要替换的事件 | 是 |
| `decisions[].anchorSeq` | lcm `(seq N)` | 回执里让人类/模型能回查"这条删除基于哪个事件" | 是 |
| `decisions[].proof` | CREMATOR `proof` 对象 | 规则名 + 字节事实（readSeq/writeSeq/sha256/length/keptUnitId） | 是 |
| `shadowedRange` | lcm | 汇总视图 / 日志 / 跨度校验 | 建议 |
| `shadowedSeqs` | lcm | 精确的替换集合（不是连续区间时必需） | 是 |
| `freedBytes` / `freedTokens` | 本内核 Policy | 成本收益与 floor 判定 | 是 |
| `surfaceOp` | lcm / weave | 交给宿主的唯一提交形状；当前只观察到 `replace` | 是 |
| `sourceEventSeqs` | lcm | 宿主审计 / 回滚追踪 | 建议 |
| `shadowedTokenCount` + `shadowedRouteTokenCount` | lcm 双价位 | 避免 heuristic 价与 route 价混用 | 建议 |
| `preHash` | lcm `prep.js` | 防止"同 seq 内容被改写"后仍按旧计划提交 | 建议 |

**不要照搬**的：LLM 摘要正文、六节中文 prose 骨架、120 行上限（这是 lcm 的 prompt 预算，不是我们的规则）、checkpoint 的 DAG/condensation、`anchorPointers` 的模型改写容错（我们做确定性删除，不依赖模型输出）。

---

## 4. 我们对上游的净差异（一句话版）

- `[observed]` CREMATOR 的证明是**字节级 + hit/miss 语义 + 同批 survivor**；v0.1 的 stale-read 是**单路径字符串 + 无 hit/miss + 无 survivor** 的窄子集。
- `[observed]` CREMATOR 对同一内容在"重读"与"跨源重复"上保留方向相反（新 vs 早），且用 survivor gate 解冲突；我们的 planPass 目前没有 survivor 概念。
- `[observed]` lcm 的 seq 指针是**事后确定性归属**，不是模型生成的；我们的 receipt 也应走同样的"先证明、再写指针"路线，而不是让模型写 `anchorSeq`。
- `[inference]` 如果 v0.2 直接采用 lcm 的 `surfaceOp{op:"replace",startSeq,endSeq}`，则"删除"在宿主上表现为**用一条回执消息替换原事件**，不是把事件从数组里抹掉；`Plan.applyTo()` 返回"更短的事件数组"只是纯函数视图，不能直接当作 host 提交格式。

---

## 5. 未验证 / 待办

1. `未验证` CREMATOR 的 `guard/checks-proofs.ts` 具体如何从 snapshot 重算 proof（本轮只读 rules 侧；guard 目录未逐行取证）。若 v0.2 要照搬"guard 重算"，需要补读。
2. `未验证` CREMATOR 的 `closed-episode` 在 engine 的哪一处被调用、是否也受 at-rest 限制（规则文件本身没写 gate，gate 可能在 `prune/pass.ts`）。v0.2 实现前需确认。
3. `未验证` lcm 的 `replaceGeneration` 在 host 侧的递增/校验语义（只看到 lcm 读取它）。
4. `未验证` billion-context 的许可证附加条款具体文本；ADR-0005 的选择是"不引入代码"，本轮不改变该结论。