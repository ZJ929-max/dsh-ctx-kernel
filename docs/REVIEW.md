# REVIEW — Stage-0.5 对抗验证（task-3）

- 日期：2026-12-08
- 范围：只读审计 `src/`；新增 `test/adversarial/`、`scripts/audit-*.mjs`、本文件。未修改 `src/`。
- 结论：**当前无阻断项，建议合并**；下列 3 个缺陷均已由 lead 修复并复测通过，另列 3 项非阻断加固建议。

## 1. 本次实际执行的验证

环境：Windows / PowerShell 7.7 / `$env:ELECTRON_RUN_AS_NODE=1` + `$env:DSH_NODE_EXECUTABLE`；
没有使用 `node --test`（会 spawn 子进程并触发沙箱 EPERM）。退出码通过 `cmd /v:on ... !errorlevel!` 采集（PowerShell 的 `$LASTEXITCODE` 对 Electron 入口不可靠）。

| # | 命令 | 结果 |
|---|---|---|
| 1 | `scripts/run-tests.mjs`（第 1 次） | 48 tests / 48 pass / 0 fail，164.6ms |
| 2 | `scripts/run-tests.mjs`（第 2 次） | 48 tests / 48 pass / 0 fail，113.2ms |
| 3 | `node scripts/audit-no-hardcode.mjs` | 扫描 12 个 src 文件、4 个规则文件，**0 违规，退出码 0** |
| 4 | `node scripts/audit-layering.mjs` | 扫描 12 个 src 文件、19 条 import、4 条已注册规则，**0 违规，退出码 0** |
| 5 | 负向 fixture：`audit-no-hardcode.mjs test/adversarial/fixtures/hardcode` | **4 违规，退出码 1** |
| 6 | 负向 fixture：`audit-layering.mjs test/adversarial/fixtures/layering` | **8 违规，退出码 1** |
| 7 | 干净 fixture：`audit-no-hardcode.mjs test/adversarial/fixtures/clean` | **0 违规，退出码 0** |
| 8 | `RULE_TRAIT` 键检查 | `superseded-reread,duplicate-bytes,stale-read,empty-search-episode,call-echo`，**不含 `undefined`** |

负向 fixture 的输出证明审计不是"永远绿"：规则文件里的裸数字、`process.env`、宿主包 import、`policy/defaults.mjs` import，以及 core/contracts 的 `node:*`、规则互 import、非 registry 聚合、孤儿规则、core import 适配器都会被逐条定位到 `file:line`。

## 2. 交付物

1. `test/adversarial/invariants.test.mjs`
   - 自写 xorshift32 PRNG，**不用 `Math.random`**；固定种子，失败时打印 `seed + snapshot JSON`。
   - 240 个随机 snapshot（0–40 事件），混合 user / assistant / tool-result / checkpoint / system，随机 tool.kind / path / hash / bytes / matches / protected。
   - 断言：a) ok 计划 applyTo 后非工具事件数量与逐字节不变、revertToSeq 之前前缀逐字节不变；b) 被删 seq 集合 === decisions 的 unitSeq 集合且严格递增；c) freedBytes === 被删事件 bytes 之和；d) 对 apply 结果再 plan 必须为 `empty`；e) 所有 decision 的 `revertToSeq <= unitSeq`；f) 非法决策整轮 `blocked` 且零部分应用（5 种变异 + 非法 snapshot）。
   - 另有"同 seed 同 snapshot"确定性用例。
2. `scripts/audit-no-hardcode.mjs` + `scripts/lib/source-scan.mjs`
   - token 级扫描（注释、字符串、模板表达式、正则不会误伤）；规则文件禁止裸数字（允许 0 / 1 / -1 / 数组下标）；禁止 `process.env`、宿主包、`policy/defaults.mjs` import。
   - 支持 `[project-root]` 参数，便于负向 fixture 自测。
3. `scripts/audit-layering.mjs`
   - contracts 只能 import contracts；core 不得 import `policy/defaults.mjs` / `adapter(s)` / `node:*`；规则只能依赖 contracts 且互不 import；只有 `core/registry.mjs` 能聚合规则，并检查孤儿规则；ledger 是唯一允许 `node:*` 的层。
4. 负向/干净 fixture：`test/adversarial/fixtures/{hardcode,layering,clean}/`，仅用于审计自测，不会被 `run-tests.mjs` 收集。

## 3. 发现的问题（全部已修复并复测）

### 发现 1：跨规则内容归零（已修复，归属 lead / ADR-0007）

`duplicate-bytes` 选出的 keeper 可能被 `stale-read` 先删掉，随后 duplicate 又删掉其余副本，导致同一 hash 组一份不剩。
最小形态：read a@1(H1) → write a@2 → read b@4(H1)。修复：survivor guard + 规则分类（ADR-0007 v2）。复测用例见 `test/core/survivor-guard.test.mjs`。

