# 本地开发与验证

## 开发

只跑前端可按[快速上手](../../README.md#快速上手)操作。完整开发环境需要 Node.js 22.12 以上的 22 系列或 24 系列、npm、Python 3.12、[uv](https://docs.astral.sh/uv/) 和 GNU Make。在仓库根目录执行以下命令。

```sh
make setup
make check
make web
```

另开终端，在同一仓库根目录运行 `make api` 即可联调健康检查。启用识别时请先准备[检测权重和复核模型](../experiments/2026-12-25-recognition.md#复测)。开发环境可只设置检测权重，完整部署需要两份文件。以下示例复用已有部署的模型，首次运行时请改成仓库外的实际绝对路径。

```sh
export AGARISNAP_MODEL="$HOME/agarisnap-prod/current/models/mahjong.onnx"
export AGARISNAP_REVIEW="$HOME/agarisnap-prod/current/models/review.onnx"
make api
```

访问 [开发页](http://127.0.0.1:5173/)，请求由 Vite 转到回环 8000。未设置模型路径时健康检查仍可用，识别返回 503。单手、手动牌桌与账本恢复均不依赖 API。开发时不注册 Service Worker。

开发环境的纠错接口默认禁用。需要联调时，在启动 API 前执行 `export AGARISNAP_FEEDBACK_DB="$(mktemp -d)/samples.sqlite3"`。在浏览器中开启收集后用测试图片操作，另在同一环境执行 `uv run --locked --directory api python feedback.py list` 核对结果。请勿把开发库指向生产数据卷。

## 故障排查

两个服务都启动后，可通过开发服务器验证代理链路。

```sh
curl -fsS http://127.0.0.1:5173/api/health
```

| 现象 | 检查步骤 |
| --- | --- |
| 开发页可用，健康检查失败 | 直接请求 `http://127.0.0.1:8000/api/health` 确认 API 已启动。只有前端时仍可手输和记账 |
| 返回 `recognition_ready: false` | 检查 API 进程可读的模型路径和文件校验值。配置变更后重启 `make api`，再查[健康接口](../api.md#get-apihealth) |
| 开发页一直没有「离线已就绪」 | 使用 `make preview` 打开 [4173 预览](http://127.0.0.1:4173/)。该命令只提供静态前端，拍照联调请使用 5173 和 API |
| 手机访问不到电脑上的页面 | 手机的回环地址指向手机本身。按[接入指南](access.md)配置有访问控制的 HTTPS 入口，允许浏览器使用摄像头 |
| 换端口后看不到牌局 | 回原浏览器和原地址[导出全库备份](playing.md#备份与恢复)，再到新地址导入。保留原数据直至核对结束 |
| 提示其他页面已更新 | 在写入的页面确认最后一笔已保存，再刷新旧页面查看最新牌局，避免重复入账 |

## 手动验证

1. 进入「单手算分」，依次点二三四万、四五六八八筒、三四五六七八索。点第一张二万设为和牌张，选东为表指示牌，南家荣和西家。应为 2 番 30 符 2,000 点。改和第二张三万，变为 1 番 40 符 1,300 点。
2. 从相册导入实图，拖出单排矩形，点「上传裁图识别」。点问号查看局部，选候选或手动替换。按鸣牌顺序点手牌「转为吃碰杠」，或从「添加吃碰杠」另录。吃固定上家，另录时先点吃进的牌。碰杠点一张即可，有赤五的碰点赤五。包牌开启时须指定碰、明杠、加杠的来源。暗杠无需来源。
3. 开四人半庄，确认一笔立直、一次流局或和牌，刷新恢复。导出，撤销后再导入，先确认默认保留本机版本，再用测试备份勾选覆盖冲突，核对四家和供托。试导入损坏文件，当前账本应不变。
4. 结算后原班再开，再暂停新桌。去历史逐个查看，从已暂停的场次继续。打开个人战绩试算单手，返回时核对筛选条件和滚动位置。按[多场验收](../features/002-records.md)测试全库备份与重复导入。
5. `make preview` 仅在回环 4173 提供生产前端，验证缓存请使用该地址或实际部署地址。每个源的账本和缓存独立。页面显示离线就绪后关页断网重开。

## 自动化

| 命令 | 内容 |
| --- | --- |
| `make check` | Markdown 链接、Ruff、API 测试、Vitest、类型检查和生产构建 |
| `make smoke` | 临时回环端口，320、390、1200 像素，断网冷启动、完整模拟半庄、导入和支付、模拟相机、F001 分歧与错误恢复 |
| `make smoke-pages` | 构建公开版，在 /AgariSnap/ 验证离线重开、服务地址、登录选项、补传和更换服务 |
| `make deploy` | 构建校验并部署到当前用户目录，首次部署先按[部署说明](access.md)指定模型 |
| `make verify` | 对本机 8225 重跑浏览器测试，并用另一个回环端口临时启用 Caddy 登录挑战。使用独立测试浏览器和临时身份 |
| `make gitflow` | 新克隆后设置项目分支配置，见[贡献指南](../../CONTRIBUTING.md) |

浏览器测试使用 Playwright 1.58.0，缺 Chromium 时运行 `uvx --from playwright==1.58.0 playwright install chromium`。测试中的模拟视频源只验证交互与释放摄像头，实拍图像通过真实识别接口验证，见[测量方法](../experiments/2026-12-25-recognition.md)。

前端和 API 各有锁文件。更改依赖后分别运行 `npm --prefix web install` 和 `uv lock --directory api`。新增规则时同步[算分回归](../../web/src/scoring.test.ts)与[账本回归](../../web/src/match.test.ts)。
