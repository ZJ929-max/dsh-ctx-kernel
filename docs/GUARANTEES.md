# 三条工程约束怎么落地

用户要求：高内聚（防复合 bug 运行）、低耦合（防系统依赖 bug 运行）、无硬编码（防修 bug 引入新 bug）。
下面每条都给出"机制 → 代码位置 → 验证方式"。没有验证方式的一律不算数。

## 1. 高内聚

| 机制 | 位置 | 验证 |
|---|---|---|
| 一文件一规则；规则之间零 import | `src/core/rules/*.mjs` | `scripts/audit-layering.mjs` |
| 规则只接收 `(unit, ctx)`，不持有状态 | 同左 | 规则单测 + 随机属性测试 |
| 引擎只有两个出口：`planPass` / `applyTo` | `src/core/engine.mjs` | 契约测试 |
| 副作用只在协调器里排序 | `src/adapter/coordinator.mjs` | lease / 先账本后应用 / 失败 recovery 测试 |
| 全有或全无：任一决策非法 → 整轮 blocked | `engine.planPass` 守卫 | 注入坏规则的单测 |
| 跨规则内容存活：多副本组删后至少留一份 | `engine.survivorGuard`（ADR-0007） | `test/core/survivor-guard.test.mjs` + 随机测试 |

## 2. 低耦合

| 机制 | 位置 | 验证 |
|---|---|---|
| 依赖单向：contracts ← core ← adapter | 目录结构 | `audit-layering.mjs` |
| core 不 import 宿主、不 import policy/defaults | `src/core/**` | 审计脚本 |
| 宿主差异只出现在适配器的映射表 | `src/adapter/` | 审计 + 代码评审 |
| 账本、时钟、规则集全部注入 | `createCoordinator` / `planPass` 的 deps | 测试用内存实现替换 |
| 不 fork 上游、不改 weave 源码 | ADR-0001 | 仓库无 weave 副本 |

## 3. 无硬编码

| 机制 | 位置 | 验证 |
|---|---|---|
| 所有阈值集中且带单位/理由 | `src/policy/defaults.mjs` | 审计：规则文件裸数字即失败 |
| 语义词汇表集中 | `src/contracts/vocabulary.mjs` | 审计：字符串白名单 |
| Policy 运行时校验，未知键拒绝 | `mergePolicy` | 单测（越界/未知键） |
| 不读环境变量做分支 | 全仓库 | 审计：core 禁止 `process.env` |
| 特判必须升级为规则或旋钮 | ADR-0004 | 代码评审 checklist |

## 已知的"故意不覆盖"

- 模型裁决（keeplines/forgetall）：没有独立证据前不引入，避免把不确定性塞进核心。
- call-echo 规则：契约里还没有调用参数，规则保留为关闭且未注册（见 vocabulary 注释）。
- 缓存归因：属于观测层（P1），不进决策路径。
