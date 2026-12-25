# 本地开发与验证

## 跑通算分示例

推荐 Ubuntu 24.04、Node.js 22.12 以上的 22 系列或 24 系列、npm、Python 3.12、[uv](https://docs.astral.sh/uv/) 和 GNU Make。项目保持前后端独立锁文件。

```sh
make setup
make check
make web
```

1. 打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。默认和二万，平和、断幺九，2000 点。
2. 选三万，确认只有断幺九，1 番 40 符，1300 点。选回二万应恢复原来结果。
3. 如需联调，在另一个终端运行 `make api`，然后执行 `curl -i http://127.0.0.1:5173/api/health`。预期见[接口参考](../api.md)。后端单独监听 `127.0.0.1:8000`。

以上均为开发机地址。远程服务器上的回环地址只供本机访问。若在电脑上调试远端开发页，可以在本地电脑执行 `ssh -N -L 5173:127.0.0.1:5173 用户名@服务器`，端口转发结束后关闭 SSH 会话。手机访问生产站点使用[受控的 HTTPS 入口](access.md)。

## 验证离线版

`make preview` 构建生产资源并在 [4173 端口](http://127.0.0.1:4173) 预览。首次联网访问待 Service Worker 激活后断网刷新，重复上述算分步骤。Vite 开发模式不缓存，切换端口时浏览器视为不同源。

已配好 Playwright Chromium 后，`make smoke` 会在随机回环端口检查 320、390 和 1200 像素宽度、离线重载、切换和牌张以及 API 不被缓存。缺浏览器时使用 `uvx --from playwright==1.58.0 playwright install chromium`。该检查使用模拟视口，实际摄像头、弱网和安卓冷启动仍要真机验收。

## 常用入口

| 命令或文件 | 用途 |
| --- | --- |
| `make docs` | 检查本地 Markdown 文件链接及代码块闭合，不联网 |
| `make check` | 文档、后端静态检查与测试、前端测试、类型检查及生产构建 |
| `make gitflow` | 新克隆后写入本仓库分支配置，详见[贡献指南](../../CONTRIBUTING.md) |
| [算分示例](../../web/src/example.ts) | 日麻引擎的两个输入，不接收通用手牌 |
| [PWA 配置](../../web/vite.config.ts) | 缓存应用资源，仅允许根页面离线导航回退 |
| [健康检查](../../api/main.py) | 独立 FastAPI 进程，尚未加载模型 |

修改依赖后分别用 `npm --prefix web install` 和 `uv lock --directory api` 更新相应锁文件。Workbox 的间接依赖 glob 通过 npm overrides 固定在已通过构建和离线检查的版本范围。升级时一并复查 `npm --prefix web audit` 和 `make smoke`。
