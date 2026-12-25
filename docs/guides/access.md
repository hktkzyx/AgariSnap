# 当前服务器的安全接入方案

**规划阶段。** 本项目尚未部署。服务器已有由宿主机运行的 Cloudflare Tunnel，复用前先在管理台核对隧道、域名与访问权限。下文的 `mj.example.com` 只作示例。M0 的 Vite 与 Uvicorn 仅用于本机开发。

## 预期链路

安卓 Chrome → HTTPS → Cloudflare Access → 现有隧道 → 宿主机 `127.0.0.1:8080` → 网关。网关提供生产版 PWA，将 `/api/*` 转给容器网络内的 FastAPI。

1. 使用生产构建和同源网关。按 [Docker 端口映射说明](https://docs.docker.com/engine/network/port-publishing/)只发布 `127.0.0.1:8080:80`。识别服务不发布宿主机端口。检查其他容器、代理或公网入口是否能绕过访问控制。
2. 先在 [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) 创建自托管应用。覆盖整台主机名，路径留空，包含前端和 API。仅允许指定邮箱，优先选带多因素认证的登录方式。检查更具体的路径是否有意外放行规则。
3. 再给[现有隧道添加应用路由](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/)，只新增此域名并指向 `http://127.0.0.1:8080`。开启 [Protect with Access](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/#access-settings) 并关联本应用。保留其余域名和路由。
4. 上传的裁图会经过 Cloudflare。不要在网关、应用或错误跟踪系统保存图像或请求体。关闭 API 缓存，设置上传限制与频率限制。登录过期后保留输入，提示重新验证，避免后台自动重试。

## 验证与回退

- 在宿主机确认 `curl -i http://127.0.0.1:8080/api/health` 返回预期 JSON。核对 Docker 映射只绑定回环。确认该隧道的其他连接器也能到达同一服务，否则使用专用隧道。
- 用未登录的无痕窗口和移动网络分别打开首页与 `/api/health`。两者均须触发登录或拒绝访问。再用获准账号检查 HTTPS、相机、安装、识别和弱网恢复。
- 关闭网络重新打开已缓存应用，确认手输可用。Access 保护服务器请求，手机中已缓存的内容仍需锁屏保护。
- 如发现未授权访问，先停用本应用的路由，保留 Access 规则，再排查。升级失败回切上一可用制品，核查账本格式及备份后再恢复写入。不要重建共享隧道。
