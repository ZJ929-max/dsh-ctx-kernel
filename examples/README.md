# examples（历史与工具）

这里的代码**不在发布包内**（`files` 白名单只含 `src`、`docs` 等），是 spike 与取证工具。

## dsh-spike/

| 文件 | 用途 | 状态 |
|---|---|---|
| plugin-live.mjs | 首轮 spike 插件（顺序/替换探针） | 历史 |
| patch.yml / patch-a.yml / patch-b.yml | 当时的 profile 覆盖层（含绝对路径） | 历史，路径需自行改 |
| evidence-*.jsonl | 当次证据（结构记录） | 历史 |
| ctxk-ledger.sqlite | 当次账本（可被 scripts/recall.mjs 读取） | 历史 |
| work/ | 夹具文件（big*.txt） | 可复用 |
| replay.mjs | 离线回放 + 上界估算 | 工具 |
| session-log.mjs | 多帧 zstd 会话日志读取 | 工具 |
| extract-shapes.mjs | 只输出事件结构（不打印正文） | 工具 |
| anchor-stats.mjs | 锚点噪音统计（聚合数字） | 工具 |

## tools/

| 文件 | 用途 |
|---|---|
| asar-read.mjs | 列出/抽取 app.asar 内文件（只读，用于核对宿主 API） |

## 注意

- patch 文件里的路径与 provider 配置是当时的值，复跑前要更新；
- evidence/ledger 只用于回放与报告，不要提交到发布物；
- 任何会打印删除正文的操作只有 `scripts/recall.mjs`。
