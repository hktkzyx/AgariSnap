# 一拍即和 · AgariSnap

一台手机记录四人日麻。可以拍一排手牌、核对错牌和查看支付，也可以直接点牌。四人牌桌会记录立直、和牌、流局和终局 PT。

## 开始使用

本机部署入口为 [http://127.0.0.1:8080/](http://127.0.0.1:8080/)。相机需要浏览器授权，首次联网加载到「离线已就绪」后可以断网重开、手输和记账。

- **单手算分**　点「试用示例」查看 2,000 点的手牌。点第二张三万，再点「设为和牌张」，预览会变为 1,300 点。
- **拍照核对**　只框选一排手牌。点有问号的牌看局部和候选，点候选确认，或从牌库替换。13 张可用「补和牌张」单独补入。表指示牌选翻开的那张，箭头后才是实际宝牌。
- **四人牌局**　按行牌顺序开桌。立直成立时记一次，和牌时选赢家。复数荣和用「另一家荣和」。核对四家净收付后确认入账。账本只在当前浏览器保存，换设备、换域名或清理数据前请导出。

最新[公开实图报告](docs/experiments/2026-12-25-recognition.md)中主组 100 手首选全对 90 手，另有 25 手困难样本。识别结果须对照原图。真实安卓机的拍照速度、相机权限与公网登录仍待现场验证。

## 开发和部署

需要 Node.js 22.12+（22 或 24 系列）、npm、Python 3.12、uv 和 Make。

```sh
make setup
make check
make web
```

开发页使用 [5173 端口](http://127.0.0.1:5173)。另开终端运行 `make api` 联调，模型环境变量、浏览器自动化与复测步骤见[开发指南](docs/guides/development.md)。

生产版由 Docker Compose 运行，位于 `~/agarisnap-prod`。用 `~/agarisnap-prod/manage status` 查看状态，`make verify` 执行本机验收。网关仅在宿主机回环发布端口。公网设置和回退命令见[接入与运维](docs/guides/access.md)。

## 项目资料

- [文档导航](docs/README.md) · [开发计划](docs/plan.md) · [产品需求](docs/product.md) · [单手核对](docs/features/001-review.md)
- [技术架构](ARCHITECTURE.md) · [识别接口](docs/api.md) · [验收用例](docs/quality.md) · [本机检查单](docs/releases/local.md)
- [Gitflow 贡献指南](CONTRIBUTING.md) · [变更记录](CHANGELOG.md)

原始牌照、私有牌谱、模型权重和凭据均留在仓库外。工程名保留 `agarisnap`，工作目录保留 `mahjong-tool`。
