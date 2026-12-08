# 维护与审计

## 六步 gate

```powershell
pwsh -File scripts/verify.ps1
# SUMMARY: {"steps":[...],"results":{...},"failed":0,"total":6}
# GATE: PASS
```

## 三道检查

| 命令 | 作用 | 是否阻断 |
|---|---|---|
| `pwsh -File scripts/verify.ps1` | 测试 + 硬编码 + 分层 | 是 |
| `node scripts/audit-dead-exports.mjs` | src 导出是否都有消费者 | 否（评审清单） |

## 导出清理的注意事项

删一个内部 helper 前先确认所有调用点：
本轮删 `isToolResult()` 时漏了 `types.mjs` 内部唯一调用，
导致 `assertEvent` 抛 `isToolResult is not defined`，
最终表现为**所有计划被 invalid-snapshot 阻断**（测试立刻抓到）。
教训：这类错误不会在 import 期暴露，只在运行时路径上出现。

## 全量命令

```powershell
$env:ELECTRON_RUN_AS_NODE=1
pwsh -File scripts/verify.ps1
& $env:DSH_NODE_EXECUTABLE scripts/audit-dead-exports.mjs
& $env:DSH_NODE_EXECUTABLE scripts/verify-recall.mjs <evidence> <ledger>
& $env:DSH_NODE_EXECUTABLE scripts/audit-docs.mjs
& $env:DSH_NODE_EXECUTABLE scripts/self-test.mjs
```
## 本轮教训：recall 存什么

修复 0.1.3 的严重缺陷：宿主提交路径把**回执**写进了账本，
`recall` 取回的是回执文本而不是被删内容（测试只断言了"能取回"，没断言"取回的是原文"）。
新增的回归测试明确断言 `ledger.get(id).text === 原始工具输出`。
教训：可逆性测试必须比对**内容**，不能只比对"有值"。

## 另一个教训：子串替换

把文档里的 `evidence-pass.js` 替换成 `.jsonl` 时，命中了 `evidence-pass.jsonl` 的前缀，
得到 `evidence-pass.jsonlonl`。做字符串替换要带边界（扩展名后不能紧跟字母数字），
新加的 `audit-docs.mjs` 也用同样的边界规则，避免把 `.jsonl` 误判成 `.js`。
## 本机限制：pwsh/node 写不进工作区

尝试给 gate 加 `-Json <path>` 把摘要写文件时，`Set-Content` 报
`Could not find file ...`——工作区在 OneDrive 受控文件夹访问下，
pwsh/node 进程写这里会失败（表现为 ENOENT）。

结论：gate 不提供写文件选项；需要机器消费时解析 stdout 的 `SUMMARY:` 行：

```powershell
pwsh -File scripts/verify.ps1 | Select-String 'SUMMARY:|GATE:'
```
