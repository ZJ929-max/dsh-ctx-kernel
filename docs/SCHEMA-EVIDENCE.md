# 宿主 schema 取证（来自本机 app.asar 内的 dsh-session 源码）

- 日期：2026-12-08
- 方法：只读解包 `app.asar`，抽取 `@deepseek-ai/dsh-session` 的 TypeScript 源码；
  未读取任何会话正文。
- 用途：把适配器里"待验证的假设"替换成有出处的类型事实。

## 1. 事件类型

```ts
'tool/call': { turn: number; step: number; callId: ToolCallId; name: string; arguments: string }
'tool/result': {
  turn: number
  step: number
  message: ToolResultMessage        // 含 role / toolCallId / content / isError
  error?: { name: string; code: string; reason?: string }
  meta?: JsonValue
}
```

→ 工具名/参数在 `tool/call`，结果在 `tool/result`；两者按 `callId` 配对。
→ `arguments` 是**未解析的 JSON 字符串**，解析失败时不得猜参数。
→ `isError` 在 `message` 上，直接映射为 `tool.outcome`。

## 2. 表面操作（历史替换）

```ts
type SurfaceOp = 'append' | { op: 'replace'; startSeq: SessionSeq; endSeq: SessionSeq }

type SurfaceIntent = {
  surfaceOp: SurfaceOp
  // 除 assistant/message 外必须提供，且必须包含每一个被遮蔽的表面节点
  sourceEventSeqs?: SessionSeq[]
}
```

注释原文（节选）：

> `{ op: 'replace', startSeq, endSeq }` replaces surface nodes from `startSeq`
> (inclusive) through `endSeq` (inclusive) with this node. Both must exist as
> surface nodes in the current surface. `startSeq === endSeq` replaces a single
> node. The node's `sourceEventSeqs` must include every shadowed surface node.

→ 单条替换的正确调用形状：`append("tool/result", nextData, { surfaceOp: { op: "replace", startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] })`。

## 3. 会话 API（本机 dsh-session/src/index.ts）

```ts
get surface(): SessionSurface
eventAt(seq: SessionSeq): SessionEvent | undefined
append<T>(type: T, data: SessionEventMap[T], ...opts: [SurfaceIntent<T>]): SessionEvent
```

`SessionSurface.nodes` 为 `readonly SessionSeq[]`（模型可见顺序）。
→ 适配器用 `session.surface.nodes` 取表面、`eventAt(seq)` 取事件、`append` 提交；
这三处现已与源码一致。

## 4. 仍未取证

- `agent/pre-step` 的 payload 在实际运行中的字段（源码在 app 层，未抽取）；
- token usage 的可靠来源（用于 freed-ratio 守卫）；
- 缓存命中数据（需要真实请求）。
