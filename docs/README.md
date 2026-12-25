# 一拍即和文档导航

第一次试用，从[快速上手](../README.md#快速上手)开始。想参与开发，先看[本地开发与验证](guides/development.md)与[开发计划](plan.md)。

## 按任务查阅

| 我要做什么 | 从哪里开始 |
| --- | --- |
| 试算示例、开桌或换设备 | [牌桌操作](guides/playing.md) → [备份与恢复](guides/playing.md#备份与恢复) |
| 判断是否需要上传照片 | [隐私与安全](../SECURITY.md) → [纠错样本管理](guides/access.md#纠错样本管理) |
| 理解记分人的操作路径 | [产品需求与范围](product.md) → [拍照核对规格](features/001-review.md) → [多场记录、牌友和战绩](features/002-records.md) |
| 理解选型和已知误差 | [架构与试验](../ARCHITECTURE.md) → [决策 0001](decisions/0001-scoring-boundary.md) |
| 开发、联调和提交 | [贡献指南](../CONTRIBUTING.md) → [接口参考](api.md) → [本地验证](guides/development.md) |
| 查看本机实测 | [照片与支付回归](experiments/2026-12-25-recognition.md) → [部署检查](releases/local.md) |
| 到牌桌上验收 | [计分与识别验收](quality.md) → [试验记录模板](templates/experiment.md) |
| 准备试用或回退版本 | [安全接入](guides/access.md) → [发布检查单](templates/release.md) → [变更记录](../CHANGELOG.md) |

## 选用模板

复制需要的模板，替换方括号内容，删除无关小节。用同一个任务编号串联需求、分支、测试和变更记录。小修可以直接在 PR 中写清复现与验证。

| 场景 | 模板 | 保存位置 |
| --- | --- | --- |
| 改变桌上操作 | [功能规格](templates/feature.md) | `docs/features/编号-主题.md` |
| 在多个方案中取舍 | [决策记录 ADR](templates/decision.md) | `docs/decisions/四位编号-主题.md` |
| 变更请求或响应 | [接口约定](templates/api.md) | 更新 [API 参考](api.md) |
| 换模型、改阈值或真机试用 | [试验报告](templates/experiment.md) | `docs/experiments/日期-主题.md` |
| 准备上线、回滚与复盘 | [发布检查单](templates/release.md) | `docs/releases/版本.md` |
| 反馈、提议、提交 | [缺陷](../.github/ISSUE_TEMPLATE/bug.md)、[需求](../.github/ISSUE_TEMPLATE/feature.md)、[PR](../.github/pull_request_template.md) | 可用于 GitHub，也可复制到其他协作工具 |

文档与实现一同评审。实际行为写入开发指南和接口现状，规划保留在路线图及标有“草案”的章节。已接受的 ADR 若被取代，保留原文并链接后继决策。实拍报告仅放去标识化统计和样本编号。

## 编写依据

- 参考 [Django 文档](https://docs.djangoproject.com/en/stable/) 和 [Diátaxis](https://diataxis.fr/)，把初次运行、具体操作、接口查询、设计原因分开。
- 从 [Kubernetes KEP](https://github.com/kubernetes/enhancements/blob/master/keps/NNNN-kep-template/README.md) 选取范围、失败处理、验收与回退四部分，补充手牌样例。
- 按 [MADR](https://adr.github.io/madr/) 记录选择及代价，用 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的未发布区记录用户可见的变化。
