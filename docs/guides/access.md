# 部署、回退与后续公网接入

## GitHub Pages 公开版

仓库的 [Pages 工作流](../../.github/workflows/pages.yml) 在推送到 `main` 时自动执行。本站使用 `gh-pages` 分支根目录发布，工作流会更新该分支的静态文件并请求 GitHub 重新构建。新仓库也可以在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**，直接部署构建产物。需要重发时在 **Actions → GitHub Pages → Run workflow** 选择 `main`。

只发布 `web/dist-pages`，不上传模型、后端、站点配置和任何登录凭据。默认站点路径为 `/AgariSnap/`，仓库改名时同步修改 [Vite 配置](../../web/vite.config.ts)。

公开版无需 API 即可手动算分、记账和备份。点「设置拍照识别」，输入例如 `https://api.example.com` 或 `https://example.com/mahjong/api`，测试连接只会请求对应的 `/api/health`。点击「上传裁图识别」前核对目的地址。网站不会代管用户密码。需要服务方的登录 Cookie 时，勾选「使用该服务的登录状态」，通过「前往服务登录」在新标签页验证后返回测试。浏览器阻止第三方 Cookie 时，直接打开服务方的同源站点。使用「识别服务设置」可更换或移除服务，操作前先处理待传样本。

### 允许跨域客户端

只有希望接收其他站点请求的部署才需要设置。可信前端的来源只包含协议、主机和端口，同一 GitHub Pages 账号下的不同项目路径共享来源。请确认该来源下的其他页面也可信。保持整站访问控制，在服务器的 `~/agarisnap-prod/access.caddy` 末尾加入以下一行，将示例替换为实际来源后重新部署。

```caddyfile
import pages_client https://owner.github.io
```

