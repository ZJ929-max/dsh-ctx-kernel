# P3：确定性检查点锚点

- 日期：2026-12-08
- 状态：机制已实现（`src/checkpoint/`），尚未接进 weave 的检查点渲染。

## 为什么

压缩后的检查点是模型唯一还能"看见"的历史。lcm 的取证结论是：
让模型逐条枚举锚点（路径、ID、标志、常量）比让它写散文更能保住可引述细节。
本项目不复刻 LLM 枚举，而是**确定性提取**：同样的输入永远得到同样的锚点。

## 机制

`extractAnchors(events, options)`：

- 输入：surface 事件（只用 `content.text`）；
- 五类模式（数据在 `src/checkpoint/policy.mjs`，可整体覆盖）：
  URL / path / --flag / CONSTANT / snake_identifier；
- 每个锚点记录**首次出现的 seq**，按 seq 排序；
- 去重后按 `maxAnchors` 截断；
- `renderAnchors` 输出 `- (seq N) text` 行。

## 接进 weave 的形状（未实施）

weave 的 v2 检查点是四节；加第五节：

```
## 5. 可召回锚点
- (seq 18) src/adapter/host/dsh.mjs
- (seq 21) UNSUPPORTED_REASONING_EFFORT
- (seq 24) --check
```

模型看到 seq 就能用既有归档回查（weave 的 history_read / 未来我们的 recall）取回原文。
这比让模型自己"记得"更可靠，也不增加一次模型调用。

## 已知限制

- 正则会抓到噪音（例如普通单词里的下划线组合），需要真实语料校准；
- 跨语言（中文路径/变量）覆盖不足，需要补模式；
- 锚点只是"指针"，不解决"模型想不到去查"的问题——渲染文案要明确告诉模型可按 seq 回查。

## 下一步

1. 用真实会话跑一次提取，人工看噪音率（只统计，不打印正文）；
2. 决定是否把第五节接进 weave 的检查点（需要动上游或 patch 渲染层）；
3. 若接入，用回放工具对比"有/无锚点"的召回命中。
## 初步校准（2026-12-08）

- 在自建 fixture 会话上（纯散文行 + 一个路径）：4 个工具结果只产出 1 个锚点（path），
  说明散文类文本几乎不产生锚点；这不是缺陷，是预期（没有可引述标识符）。
- 用一段类真实的混合文本（Windows 路径、--flag、CONST、URL、snake_id）测试：
  6 类目标全部命中，普通英文散文 0 锚点。
- 结论：正则没有明显误报；真实代码型会话的噪音率仍待测（需要用户授权读正文，
  或由用户自己跑 examples/dsh-spike/anchor-stats.mjs）。
## 注入器（0.1.12 已实现）

- 文件：src/checkpoint/inject.mjs，函数 injectAnchors。
- 行为：在检查点末尾追加第五节；跳过检查点里已出现的锚点；按 maxAnchorChars（默认 1200）截断。
- 尚未接到 weave 的检查点生成路径，需要渲染层 patch 或上游改动。
