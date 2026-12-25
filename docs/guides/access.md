# 部署、回退与后续公网接入

## 本机状态

生产目录为 `~/agarisnap-prod`，Docker Compose 项目为 `agarisnap`。Caddy 只发布 `127.0.0.1:8080:80`，提供 PWA 静态资源及同源 API。FastAPI 仅连接内部容器网络。两个容器采用 `unless-stopped`，Docker 启动后可恢复运行。未修改隧道、域名、Access、主机防火墙或其他项目。

```sh
cd ~/agarisnap-prod
./manage status
curl -fsS http://127.0.0.1:8080/api/health
readlink current
readlink previous
```

应得到 `{"status":"ok","recognition_ready":true}`。本机回环入口供可信本地进程直接使用，无登录密码。默认仅接受 Host 为 `127.0.0.1` 或 `localhost`。Host 限制不能取代身份认证。可在客户机执行 `ssh -N -L 8080:127.0.0.1:8080 用户名@服务器`，再在客户机浏览器打开 [http://127.0.0.1:8080/](http://127.0.0.1:8080/)。

## 构建与升级

本机需有 Docker Compose v2.20.2+ 及[开发依赖](development.md)。从仓库根目录执行。首次部署将两份 ONNX 文件放在仓库外，来源、散列值和训练方法见[识别记录](../experiments/2026-12-25-recognition.md)。

```sh
make setup
AGARISNAP_MODEL=/path/to/mahjong.onnx AGARISNAP_REVIEW=/path/to/review.onnx make deploy
make verify
```

后续运行 `make deploy` 默认从 `current/models` 复用权重。每次部署创建独立的 `releases/<编号>`，内有前端构建、API 源码、带散列值的依赖、网关、模型和校验清单。首次构建需下载基础镜像和 Python 包。部署脚本验证校验清单、容器就绪、首页、识别状态和未知主机名拒绝后，更新 `current`、`previous` 链接。更新失败时尝试恢复原来的 `current`。

```sh
cd ~/agarisnap-prod
./manage rollback
./manage status
# 需要恢复下线前的指定版本时，用实际编号替换 RELEASE
./manage use RELEASE
```

`./manage stop` 停止服务，`./manage start` 启动当前版本。回退前先导出当前账本，确认目标版本支持其格式。应用在浏览器本地写入，一次 IndexedDB 事务同时提交操作记录和新状态。启动和恢复网络时检查更新，Service Worker 等旧页面全部关闭后才切换。看到「新版本已就绪」时先完成当前手牌，再关闭同源所有标签页和已安装应用后重开。

## 公网接入留给部署者

1. 在 [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) 保护整个目标主机名，包括首页和 `/api/*`。只授权指定身份，检查更具体的路径规则。
2. 核对所用模型的[许可说明](../experiments/2026-12-25-recognition.md)。给[现有隧道](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/)新增单独路由，服务地址填 `http://127.0.0.1:8080`。在[源站参数](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/)把 **HTTP Host Header** 设为 `127.0.0.1`，启用 **Protect with Access** 并关联应用。若保留公网域名作为源站 Host，默认网关会返回 403。
3. 禁止缓存 API 和登录跳转，关闭请求体及图片日志。照片会经公网代理转发。先用无痕窗口验证首页和 API 都需要登录，再用授权账号在安卓 Chrome 下验证安装、相机、弱网切换和登录过期。
4. 公网域名与回环地址有各自的 IndexedDB 和缓存。切换前先导出已有牌局。断网下可访问已缓存数据，手机需做好锁屏保护。发现未授权访问时，先停本应用路由并保留 Access 策略。
