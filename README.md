# ctx-kernel — 上下文清理内核（Stage-0.5）

仓库：https://github.com/ZJ929-max/dsh-ctx-kernel

**状态：** v0.1 内核 + 契约 + 适配器协调器。**不碰宿主会话**；先在纯函数层证明规则、账本与回退语义，再接宿主。

## 为什么

压缩引擎（weave）解决"窗口快满时怎么缩"；它不解决"窗口里为什么一直在装垃圾"。
本内核做压缩之前的一道减法：**只对工具结果**，**只做能被确定性证明的删除**，
每次删除留下可逐字节还原的账本条目。模型裁决（keeplines/forgetall）不在 v0.1。

## 边界（不可越）

1. **只读宿主**：v0.1 没有任何宿主写操作，输出是纯数据 Plan。
2. **只碰工具结果**：user / assistant / checkpoint / 系统事件永不进入候选。
3. **单一写者**：真正应用历史重写的只有宿主压缩引擎；本内核只产出提案。
4. **无硬编码**：阈值、路径、工具名全部来自注入的 Policy；默认值集中在
   `src/policy/defaults.mjs`，每个值带单位与理由。
5. **全有或全无**：Plan 守卫校验全部决策，任一不过则整轮拒绝（不部分应用）。

## 结构

```
src/
  contracts/   纯数据契约（JSDoc typedef + 运行时校验），零依赖
  policy/      默认值与校验；唯一允许出现数字常量与工具名清单的地方
  core/        纯函数：indexer / rules / engine；不 import 任何宿主代码
  ledger/      账本接口 + 内存实现（生产实现由适配器注入）
  adapter/     协调器 + 映射 + Plan→Op 投影（lease / 压缩互斥 / 先账本后应用；不 import 宿主）
test/          node:test，直接跑 .mjs，无构建步骤
docs/adr/      架构决策记录（为什么这样切）
docs/          上游取证、weave 接线点、验收记录、规则贡献清单
```

## 验收

```powershell
pwsh -File scripts/verify.ps1
```

当前：**131/131 测试通过；硬编码与分层审计 0 违规**。
说明：Windows 桌面运行时是 Electron，不向父 shell 暴露退出码，脚本以 `RESULT: PASS` 行判定。

## 文档

- [决策记录](docs/adr/)：底座选择、单一写者、分层、无硬编码、许可证、无构建、跨规则存活守卫
- [工程约束落地表](docs/GUARANTEES.md)：每条要求 → 机制 → 验证
- [上游取证](docs/UPSTREAM.md)：复用了谁的什么（含 commit 与许可证）
- [weave 接线点](docs/INTEGRATION-WEAVE.md)：agent/pre-step、Stage-1、阈值、提交点
- [验收记录](docs/ACCEPTANCE.md)：本轮的测试与三个修复
- [P2 真实管线里程碑](docs/SPIKE-P2.md)：真实宿主里的一次删除（含会话日志与账本证据）
- [加规则的检查清单](docs/CONTRIBUTING-RULES.md)
- [安装与配置](docs/INSTALL.md)
- [观测与召回](docs/OBSERVABILITY.md)
- [更新日志](CHANGELOG.md)
- [Release 一页纸](docs/RELEASE.md)
- [P3 检查点锚点](docs/P3-ANCHORS.md)
- [维护与审计](docs/MAINTENANCE.md)
- [项目现状一页](docs/STATUS.md)
- [文档索引](docs/INDEX.md)
- [5 分钟离线 demo](docs/DEMO.md)
- [路线图](docs/ROADMAP.md)

## 已复用的机制

| 来源 | 复用什么 | 方式 |
|---|---|---|
| CREMATOR (Apache-2.0) | stale-read / superseded-reread / duplicate-bytes / empty-search 的证明语义与 receipt 形状 | 语义移植（重写，非复制），NOTICE 已记 |
| dsh-lcm (MIT) | checkpoint 锚点与 seq 指针的最小 schema | 仅 schema 参考，v0.2 采纳 |
| weave (MIT) | 宿主执行链与提交原语（`agent/pre-step`、`surfaceOp:replace`） | 设计参考 + 运行时取证，不复制代码 |
| billion-context | 缓存归因指标定义 | 仅借鉴，不引入代码（附加署名条款） |
