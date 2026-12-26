# 识别服务 API 参考

自建版使用同源 `/api/…`，开发时 Vite 转发到 `127.0.0.1:8000`。GitHub Pages 版默认不请求 API，配置服务后将以下路径发往指定的 HTTPS 服务器。身份认证由服务方负责。跨域请求默认不带 Cookie，可显式启用[登录状态与跨域支持](guides/access.md#允许跨域客户端)。API 不参与离线缓存。

## GET /api/health

无请求体，成功返回 HTTP 200 和 `Cache-Control: no-store`。

```json
{"status":"ok","recognition_ready":false}
```

`status` 表示 API 进程能响应。`recognition_ready` 表示模型能接受请求，示例为未配置模型时的结果。设置 `AGARISNAP_MODEL` 并成功加载后为 `true`，生产版还会加载 `AGARISNAP_REVIEW`。手输与本地计算无需探测在线状态。[集成测试](../api/tests/test_health.py)

## POST /api/recognize

每次识别发送一张裁图。请求使用 `multipart/form-data`，包含字符串 `request_id` 和文件 `image`。客户端先校正方向、裁剪并重新编码 JPEG，不附原图或 EXIF。请求 ID 只允许英文字母、数字、下划线和连字符，长度 1–64。文件类型为 `image/jpeg`，不超过 3 MiB，整个表单上限另加 16 KiB。服务端校验后解码，最多 1200 万像素，宽高至少 8 像素。仅在内存中处理，不记录请求体，不持久化照片。

单进程每 60 秒最多 30 次尝试，串行推理，繁忙时返回 429。服务端从读取表单至等待推理共限 6 秒。超时返回 503，已经启动的推理结束前保留占位。浏览器等待 8.5 秒后可手动重试。所有 API 响应禁用缓存。

返回 HTTP 200 的示意响应如下，仅展示一处检测。示例使用一行 13 张中第 9 张的分歧。

```json
{
  "request_id": "capture-008",
  "model_version": "example",
  "tiles": [
    {
      "box": [0.61, 0.17, 0.68, 0.79],
      "candidates": [
        {"tile": "8p", "score": 0.62},
        {"tile": "7p", "score": 0.58}
      ],
      "flags": ["disagreement"]
    }
  ]
}
```

- `box` 用上传裁图左上角为原点，依次为左、上、右、下，按宽高归一到 0–1，剔除模型缩放补边。首版单行按中心横坐标升序。
- `tile` 使用 `1m–9m`、`1p–9p`、`1s–9s`，赤五为 `0m/0p/0s`。`1z–7z` 对应东南西北白发中，未知用 `unknown`。`score` 为 0–1 的候选分值，按降序排列，不要求和为 1。
- `flags` 包含 `disagreement`、`low_confidence` 或空数组。空牌列触发重拍或手输。分数、番符、玩家身份均不在识别响应内。
- 每次重试生成新请求 ID。重拍、换局或用户编辑后丢弃过期结果，禁止重放照片请求。

| 情况 | 客户端处理 |
| --- | --- |
| 413 / 415 / 422 | 提示文件过大、格式不支持或解码失败，保留编辑内容 |
| 429 / 503 / 超时 | 可主动重试或手输，不自动重传 |
| 401 / 403 / Access 登录跳转或非 JSON | 提示重新登录，保留局况，不将登录页缓存为结果 |

[API 测试](../api/tests/test_recognize.py)覆盖请求格式、边界、限流和超时。[前端契约测试](../web/src/recognition.test.ts)与[浏览器测试](../scripts/check_offline.py)覆盖晚到响应和错误恢复。

## POST /api/feedback

仅在用户对当前服务主动启用后，前端才会提交新识别的核对记录。单手在「完成，下一手」时收集，牌局在写账成功后按赢家分别收集。手输、试用示例、清空、重拍前的旧结果、移除照片或取消入账均不会提交。没有有效修改或明确确认的样本会跳过。

客户端使用 `multipart/form-data`，提交最初识别使用的 JPEG 裁图 `image` 和 JSON 字符串 `sample`。文件和总请求大小限制沿用识别接口，尺寸最大 2400 × 1600，标注最多 15 KiB。

同源和普通外部服务使用请求头 `X-AgariSnap-Feedback: 1`。启用 `pages_client` 的网关仅向精确匹配的 Origin 且 `Sec-Fetch-Mode: cors` 的客户端返回识别响应头 `AgariSnap-Feedback-Mode: trusted-origin`。公开版将此模式绑定到本次待传样本，提交时由网关再次校验来源和浏览器请求模式，再补上内部请求头。这样不会触发缺少登录 Cookie 的 OPTIONS 预检。普通表单导航和其他来源均不适用。两种方式都需要服务方单独执行身份认证。

示例如下。

```json
{
  "schema_version": 1,
  "request_id": "capture-008",
  "model_version": "example",
  "tiles": [{
    "box": [0.61, 0.17, 0.68, 0.79],
    "candidates": [{"tile":"8p","score":0.62},{"tile":"7p","score":0.58}],
    "flags": ["disagreement"]
  }],
  "edits": [{"kind":"replace","index":0,"tile":"7p"}]
}
```

`tiles` 保留识别响应原始顺序及标记，最多 40 个框。`edits` 只包含最终修改或明确核对的结果。以下编号均从 0 开始，针对原始检测框。未出现的框没有经过人工确认。

| kind | 含义 |
| --- | --- |
| `replace` | 将该框的首选改为 `tile`，赤五保留独立牌码 |
| `confirm` | 对带问号的牌点「识别正确」或选回首选。`tile` 必须与原首选相同，且不能是 `unknown` |
| `remove` | 删除该框对应的牌，疑似多检，不附牌码 |
| `insert` | 手补牌，疑似漏检。`index` 是右侧下一个仍在手中的原框号，末尾用原检测总数。需要人工定位 |

可以只提交 `confirm`。例如上例中八筒识别正确时，`edits` 为 `[{"kind":"confirm","index":0,"tile":"8p"}]`。补和牌张、指定和牌张、转为副露及放回的牌不记为增删。手动转为副露前已核对的原框仍保留反馈。

接口不接收姓名、完整牌局、支付等额外字段。服务端校验后重新编码裁图，与标注一并写入 SQLite。按请求 ID 和内容分别去重。结果为 HTTP 200 和 `{"status":"saved"}` 或 `{"status":"duplicate"}`。本接口不提供读取功能，见[样本管理](guides/access.md#纠错样本管理)。

缺少反馈请求头返回 403。文件或标注不合格返回 413、415 或 422，客户端跳过该条。每分钟 30 次独立限流，繁忙返回 429。未配置 `AGARISNAP_FEEDBACK_DB` 或存储不可用返回 503，空间用尽返回 507。网络、登录或存储故障保留本机队列，重试沿用原 ID。请求头只用于限制普通跨站表单，公网访问仍需站点认证。[测试](../api/tests/test_feedback.py)覆盖校验、去重、导出和删除。
