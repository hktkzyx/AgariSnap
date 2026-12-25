# 一拍即和 · AgariSnap

一台手机就能记录一桌四人日麻。点牌或拍照录入手牌，核对役种、番符和四家收付，打完一场再看顺位和累计 PT。手动算分、记账和战绩查询可以离线使用。

[快速上手](#快速上手) · [牌桌操作](docs/guides/playing.md) · [拍照与部署](docs/guides/access.md) · [开发文档](docs/README.md) · [MIT 许可](LICENSE)

| 单手算分 | 四人牌桌 | 战绩排行 |
| :---: | :---: | :---: |
| ![示例手牌以二万荣和，预览 2000 点](docs/images/score.png) | ![东二局的四家点数和立直供托](docs/images/table.png) | ![按合计 PT 排列的东风战成绩](docs/images/standings.png) |

## 快速上手

直接打开 [GitHub Pages 公开版](https://hktkzyx.github.io/AgariSnap/)，无需账号即可点牌和记账。等页脚显示「离线已就绪」再断网。公开版和自建站的本地记录各自独立，换站前请先做全库备份。

只试算分和记账，安装 Node.js 22.12+（22 系列）或 24 系列以及 npm 即可。以下命令会启动本机开发服务器。

```sh
git clone https://github.com/hktkzyx/AgariSnap.git
cd AgariSnap
npm --prefix web ci --ignore-scripts
npm --prefix web run dev
```

打开 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)，点右上角「单手算分」→「试用示例」。二万荣和时是 **2 番 30 符，2,000 点**。点第 2 张牌（三万）→「设为和牌张」，同一手牌变成 **1 番 40 符，1,300 点**。返回后试算清空，牌桌和个人战绩保持原样。

| 想做什么 | 如何启动 | 打开地址 |
| --- | --- | --- |
| 手动算分、记录牌局 | 执行上面的命令 | [开发页 5173](http://127.0.0.1:5173/) |
| 体验断网重开 | 安装前端依赖后在根目录运行 `make preview`，等页面显示「离线已就绪」 | [生产预览 4173](http://127.0.0.1:4173/) |
| 联调拍照识别 | 按[开发指南](docs/guides/development.md)配置模型，保持开发服务器运行，另开终端执行 `make api` | [开发页 5173](http://127.0.0.1:5173/) |
| 部署带识别的完整应用 | 准备两份 ONNX 权重和 Docker Compose，按[部署指南](docs/guides/access.md#构建与升级)运行 `make deploy` | [本机服务 8225](http://127.0.0.1:8225/) |

开发页不注册离线缓存。各端口的浏览器存储相互独立。以上地址只指向运行服务的设备，手机访问另一台机器时请先配置[受保护的 HTTPS 入口](docs/guides/access.md)。

## 记一场牌

1. **开桌。** 按行牌顺序填四人，选择起庄者、局制和[计分预设](docs/product.md#四人计分预设)。常来的玩家可以存为牌友，临时玩家也能直接上桌。
2. **记分。** 立直成立时记一次。和牌时点赢家，手输或核对识别结果，再确认入账。支持副露、复数荣和、流局和撤销。右上角书本可查役种、符数和支付表。
3. **复盘。** 从「历史」继续暂停的牌局或查看每笔收付。「战绩」按桌规分组，点牌友可查看和牌率、放铳率及对应牌局。
4. **换设备。** 在原浏览器点「历史 → 全库备份」，到新设备导入并核对冲突。牌局和牌友保存在当前站点的浏览器中，无法通过登录同步。[查看备份与恢复](docs/guides/playing.md#备份与恢复)

## 拍照识别和隐私

公开版默认没有识别服务器。进入「单手算分」或牌局和牌页，点「设置拍照识别」填写可信的 HTTPS 服务地址，测试连接后保存。服务需要登录时勾选「使用该服务的登录状态」，前往服务登录后返回。自建版默认连接本站的 `/api`，沿用整站登录。[设置识别服务与跨域访问](docs/guides/access.md#github-pages-公开版)

识别时只上传重新编码的裁图和请求编号。内置识别服务在内存中处理图片，外部服务的留存方式请与提供者确认。**纠错收集默认关闭**，两个版本均可主动开启，离线时暂存、联网后补传。请避开人脸与私人信息，详见[样本管理](docs/guides/access.md#纠错样本管理)。

[公开照片回归](docs/experiments/2026-12-25-recognition.md)中，普通单排组 100 手有 90 手首选全部正确。另 25 手困难样本中有 7 手张数异常。请对照原图，尤其注意和牌张、赤五和漏牌。安卓真机速度和公网登录仍需现场验证。

## 参与开发

前端使用 Vue、TypeScript 和 Vite，后端使用 FastAPI 与 ONNX Runtime。完整检查还需要 Python 3.12、[uv](https://docs.astral.sh/uv/) 和 GNU Make。在仓库根目录运行以下命令。

```sh
make setup
make check
uvx --from playwright==1.58.0 playwright install chromium
make smoke
```

- [开发与故障排查](docs/guides/development.md) · [技术架构](ARCHITECTURE.md) · [API 参考](docs/api.md) · [验收用例](docs/quality.md)
- [贡献指南](CONTRIBUTING.md) · [提交问题](https://github.com/hktkzyx/AgariSnap/issues) · [隐私和安全](SECURITY.md) · [变更记录](CHANGELOG.md)

## 许可证与致谢

AgariSnap 的原创代码和文档采用 [MIT 许可证](LICENSE)。日麻算分使用 [@kobalab/majiang-core](https://github.com/kobalab/majiang-core)。公开牌例含根据 Jon Chan 的 Mahjong 数据集筛选和转换的标注，沿用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。

仓库不含原始照片或模型权重。第三方依赖、数据与模型各自适用上游许可。复现识别实验、分发模型或对外提供识别服务前，请阅读[数据来源、修改记录和模型许可说明](docs/experiments/2026-12-25-recognition.md#版本隔离与许可)。