该配置只为三个 API 设置跨域响应头，允许指定来源携带登录状态。识别和反馈仍需通过原来的身份验证。本网关对指定来源的跨域浏览器请求校验 Origin 和 Sec-Fetch-Mode，在识别响应中[协商纠错提交方式](../api.md#post-apifeedback)。测试连接成功后还应单独验证纠错补传。

其他网关需允许 `GET /api/health`、`POST /api/recognize` 和 `POST /api/feedback`，并为传统纠错请求处理带 `X-AgariSnap-Feedback` 的 OPTIONS 预检。若使用 Cloudflare Access，可在[应用的 CORS 设置](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/cors/)中让边缘响应预检，指定同一来源、POST、上述请求头和允许凭据。

## 本机状态

生产目录为 `~/agarisnap-prod`，Docker Compose 项目为 `agarisnap`。Caddy 只发布 `127.0.0.1:8225:80`，提供 PWA 静态资源及同源 API。FastAPI 仅连接内部容器网络。两个容器采用 `unless-stopped`，Docker 启动后可恢复运行。部署脚本不会修改隧道、域名、Access 或主机防火墙。

```sh
cd ~/agarisnap-prod
./manage status
curl -fsS http://127.0.0.1:8225/api/health
readlink current
readlink previous
```

应得到 `{"status":"ok","recognition_ready":true}`。本机回环入口供可信本地进程直接使用，无登录密码。网关接受 `127.0.0.1`、`localhost` 和本机配置明确列出的域名。Host 限制不能取代身份认证。可在客户机执行 `ssh -N -L 8225:127.0.0.1:8225 用户名@服务器`，再在客户机浏览器打开 [http://127.0.0.1:8225/](http://127.0.0.1:8225/)。

### 从旧端口迁移牌局

浏览器按协议、主机和端口分别存储账本。若原来在 8080 使用过，请在原浏览器、原地址进入「历史」点「全库备份」。旧版可在「四人牌局」导出单场 JSON。旧站已缓存时可断网重开。若旧站通过 SSH 转发访问，可临时使用 `ssh -N -L 8080:127.0.0.1:8225 用户名@服务器` 恢复原入口，导出后关闭转发。

在新地址的「历史」点「导入备份」。空库恢复全库备份中的当前场，有记录的库保留当前场。重复内容跳过，同一编号的冲突默认保留本机数据。单场旧记录可点「日期与牌友」补上日期和档案关联。回退到旧制品前检查端口、隧道和数据格式。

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

`./manage stop` 停止服务，`./manage start` 启动当前版本。回退前先做全库备份，确认目标版本支持其格式。多场版将本机 IndexedDB 升到 v2，回退应用代码不会降级数据库。旧版只能在独立的空浏览器配置或其他源中导入单场 v1 文件。保留原浏览器数据，以便切回多场版。

应用在浏览器本地写入，一次 IndexedDB 事务提交本次变更和当前牌局编号。启动和恢复网络时检查更新，Service Worker 等旧页面全部关闭后才切换。看到「新版本已就绪」时先完成当前手牌，再关闭同源所有标签页和已安装应用后重开。

## 纠错样本管理

两个版本均由当前识别服务接收纠错。公开版更换或移除地址时，会提示确认关闭收集并清空旧队列。新服务需单独开启。只修改同一地址的登录选项可保留待传样本。已上传的样本请联系原服务管理员处理。

收集开关按浏览器和站点保存，默认关闭。拍照或选图前在手牌区打开「纠错收集」，勾选「自动收集纠错样本」。只框选手牌，框内背景也将随样本保存。

开启后，改牌、补删牌会记录纠错。遇到带问号的牌，直接点选候选就能反馈，选回原首选也会记录确认。点「完成，下一手」或成功入账后才上传整排裁图和核对记录。没有纠错也没有明确确认时不上传样本，仅查看问号或指定和牌张都不算确认。

识别照常在线处理。完成核对时如已断网，浏览器在独立的 IndexedDB 中最多暂存 20 手，应用重新打开或联网时自动补传。队列满或本机空间不足时跳过新样本，仍可正常入账。关闭收集会清空本机待传队列，已发送的样本仍由管理员管理。账本的导出、恢复和撤销与样本库相互独立。

部署用 Docker 命名卷 `agarisnap_feedback` 保存 SQLite 数据库，API 容器以非特权用户写入 `/feedback/samples.sqlite3`。主库上限为 1 GiB，达到上限后暂停新增，删除旧记录后可重用空间。数据保留至管理员删除，常规部署和回退不会清空命名卷。不要执行带 `-v` 的 Compose 下线命令。

管理员在服务器上运行以下命令。请将导出包保存在仓库和网站目录以外。将 `ID` 换成列表中的请求编号，省略导出的编号可导出全部。

```sh
cd ~/agarisnap-prod
./manage feedback list
umask 077
./manage feedback export ID > "$HOME/agarisnap-sample.zip"
./manage feedback export > "$HOME/agarisnap-samples.zip"
```

每手包含整排 `hand.jpg`、[标注记录](../api.md#post-apifeedback) `sample.json` 和涉及原框的 `tile_编号.png`。先核对裁片、标注与原图，新增牌需要补框。把同手的重拍样本分到同一组，避免训练和测试数据重叠。收集本身不会触发训练或更新模型。

需要移除某一手时，先用 `./manage feedback list ID` 确认，再执行 `./manage feedback delete ID`。删除不可撤销，已导出的副本需另行处理。服务不提供网页版样本读取或删除接口。

## 用现有 Cloudflare Tunnel 从公网访问

以下假设 `cloudflared` 在同一台宿主机上运行，隧道由控制台管理。用自己在 Cloudflare 托管的域名替换 `example.com`，选择未使用的子域名。无需开放 8225 入站端口或将网关绑定到公网。对外提供服务前核对[模型许可说明](../experiments/2026-12-25-recognition.md)。

### 1. 先限制访问者

在 [Cloudflare 控制台](https://dash.cloudflare.com/) 进入 **Zero Trust → Access controls → Applications → Create new application → Self-hosted and private**。添加公共主机名 `agari.example.com`，路径留空，让保护范围覆盖首页、静态文件和 `/api/*`。

创建并关联一条 **Allow** 策略，在 **Include → Emails** 里逐个填允许访问的邮箱。选择已有身份提供商，或在 **Zero Trust → Integrations → Identity providers** 添加 [One-time PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/) 并在该应用启用邮箱验证码。保存[自托管应用](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)。避免对这个主机名或 API 配置 Bypass。

### 2. 允许该站点的主机名

隧道默认保留浏览器发来的 Host。将 [access.caddy](../../deploy/access.caddy) 复制到 `~/agarisnap-prod/access.caddy`，已有文件时直接编辑。在 `@outside not host` 行末追加实际域名，保留原来的回环地址和拒绝规则。只添加已受 Access 保护的完整域名。

```caddyfile
@outside not host 127.0.0.1 localhost agari.example.com
handle @outside {
    respond 403
}
```

在仓库内执行 `make deploy` 后，用 `AGARISNAP_TEST_HOST=agari.example.com make verify` 模拟隧道传入的 Host，验证网站、API 和陌生域名拒绝。部署时依次优先使用 `AGARISNAP_ACCESS` 指定的文件、`~/agarisnap-prod/access.caddy`、仓库默认文件。每版都有独立快照，回退到旧版时会恢复旧规则。

### 3. 给现有隧道添加路由

进入 **Networking → Tunnels**，选择连接本机的 Healthy 隧道，打开 **Routes → Add route → Published application**。按[路由说明](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/)和[源站参数](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/)填写后保存。

| 字段 | 填写内容 |
| --- | --- |
| Subdomain / Domain | `agari` / `example.com`，与 Access 应用一致 |
| Path | 留空 |
| Service URL | `http://localhost:8225`。分开填写时选 HTTP，地址填 `localhost:8225` |
| Additional application settings → HTTP → HTTP Host Header | 留空，网关按上一步的域名放行 |
| Protect with Access | 开启并选择刚建的应用。若要求填写 AUD，使用该应用的 Audience 标签 |

### 4. 验收与排查

1. 用手机移动网络，在无痕窗口分别打开 `https://agari.example.com/` 和 `https://agari.example.com/api/health`。未登录时两者都应要求认证或拒绝访问。若能直接读到健康状态，先停用该路由，检查 Access 的主机名、路径和策略。
2. 用授权账号登录，再查健康接口的 `recognition_ready` 为 `true`，回首页允许摄像头权限并试拍。公网地址使用 HTTPS，无需加端口。遇到 403 时，在宿主机执行 `curl -i -H 'Host: agari.example.com' http://localhost:8225/api/health`。返回 403 则核对 `~/agarisnap-prod/current/access.caddy`，返回 200 则检查 Access 登录与策略、隧道路由和 Cloudflare 安全事件。出现 502 时先检查本机健康接口和隧道目标地址。
3. 裁图将经过公网代理。避免缓存 API、登录跳转和记录图片请求体。断网时已缓存的手输和账本仍可访问，手机需做好锁屏保护。下线时仅移除本应用路由，保留 Access 策略和同隧道其他服务。
