# 文档索引

| 文档 | 用途 | 状态 |
|---|---|---|
| README.md | 项目总览与快速开始 | current |
| STATUS.md | 四能力面现状与未做项（一页） | current |
| INSTALL.md | 安装、配置、回滚 | current |
| RELEASE.md | 一页纸交付说明 | current |
| OBSERVABILITY.md | 汇总报告与召回 | current |
| MAINTENANCE.md | 三道检查与维护约定 | current |
| GUARANTEES.md | 三条工程约束的落地与验证 | current |
| ROADMAP.md | P0–P3 进度 | current |
| ACCEPTANCE.md | 测试/审计/回放验收记录 | current |
| DEMO.md | 5 分钟离线 demo 的预期输出 | current |
| SCHEMA-EVIDENCE.md | 宿主事件与 SurfaceOp 源码取证 | current |
| UPSTREAM.md | 上游复用与许可证核对 | current |
| UPSTREAM-PR.md | 为什么现在不需要改 weave | current |
| P3-ANCHORS.md | 确定性锚点机制 | current |
| RFC-RECALL-TOOL.md | 给模型加召回工具的提案（未实现） | proposal |
| CONTRIBUTING-RULES.md | 加规则的检查清单 | current |
| adr/ | 7 份架构决策记录 | current |
| SPIKE-P1.md | pre-step/replace/缓存的首轮真机证据 | historical |
| SPIKE-P2.md | 真实管线完成一次删除的里程碑 | historical |
| INTEGRATION-WEAVE.md | weave 0.8.1 接线点取证（含行号） | historical（结论已并入 SCHEMA-EVIDENCE / UPSTREAM-PR） |
| REVIEW.md | 对抗验证报告（3 个缺陷已修） | historical |

## 阅读顺序建议

1. 想装：INSTALL → RELEASE；
2. 想评审：README → GUARANTEES → ADR → ACCEPTANCE；
3. 想接 weave：SCHEMA-EVIDENCE → UPSTREAM-PR → SPIKE-P2；
4. 想改规则：CONTRIBUTING-RULES → ROADMAP。
