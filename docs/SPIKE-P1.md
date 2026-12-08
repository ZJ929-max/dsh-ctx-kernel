# P1 真实宿主 spike：结果

> 历史记录：结论已并入 ACCEPTANCE.md；本文保留当次原始数值与限制。

- 日期：2026-12-08
- 环境：隔离 profile `ctxk-spike`（headless 模板），provider `xiaomi/mimo-v2.6-flash`
- 方式：`--patch` 挂载 `examples/dsh-spike/plugin-live.mjs`（file:///，不装 npm 包）
- 结论：**四项全部验证通过**；数值见下，限制见文末。

## 1. pre-step 顺序（已验证）

同一事件的两个处理器，日志顺序稳定为 `order-a` → `order-b`，与注册顺序一致：

```json
{"kind":"order-a","payloadKeys":["messages","turn","step","signal","modelSelection","agent"]}
{"kind":"order-b"}
```

→ 同一插件的处理器按注册顺序执行；插件在 patch 层注册，晚于 bundle 层的 weave。
**仍然限制**：本 profile 未装 weave，跨插件（我们 vs weave）的先后没有直接观测；
但 `payload` 已确认包含 `agent`（可拿 session）与 `signal`。

## 2. replace 语义（已验证，端到端）

- 目标：surface 上的 `tool/result` seq 18（原记录 `surfaceOp:"append"`，`sourceEventSeqs:[17]`）。
- 调用：`session.append("tool/result", nextData, { surfaceOp: { op:"replace", startSeq:18, endSeq:18 }, sourceEventSeqs:[18] })`
- 结果（会话日志 seq 20）：

```json
{"seq":20,"type":"tool/result","surfaceOp":{"op":"replace","startSeq":18,"endSeq":18},
 "sourceEventSeqs":[18],"callId":"call_d2de4a53337e480ea20b8b86",
 "text":"[ctx-kernel spike] replaced by evidence run"}
```

- 回读：`eventAt(20)` 文本正确、`toolCallId` 保持不变；
- surface 节点：`[7,8,9,10,16,20]` —— 18 被遮蔽，20 出现在尾部；
- 模型下一轮看到的工具输出就是回执文本（终端输出可见）。

→ `defaultReplaceOp` 的形状与官方类型一致，运行时接受，且回执对模型可见。

## 3. 缓存代价（已测量，样本很小）

同任务的两次运行（observe vs apply）在第 2 步的 usage：

| 运行 | inputTokens | cacheReadTokens | totalTokens |
|---|---|---|---|
| observe（不替换） | 166 | 6528 | 6706 |
| apply（替换 seq18） | **87** | **6528** | **6635** |

→ 替换点之前的缓存**完全命中**（6528 不变）；总量反而少 71（回执比原文短）。
→ 与 dsh-session 文档一致：replace 只让**被遮蔽节点之后**的后缀失效。
样本只有一条小工具结果，**不能外推**到长会话；但机制与方向已确认。

## 4. usage 来源（已验证）

pre-step 的 payload 不含 usage；从最近一条 `assistant/message` 的 `data.usage` 取，
真实值形如：

```json
{"inputTokens":6559,"outputTokens":39,"totalTokens":6598}
{"inputTokens":87,"outputTokens":20,"totalTokens":6635,"cacheReadTokens":6528}
```

→ 适配器的 `usageOf` 用这个来源即可；`cacheReadTokens` 存在，可用于未来缓存归因。

## 复现命令（隔离 profile）

1. `dsh --profile ctxk-spike --from-default-profile headless --patch <patch> --dump-config`（首次创建）
2. 同一 shell 内从 `~/.dsh/.credentials.yaml` 读取 `XIAOMI_API_KEY` 到环境变量（**不打印**）
3. `dsh --profile ctxk-spike --patch <patch> "Read README.md and reply with its first line only."`
4. 证据：`examples/dsh-spike/evidence-*.jsonl`；会话日志用 `extract-shapes.mjs` 只读结构。

## 限制（如实记录）

- 该 profile 未安装 weave，因此"我们的处理器 vs weave 处理器"的跨插件顺序未直接观测；
  如需，可把 weave 装进 ctxk-spike 再跑一次（会引入 pnpm 安装与双写风险）。
- 缓存测量是单条小工具结果，不是长会话；长会话的代价值需按"首个被替换 seq 之后的后缀 token 数"估算。
- xiaomi 路由不支持 `reasoningEffort`，patch 里必须省略该键（否则 `UNSUPPORTED_REASONING_EFFORT`）。
- 凭据必须来自 credentials 文件或环境变量；headless CLI 不会自动注入（`MISSING_CREDENTIAL`）。
