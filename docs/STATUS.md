# 项目现状（2026-12-08）

仓库：https://github.com/ZJ929-max/dsh-ctx-kernel

一句话：**压缩之前的一道减法**——只删能被确定性证明没用的工具输出，删除可逐字节召回。

## 能力面

| 面 | 内容 | 证据 |
|---|---|---|
| 内核 | 4 条确定性规则 + 全有或全无守卫 + 跨规则存活守卫 | 规则/属性/边界测试 |
| 适配 | DSH pre-step（prepend）+ replace 提交 + tool/call 配对 + SQLite 账本 | 真实宿主一次删除（2835 bytes） |
| 观测 | report / audit-trail / audit-report / verify-recall | self-test + Markdown 样例 |
| 安全 | 无网络/无进程、只写 journal、最小配置面 | 六步 gate |
| 安装 | 目录与 tarball 两种形态；卸载无残留 | 临时 DSH_HOME 实测 |

## 数字

- 测试：**119**；gate：**6 步**（tests / hardcode / layering / self-test / network / fs）；
- 包版本：0.1.15；tarball 约 65 KB；
- 真实宿主证据：pre-step 顺序、replace 回读、缓存命中 6528 unchanged；
- 离线回放：同输入复现同一决策（superseded-reread, 2835 bytes）。

## 未验证 / 未做

| 项 | 为什么没做 |
|---|---|
| 受控 A/B 净收益 | 需要连续多次付费请求授权 |
| P3 锚点接进 weave 检查点 | 需要渲染层 patch 或上游改动 |
| 模型侧 ctx_recall 工具 | 已写 RFC，需一次在线测试授权 |
| 跨平台 gate | 当前只有 PowerShell 版（Electron 退出码不可靠） |

## 怎么继续

- 想验证收益：授权 A/B（2 组 × 6–8 次请求）；
- 想接 weave：看 SCHEMA-EVIDENCE + UPSTREAM-PR；
- 想加规则：看 CONTRIBUTING-RULES；
- 想评审：看 GUARANTEES + ADR + ACCEPTANCE。