### 发现 2：守卫过宽导致跨轮振荡（adversary 发现，lead 已修复）

随机属性测试 **seed=1844960726** 首先暴露：第一次 plan 为 ok，第二次 plan 仍非 empty，违反稳态不变量。
最小复现（修复前）：

```js
// snapshot.events:
// 0: tool-result search, bytes 900, hash "h", matches 0
// 1: tool-result search, bytes 900, hash "h", matches 0
// headSeq=1, usage={promptTokens:100000,windowTokens:100000}
p1 = planPass(snap, mergePolicy())
// => ok, reasons=["survivor-guard:1"], decisions=[empty-search seq 0]
applyTo(p1, snap).events // => [seq 1]
p2 = planPass(appliedSnap, mergePolicy())
// 修复前 => ok, decisions=[empty-search seq 1]（应为 empty）
```

根因：守卫为了给 duplicate-bytes 留副本，取消了 duplicate 的决策；但 keeper（空搜索）本身是 `empty-search-episode` 的有效性删除对象，下一轮才被删。修复：`RULE_TRAIT` 区分 redundancy / validity，只有 `requiresSurvivingCopy: true` 的决定参与守卫，并把有效性规则排在冗余规则之前（registry 顺序：stale-read → superseded-reread → empty-search-episode → duplicate-bytes）。复测该 seed 与全部 240 用例通过，二次 plan 均为 empty。

### 发现 3：`RULE_TRAIT` 键名笔误（adversary 发现，lead 已修复）

修复前 `src/contracts/vocabulary.mjs` 写成 `[RULE.EMPTY_SEARCH_EPISODE]`，但 `RULE` 只有 `EMPTY_SEARCH`，导致：

```js
RULE_TRAIT[RULE.EMPTY_SEARCH] === undefined
Object.keys(RULE_TRAIT) // 含字符串 "undefined"
```

当前 survivorGuard 用 `RULE_TRAIT[rule]?.requiresSurvivingCopy === true`，undefined 恰好等价 false，所以行为未坏，但契约是错的。已改为 `[RULE.EMPTY_SEARCH]`；复测键列表不含 `undefined`。

## 4. 非阻断的加固建议（未改 src）

1. `applyTo()` 不校验 decision 指向的 seq 是否真实存在。通过公开的 `plan()` 手工构造一个指向不存在 seq 的决策，`applyTo` 会原样返回事件，却报出非零 `freedBytes` 和 receipt。`planPass()` 不会产生这种计划，但宿主若从磁盘恢复/重放持久化 Plan，建议在 `applyTo` 增加"每个 decision.unitSeq 必须命中一个 tool-result 且 dropped 数量相符"的断言。
2. 裸数字审计按 ADR-0004 只覆盖 `src/core/rules/`；`core/engine.mjs`、`policy/defaults.mjs` 之外的未来 core 文件若出现魔数不会被本审计拦截。若要更严，可把规则扩展到整个 `core/`（阈值仍需走 Policy）。
3. `scripts/lib/source-scan.mjs` 是扫描器而非完整 parser：已处理注释、字符串、模板表达式、正则；不支持 JSX/TS 语法。当前仓库纯 ESM，无影响。
4. 仓库根目录存在 `_probe.mjs`（5 行临时探针，不在 `src/` 扫描范围）；合并前建议清理。`test/adversarial/.keep` 为空占位文件，可一并删除。

## 5. 审计覆盖与局限

- **无硬编码**：只对规则文件做裸数字检查（与 ADR-0004 一致）；`process.env` 与 import 检查覆盖全部 `src/**/*.mjs`。`policy/defaults.mjs` / `contracts/vocabulary.mjs` 作为常量定义文件被显式排除出裸数字检查。
- **分层**：用 import specifier 解析到 `src/` 内真实路径后判层，不依赖字符串前缀猜测；`core/registry.mjs` 是唯一允许 import 规则模块的文件，同时检查"每条规则都被 registry 聚合"。
- **随机测试**：固定种子可复现；240 例包含 protected、低字节、hash 碰撞、空搜索、matches 缺失、写入-读取同 hash、checkpoint 与非工具事件。

## 6. 合并结论

- 全量测试：48 / 48 通过（连续两次）。
- 两条审计在真实 `src/` 上 0 违规、退出码 0；负向 fixture 稳定退出码 1；干净 fixture 退出码 0。
- 3 个已发现缺陷均已修复并经本套随机用例与审计复测。
- **不阻断合并。** 第 4 节的 4 项为非阻断加固/清理项。
