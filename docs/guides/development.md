# 本地开发与验证

## 开发

在仓库根目录执行 `make setup`。需要 Node.js 22.12 以上的 22 系列或 24 系列、npm、Python 3.12、[uv](https://docs.astral.sh/uv/) 和 GNU Make。

```sh
make check
make web
```

另开终端启动 API。已有本机部署时可只读复用模型。

```sh
export AGARISNAP_MODEL="$HOME/agarisnap-prod/current/models/mahjong.onnx"
export AGARISNAP_REVIEW="$HOME/agarisnap-prod/current/models/review.onnx"
make api
```

访问 [开发页](http://127.0.0.1:5173/)，请求由 Vite 转到回环 8000。未设置模型路径时健康检查仍可用，识别返回 503。单手、手动牌桌与账本恢复均不依赖 API。开发时不注册 Service Worker。

## 手动验证

1. 进入「单手算分」，依次点二三四万、四五六八八筒、三四五六七八索。点第一张二万设为和牌张，选东为表指示牌，南家荣和西家。应为 2 番 30 符 2,000 点。改和第二张三万，变为 1 番 40 符 1,300 点。
2. 从相册导入实图，拖出单排矩形，点「上传裁图识别」。点问号查看局部，选候选或手动替换。吃碰杠在单独弹层录入，按鸣牌顺序输入，首张为他家打出的牌。和牌张只指定一次，副露不要重复放在手牌中。
3. 开四人半庄，确认一笔立直、一次流局或和牌，刷新恢复。导出，撤销后再导入，核对四家和供托。试导入损坏文件，当前账本应不变。
4. `make preview` 仅在回环 4173 提供生产前端，验证缓存请使用该地址或实际部署地址。每个源的账本和缓存独立。页面显示离线就绪后关页断网重开。

## 自动化

| 命令 | 内容 |
| --- | --- |
| `make check` | Markdown 链接、Ruff、API 测试、Vitest、类型检查和生产构建 |
| `make smoke` | 临时回环端口，320、390、1200 像素，断网冷启动、完整模拟半庄、导入和支付、模拟相机、F001 分歧与错误恢复 |
| `make deploy` | 构建校验并部署到当前用户目录，首次部署先按[部署说明](access.md)指定模型 |
| `make verify` | 对本机 8225 重跑浏览器测试，并用另一个回环端口临时启用 Caddy 登录挑战。使用独立测试浏览器和临时身份 |
| `make gitflow` | 新克隆后设置项目分支配置，见[贡献指南](../../CONTRIBUTING.md) |

浏览器测试使用 Playwright 1.58.0，缺 Chromium 时运行 `uvx --from playwright==1.58.0 playwright install chromium`。测试中的模拟视频源只验证交互与释放摄像头，实拍图像通过真实识别接口验证，见[测量方法](../experiments/2026-12-25-recognition.md)。

前端和 API 各有锁文件。更改依赖后分别运行 `npm --prefix web install` 和 `uv lock --directory api`。新增规则时同步[算分回归](../../web/src/scoring.test.ts)与[账本回归](../../web/src/match.test.ts)。
