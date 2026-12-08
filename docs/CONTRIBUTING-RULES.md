# 加一条规则：检查清单

规则是最容易长出复合 bug 的地方，所以入口固定为五步。

1. **语义先于代码。** 写下：删除的前提是什么、删的是哪一份、幸存者是谁、
   反例是什么。若"前提"依赖别的规则的决定，停：这属于引擎职责（见 ADR-0007）。
2. **词汇表。** 在 `contracts/vocabulary.mjs` 加 `RULE.<NAME>` 与 `RULE_TRAIT`：
   `requiresSurvivingCopy` 是 true（冗余类）还是 false（有效性类）。
3. **规则文件。** `src/core/rules/<name>.mjs`：导出 `id`、`evaluate(unit, ctx)`。
   只 import contracts；不读 policy defaults；不出现裸数字（0/1/下标除外）；
   不做 I/O；不持有状态。
4. **注册。** 只改 `src/core/registry.mjs`。顺序规则：有效性类在冗余类之前；
   同类的按"更具体 → 更一般"。
5. **测试。** `test/rules/<name>.test.mjs` 至少覆盖：正常命中、protected、
   低于 barBytes、字段缺失、单副本、多副本、与其他规则的交叉用例。

## 合并前必须跑

```powershell
$env:ELECTRON_RUN_AS_NODE=1
& $env:DSH_NODE_EXECUTABLE scripts/run-tests.mjs
& $env:DSH_NODE_EXECUTABLE scripts/audit-no-hardcode.mjs
& $env:DSH_NODE_EXECUTABLE scripts/audit-layering.mjs
```

## 不允许

- 为修某个 bug 加特判（应升级为规则或 Policy 旋钮）
- 规则之间互相 import
- 在规则里读 `process.env` / 宿主配置 / 全局单例
- 修改 `planPass` 的守卫来放行不合规决定
