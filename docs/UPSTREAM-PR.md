# 上游改动：现在不需要

- 日期：2026-12-08（重写）
- 结论：**v0.1 的 Stage-0.5 不需要改 weave**。

## 为什么

Cordis 的事件是中间件链，源码原文（`@deepseek-ai/cordis/src/events.ts`）：

> Each listener wraps the rest of the chain: calling `next()` invokes the next
> listener (finally the built-in behavior); not calling it vetoes.

配合监听器选项 `{ prepend: true }`（布尔值是它的简写），我们的处理器：

1. 排在 weave 的 `agent/pre-step` 处理器之前；
2. 先完成自己的 plan + apply + flush，再 `return next()`；
3. weave 的处理器随后看到的是**清理后**的上下文与 surface。

这三条合起来就是 Stage-0.5 的语义，且完全在公开 API 内。

## 之前列的两个上游缺口，现在的状态

| 编号 | 内容 | 现在是否需要 |
|---|---|---|
| B1 | pre-compact 钩子 payload 补 `session` | **不需要**：我们在 pre-step 就用 `payload.agent.session`。 |
| B2 | 压缩入口检查外部 lease | **不需要**：同一链上串行，await flush 后 weave 才跑；只有跨进程并发才需要。 |
| B3 | pre-step 注册优先级 | **已由 `prepend` 解决**。 |

## 什么时候仍然值得提 PR

1. 想让 weave 的归档事务取代我们的 SQLite 账本（避免两套持久化）；
2. 想支持多进程/多客户端并发同一会话；
3. 想把确定性清理规则直接并进 weave 的 Stage-1。

这三点都属于 v0.2+ 的选择，不是当前阻塞。
