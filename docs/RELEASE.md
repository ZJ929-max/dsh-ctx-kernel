# dsh-ctx-kernel 0.1.3

压缩之前的一道减法：只删能被确定性证明没用的工具输出，删除可逐字节召回。

## 它解决什么

长会话里真正占地方的是工具输出，而其中很多只读一次就再也不用了。
压缩引擎只在窗口快满时动手；本插件在那之前先清掉可证明的死内容，
让压缩更晚触发、触发时上下文更干净。

## 能力边界（重要）

- 只处理 tool/result；用户消息、assistant 输出、checkpoint 永不为候选；
- 失败的工具结果（isError）不参与；
- 只做四条确定性判定：读取过期 / 重复读取 / 字节重复 / 空搜索；
- 不做模型裁决、不做摘要、不碰压缩引擎的职责。

## 安装

```bash
dsh plugin --profile <profile> add <本项目路径 或 dsh-ctx-kernel-0.1.0.tgz>
```

默认 observe + 空工具表：插件安全空转。
在 profile 的 cordis.patch.yml 配好 tools 表后再切 mode: apply，详见 docs/INSTALL.md。

## 验证（本机实测）

- 95 项测试 + 硬编码/分层双审计；
- weave 0.8.1 并存：prepend 保证 Cleanup 先于压缩引擎执行；
- 真实宿主完成一次 2835 bytes 删除：会话日志出现 surfaceOp replace，账本可召回；
- 离线回放同一会话能复现完全相同的决策。

## 已知限制

- 单次删除的“省字节”与“缓存失效”同量级，净收益取决于后续重读次数；
- 净收益与缓存归因尚未做受控 A/B；
- 锚点（P3）只是机制，未接进 weave 检查点。

## 回滚

mode 改回 observe，或从 profile 的 bundles 移除 dsh-ctx-kernel 并重启；
删除 storagePath/evidencePath 即清除账本与证据。

## 打包

pnpm pack 产物 dsh-ctx-kernel-0.1.3.tgz（约 65 KB），包含 src、cordis.patch.yml、docs、NOTICE、LICENSE。
tarball 安装已在隔离 DSH_HOME 实测通过。
