# ADR-0005：复用上游代码的许可证边界

- 状态：接受
- 日期：2026-12-08

## 事实

| 上游 | 许可证 | 复用方式 |
|---|---|---|
| dsh-compaction-weave | MIT | 设计参考；未来可反向贡献 |
| dsh-lcm | MIT | 检查点锚点格式参考 |
| Agent-Memory-CREMATOR | Apache-2.0 | 规则语义移植，需保留 NOTICE 与出处 |
| billion-context | MIT + 附加署名条款 | **不复制代码**，只借鉴观测指标定义 |

## 决定

- 任何逐字或近逐字移植的规则，在文件头写 `Port of <file> @ <commit>, Apache-2.0`，
  并在根 `NOTICE` 汇总。
- 不引入 billion-context 代码，避免附加署名条款传导到本项目。
- 本项目自身以 MIT 发布，便于被 weave 上游吸收。
