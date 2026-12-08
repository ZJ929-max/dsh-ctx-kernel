# ADR-0007：跨规则内容存活守卫

- 状态：接受（v2，2026-12-08 修订）
- 触发：
  1. rules-smith 发现 duplicate-bytes 与 stale-read 可各自删掉对方保留的那一份，导致
     同一段字节内容全部消失；
  2. adversary 发现守卫过宽会导致跨轮振荡：两条字节相同的空搜索结果被 duplicate-bytes
     先当成重复，守卫保留一份，下一轮 empty-search 又把它删掉，永远到不了稳态。

## 决定

1. **规则分两类**（`RULE_TRAIT`，位于 `contracts/vocabulary.mjs`）：
   - `requiresSurvivingCopy: true` —— 冗余类（superseded-reread、duplicate-bytes）：
     删除的前提是"别处还有这份字节"，所以同 hash 组必须至少留一份；
   - `requiresSurvivingCopy: false` —— 有效性类（stale-read、empty-search）：
     字节被证明无价值，整组删光是正确结果。
2. **优先级：有效性类先于冗余类**。无价值的单元必须按它自己的理由删除，
   不能因为"它和另一个无价值单元重复"而被当成冗余保留。
3. 引擎在收集完决定后跑守卫：若某组（副本数 > 1）删后一份不剩，只取消该组内
   **冗余类**决定中 seq 最大的那条；重复到稳定。纯有效性组不做任何取消。

## 后果

- 不变量 A：多副本组里，**冗余类删除**之后至少保留一份。
- 不变量 B：单次 apply 后再次 plan 必为 empty（稳态），不会跨轮振荡。
- 已知保守性：守卫保留"最新冗余副本"，可能不是语义最优；v0.2 若做两阶段全局
  解析，可把"取消"升级为"重指向"。
- 验证：`test/core/survivor-guard.test.mjs`(3 例) + 随机属性测试（二次 plan 为空）。
