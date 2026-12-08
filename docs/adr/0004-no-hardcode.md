# ADR-0004：无硬编码

- 状态：接受
- 日期：2026-12-08

## 决定

1. 所有可调值集中在 `src/policy/defaults.mjs`，每个值必须带：单位、范围、理由。
   只有组合根 `src/plugin.mjs` 可以合并默认值；core/rules 只能接收注入的 Policy。
2. 规则的判定只读 `policy` 与输入数据；规则文件里出现裸数字字面量（除 0/1 与
   比较下标）即审计失败。
3. 工具名、路径键、事件 kind 字符串集中在 `src/contracts/vocabulary.mjs`；
   其他文件只允许引用其中的常量。
4. 时间、大小、token 计数一律显式单位后缀（`Bytes`/`Tokens`/`Ms`）。
5. 禁止用环境变量在规则内部做分支；环境差异只能体现在注入的 Policy 上。
6. 禁止"为修复某个 bug 而加入的特判"：特判必须升级为通用规则或 Policy 旋钮。

## 审计

`scripts/audit-no-hardcode.mjs`：AST 级扫描（不依赖第三方解析器，用 node:vm 的
轻量 token 化 + 正则边界），检查裸数字、字符串字面量白名单、禁止的
`process.env` 读取。CI 失败即不可合并。
