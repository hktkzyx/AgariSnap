# 一拍即和 · AgariSnap

给四人日麻牌桌上的记分人用。目标是拿一台安卓手机拍下和牌，快速核对几张可疑的牌，算清每家收付，最后结算整场 PT。

“一拍即和”借用“一拍即合”的读音。Agari 指和牌，Snap 指随手拍下的照片。工程名用 `agarisnap`，保留现有工作目录 `mahjong-tool`。

## 现在能用什么

当前为 **M0 开发基线**。网页内置一手门清牌，选择荣和二万或三万，日麻引擎会重新计算役种、番符和点数。生产构建首次缓存完成后，可以断网重开这个示例。后端只有健康检查。

| 进度 | 能力 |
| --- | --- |
| 已验证 | 两种和牌张的真实算分、PWA 离线重载、API 健康检查 |
| 下一步 | 完整手牌编辑器、拍照识别、逐张纠错及支付预览 |
| 后续 | 四家账本、流局、终局 PT、导出恢复与真机验收 |

## 本地启动

需要 Node.js 22.12+（22 或 24 系列）、npm、Python 3.12、uv 和 Make。在仓库根目录运行以下命令。

```sh
make setup
make check
make web
```

访问 [本机开发页](http://127.0.0.1:5173)。算分演示在浏览器里执行。需要调试后端时，在另一个终端运行 `make api`，通过开发页同源的 `/api/health` 查看服务状态。请用 `make preview` 验证离线缓存，开发模式不注册 Service Worker。

## 在哪里继续

- [文档导航与模板](docs/README.md) · [开发计划与任务编号](docs/plan.md)
- [产品需求](docs/product.md) · [首个功能规格](docs/features/001-review.md) · [验收用例](docs/quality.md)
- [技术架构和实测](ARCHITECTURE.md) · [识别接口](docs/api.md) · [本机安全接入](docs/guides/access.md)
- [本地验证](docs/guides/development.md) · [Gitflow 贡献指南](CONTRIBUTING.md) · [变更记录](CHANGELOG.md)

日常开发从 `develop` 拉出 `feature/*`。`main` 保留初始化基线及后续发布记录。原始牌照、私有牌谱、模型权重和凭据放在仓库之外。
