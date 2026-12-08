# RFC：给模型一个召回工具（ctx_recall）

- 状态：**已实现（0.1.19），首次在线测试暴露注册问题并已修复，待复测**
- 日期：2026-12-08
- 背景：回执里带 recall id，但模型没有对应工具，只有人类能用 scripts/recall.mjs 取回。
  这让回执对模型是"死指针"，也容易误解自己有工具。

## 宿主 API 证据（来自本机 app.asar）

注册工具的形状（取自 `@deepseek-ai/dsh-tools` 的 schema.ts 与 dsh-environment README）：

```js
ctx.effect(() => ctx.tools.register(defineTool({
  name: 'ctx_recall',
  description: '...',
  parameters: { recall_id: { type: 'string', required: true } },
  output: { schema: { type: 'string' }, render: (args, value) => [{ type: 'text', text: value }] },
  async execute(args, exec) { ... },
})))
```

`defineTool` 来自 `@deepseek-ai/dsh-tools`（宿主 peer，插件不应自带副本）。

## 提案

- 工具名：`ctx_recall`
- 参数：`recall_id`（string，必填）
- 行为：在**当前会话**的账本里按 id 查条目，返回被删原文；
  不存在（被保留策略裁掉 / 不是本会话）时返回明确错误，不猜。
- 输出：文本块（原文），单条上限由 policy `recallMaxBytes` 控制；
  超限返回截断提示而不是静默截断。
- 描述里必须写明：这是**之前从上下文中移除**的内容，可能已过时，不要当作最新事实。

## 实现备注（0.1.17）

- 参数 schema 只保留 defineTool 编译后的 `type/properties/required`，不携带额外关键字；
- 不 import `@deepseek-ai/dsh-tools`，按 ToolDefinition 形状直接构造；
- 注册失败（宿主无 registry 或拒绝定义）只告警，不影响清理主路径。

## 安全边界

1. 只允许本会话 scope 的 id（账本 put 时已写入 scope）；
2. 不返回其他会话内容；
3. 不改变账本；只读；
4. 原文曾经在上下文里出现过，召回不引入新的信息暴露。

## 集成代价

- 需要新增一个 host 边界模块 import `defineTool`（当前审计禁止 src 里的外部 import，需要 ADR 例外）；
- package.json 增加 `peerDependencies: @deepseek-ai/dsh-tools`；
- 需要一次真实宿主测试：验证模型能调用、参数校验、返回渲染。

## 测试计划

1. 单测：fake `ctx.tools.register`，断言注册名/参数 schema、execute 命中/未命中；
2. 宿主：headless profile 里提示模型"用 ctx_recall 取回 recall id X"，检查工具调用与返回；
3. 负向：跨会话 id、被裁剪 id、超长内容。

## 决定

实现需要一次在线测试授权；在那之前保持现状（回执措辞已明确是 operator 侧召回）。
## 首次在线测试记录（2026-12-08，1 次授权运行）

- 运行结果：模型**没有看到** ctx_recall；请求头工具列表里没有它。
- 模型改用 glob/read/grep/skill/pwsh 调查，最终说明工具不存在。
- 根因：Cordis 服务在未 inject 时 ctx.tools 不可见；应使用 ctx.get('tools')。
- 修复：0.1.19 改为 ctx.get('tools') 读取；0.1.20 进一步改为 ctx.inject(['tools'], …) 延迟注册，
  因为挂载时服务可能尚未提供（直接读仍可能拿不到）。
- 待办：修复后需要再跑一次在线验证（工具应出现在请求头里并被调用）。
- 0.1.21 起，evidence 的 mounted 行会直接写 recallTool=registered/failed/unavailable，复测时先看它。
## 复测前检查：headless 没有工具白名单

对 ctxk-spike 跑 `--dump-config` 检查：bundle 里只有各 `tool-*` 插件与 `tools` 服务，
**没有** preset 级工具 allowlist。因此只要 `tools.register` 成功，工具就会出现在请求头里。
证据：dump 输出中 `presets:` 段只含 sandbox/approval 预设，工具由各插件通过 inject(['tools']) 注册。
