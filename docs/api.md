# 同源 API 参考

浏览器只请求相对路径 `/api/…`。开发时 Vite 转发到 `127.0.0.1:8000`。计划中的正式入口由 [Cloudflare Access](guides/access.md) 保护。API 不参与离线缓存。

## GET /api/health · M0 可用

无请求体，成功返回 HTTP 200 和 `Cache-Control: no-store`。

```json
{"status":"ok","recognition_ready":false}
```

`status` 表示 API 进程能响应。`recognition_ready` 表示模型能接受请求，当前固定为 `false`。手输与本地计算无需探测在线状态。[集成测试](../api/tests/test_health.py)

## POST /api/recognize · M2 草案，当前未注册

每次识别发送一张裁图。请求使用 `multipart/form-data`，包含字符串 `request_id` 和文件 `image`。客户端先校正方向、裁剪并重新编码 JPEG，不附原图或 EXIF。拟限制为 3 MiB、解码后最多 1200 万像素。服务端验证实际内容，请求结束即释放图像，不记录请求体。阈值以真机结果调整。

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

M2 应覆盖请求格式、边界、模型未就绪、晚到响应和错误恢复等契约测试。
