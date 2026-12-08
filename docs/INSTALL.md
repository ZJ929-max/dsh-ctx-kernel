# 安装

## 从本地目录装进某个 profile

```bash
dsh plugin --profile <profile> add <本项目绝对路径>
```

装完后该 profile 的 `dsh.profile.bundles` 会包含 `dsh-ctx-kernel`。
默认配置是 **observe + 空工具表**：插件会打一条 warning 然后什么都不做。

## 配置（profile 的 cordis.patch.yml）

按宿主真实工具名声明语义。工具名与参数键都在配置里，代码不含特例：

```yaml
- id: ctx-kernel
  config:
    mode: observe          # 先 observe，确认日志后再改 apply
    windowTokens: 200000
    storagePath: 'C:/Users/me/.dsh/storages/ctx-kernel/ledger.sqlite'
    evidencePath: 'C:/Users/me/.dsh/storages/ctx-kernel/evidence.jsonl'
    caseSensitivePaths: true
    recallTool: true        # 模型侧召回工具；false 关闭
    tools:
      - { name: read,  kind: read,  pathFrom: file_path }
      - { name: write, kind: write, pathFrom: file_path }
      # search 工具：kind: search，pathFrom 指向目录参数（可选）
    policy:
      barBytes: 512
      recallMaxEntries: 5000   # 0 = 不限；超出时删最旧
```

## 配置面

插件只读下面这些 key；出现未知 key 会打一条 warning（不会阻断挂载）：

`mode` / `windowTokens` / `storagePath` / `evidencePath` / `caseSensitivePaths` / `tools` / `policy` / `annotateRecall` / `recallTool`

## 切到 apply 之前

1. 先在 observe 模式跑几个真实任务，看 `evidence.jsonl` 里的 `decisions/freedBytes`；
2. 确认 `tools` 表覆盖了你实际用的读/写工具（未覆盖的工具一律不参与，不会误删）；
3. 再改 `mode: apply` 并重启 profile。

## 只会删什么

只有 `tool/result`，且必须能被规则证明（读取过期 / 重复读取 / 字节重复 / 空搜索）。
用户消息、assistant 输出、checkpoint 永远不会成为候选；失败的 tool result 也不会。

## 回滚

把 `mode` 改回 `observe`，或从 profile 的 bundles 里移除 `dsh-ctx-kernel` 并重启。
账本与证据文件都在 `storagePath`/`evidencePath`，删除即清除。
## 安装路径实测（2026-12-08）

在一个隔离的临时 DSH_HOME 里从零验证：

1. 从 headless 模板创建 profile；
2. `dsh plugin --profile inst add <本项目路径>` → 依赖写入
   `dsh-ctx-kernel: link:...`，`dsh.profile.bundles` 自动追加 `dsh-ctx-kernel`；
3. `--dump-config` exit 0，输出包含 `id: ctx-kernel`，无 stderr。

说明：`dsh plugin add` 会同时完成依赖链接与 bundle 注册，不需要手改 profile 文件。
## tarball 安装实测（0.1.2，2026-12-08）

在隔离临时 DSH_HOME 中从 tgz 安装：

1. `dsh plugin --profile inst add <...>/dsh-ctx-kernel-0.1.2.tgz`；
2. package.json 依赖写成 `file:.../dsh-ctx-kernel-0.1.2.tgz`；
3. `dsh.profile.bundles` 追加 `dsh-ctx-kernel`；
4. `--dump-config` exit 0，输出含 `id: ctx-kernel`。

结论：tarball 与本地目录两种安装形态都可用。
## 0.1.3 打包冒烟（2026-12-08）

- `pnpm pack` → dsh-ctx-kernel-0.1.3.tgz（65,395 bytes）；
- 解包后 package.json version = 0.1.3；
- 直接 import 包内 src/plugin.mjs，空配置调用返回 {mode:disabled}（失败关闭，不抛错）。
## 卸载演练（2026-12-08，临时 DSH_HOME）

1. 从 headless 模板建 profile；
2. `dsh plugin --profile inst add <本项目>` → 依赖 + bundles 均出现；
3. `dsh plugin --profile inst remove dsh-ctx-kernel` → 依赖与 bundles 条目都被清除，
   剩下的 bundles 回到 `dsh-base + dsh-headless`，无残留；
4. 临时 home 已删除。

结论：卸载走同一条通道，不需要手改 profile 文件。
