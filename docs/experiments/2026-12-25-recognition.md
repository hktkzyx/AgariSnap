# 2026-12-25 · 单排拍照与支付核对

M2、M3 · 本机生产构建 local-02 · `yolo26n-e810bd30-r2-02bd18b3` · Chromium 移动视口 390 × 844

## 结果和适用范围

公开照片主组的首选全对率为 **90/100**，达到普通门清组 90% 的数值目标。10 手误读的 21 个位置均有提示。脚本逐张核对并纠正后，100 手的四家净支付全部正确。每手还要排查平均 3.18 个误提示。保留逐张校对与确认入账。

| 分组 | 首选全对 | 未提示或无法定位 | 正确支付预览 | 修改 / 误提示牌数 | 可编辑 P95 | 正确预览中位数 | 手输中位数 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 普通单排 | 90/100 | 0/100 | 100/100 | 21 / 318 | 0.599 秒 | 0.912 秒 | 0.703 秒 |
| 其中含白板 | 23/27 | 0/27 | 27/27 | 6 / 78 | 0.609 秒 | 0.976 秒 | 0.703 秒 |
| 倒置、方向不一 | 12/14 | 1/14 | 13/14 | 1 / 69 | 0.619 秒 | 1.110 秒 | 0.735 秒 |
| 过暗、过曝、局部不清或截断 | 4/11 | 6/11 | 5/11 | 1 / 21 | 0.549 秒 | 未完成过半 | 0.704 秒 |

- 共 125 手互异牌面，首选 106 手全对，核对后 118 手完成正确预览。白板是主组子集。重拍、超时、拒识均为 0。张数异常保留在分母，按无法定位、确认时间无穷大处理，修改和误提示只统计可按位置对齐的牌。
- 本机 Ubuntu，ONNX Runtime 1.32.0 CPU 两线程，同源回环。Playwright 1.58.0 在生产页面交替先点牌或先从相册选图，经过浏览器重编码、真实 API、候选点选、局况录入，比较四家净收付。计时从选择预裁图或点第一张牌前开始，至预览正确结束。主组两种方式的中位数相差约 0.21 秒，自动点牌更快。全程脚本知道真值，未测真人读牌、取景按快门、重拍与网络开销。
- 结论限于公开图、预裁框和这台服务器。缺少安卓真机独立拍摄、设备分组、真人盲核和桌边计时。不能据此宣称真实手机达到了快门到可编辑 2 秒、确认 10 秒的目标。

## 样本和支付真值

使用 Jon Chan 的 [Mahjong 数据集](https://universe.roboflow.com/jon-chan-gnsoa/mahjong-baq4s)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），取自 [Wilson Anthony 在 Kaggle 发布的副本](https://www.kaggle.com/datasets/wilsonanthony/mahjong-detection-tiles)。沿用原数据集署名及许可。对标注做了单排裁切、格式转换、筛选和复核。原图及训练产物不随代码提交。

从标注中筛选 14 张一排的和牌，结合原图检查牌面和朝向，按源文件去除同图增强变体，另按牌种多重集去重。冻结[编号、图像 SHA-256、裁框、牌面和支付](public-hands.csv)。复查发现 P162 的三张六万原标为六索，修正真值后原样保留该手。分组基于可见画面，原设备、灯光和游戏现场未知。来源包含不同牌具、角标和增强图，完整和牌中大牌偏多。原标签和图像由程序与本次开发助手复核，没有额外真人签字。

统一按东场南家门清自摸最右一张，东风为表指示牌，无立直、本场、供托。图中只提供牌面，场况为控制变量。用独立的 [MahjongRepository](https://github.com/MahjongRepository/mahjong) Python 2.1.0 计算庄家与两位子家各自所付，[前端测试](../../web/src/public-hands.test.ts)用日麻库复算四家收付。每手预测、提示位置、计时和失败标记见[浏览器实测表](public-results.csv)，位置从 1 开始。

## 误差与对策

- 主组错误为 P104、P106、P111、P123、P131、P142、P149、P171、P183、P201。P142 第 6 张三万被读成二万，两种读法均可和。首选导致庄家付 8000，其他两家各付 4000。核对后为 6000 和两份 3000，合计少收 4000。该位置有提示，已加入算分回归。
- P115、P161、P163、P172、P192、P194、P195 分别检出 15、5、12、12、15、9、15 张。保留原图，提示补删、旋转重拍或手输。张数不符无法入账。
- 另用 local-03 复测上述 7 手。脚本对照已知真值保留一致的片段，通过页面删除多检、前插或补入缺牌，并核对剩余标记，7/7 得到正确的四家支付。这一轮只检验手工纠错路径，原始失败数和计时不变。
- 另测一排含三门赤五的 P076，14 张首选与图像相符。该来源不区分普通五和赤五，故单列，未计入上表。副露、杠和牌源由人输入，计分有自动化用例，尚无现场拍摄分组。
- [架构试验](../../ARCHITECTURE.md)的三张调试图单独测试，每张都检出 13 张，前两张首选全对。第三张一索误读为五万，已提示。均未混入 125 手。

## 版本、隔离与许可

1. [Mahjong-YOLO 的 YOLO26n](https://github.com/nikmomo/Mahjong-YOLO/blob/c4805ad0616c6beda13482e0d407c4ceb7717df7/README.md)在整排与左右各 60% 上推理。RGB 等比补边至 640 × 640，阈值 0.25，跨类别 NMS 的 IoU 阈值 0.45。仅这一基线在主组首选全对 19/100，常见多检边缘窄条。仓库代码标 MIT，模型元数据标 AGPL-3.0。[上游训练数据说明](https://www.kaggle.com/datasets/shinz114514/mahjong-hand-photos-taken-with-mobile-camera)和仓库代码许可不能替代权重许可。公网提供服务或再分发前核对 [Ultralytics 许可条款](https://www.ultralytics.com/license)及相应义务。
2. 过滤宽高比小于 0.32 的残框，增加 34 类单牌复核。第一版复核权重 `346c7ab1` 主组首选全对 78/100，扩大训练池后的 `02bd18b3` 为 90/100。检测与复核分歧时按 48% 和 52% 合并分值，赤牌和未知牌保留原判。任一尺度独有、置信度不足 0.65、前两名差小于 0.12、未知或模型分歧均需核对。分值未校准为准确率。
3. [复核训练脚本](../../scripts/train_review.py)按源文件排除冻结照片及其同名变体。另剔除不超过 20 张且与任一测试手牌重合至少 10 张的照片。训练池来自 1545 份图像，共 15118 张牌，按源文件分为训练 13771 张、内部验证 1347 张。28 轮中最佳单牌验证准确率 96.66%。单牌指标不用于替代整手验收。上游完整训练集、异名重拍无法完全追溯，多轮模型在同一组上比较。此组适合回归，正式盲测仍需新采样。

## 复测

从仓库根目录运行。下载包放仓库外，SHA-256 应为 `ea51f9a50555c556ed414585b6e4ca533f8a0ec5de1b3df7fbc81db1cb927a72`。浏览器验证需已启动[本机部署](../guides/access.md)，完整运行约五分钟。

```sh
work=$(mktemp -d)
curl -fL https://www.kaggle.com/api/v1/datasets/download/wilsonanthony/mahjong-detection-tiles -o "$work/wilson.zip"
sha256sum "$work/wilson.zip"
uv run --script scripts/check_payments.py
uv run --script scripts/validate_photos.py "$work/wilson.zip" "$work/ui.jsonl"
uv run --script scripts/validate_photos.py "$work/wilson.zip" "$work/recovery.jsonl" --recover-counts
```

现有部署复用 `~/agarisnap-prod/current/models` 即可。本次 `mahjong.onnx` 的 SHA-256 为 `e810bd3017181b5ed60696bbe23148a8750b1654a25567818fbf0a336c6cffe0`，`review.onnx` 为 `02bd18b39e28a8eb182ac1f8ef0fdf3c6def1f910e07454a5db8d56676e99f34`。首次重建可继续执行下列命令，训练缓存写在输出目录。不同 CPU 或软件版本生成的模型应重新测评。

```sh
curl -fL https://raw.githubusercontent.com/nikmomo/Mahjong-YOLO/c4805ad0616c6beda13482e0d407c4ceb7717df7/models/nano/mahjong-yolo26n.onnx -o "$work/mahjong.onnx"
uv venv --python 3.12 "$work/train"
uv pip install --python "$work/train/bin/python" --extra-index-url https://download.pytorch.org/whl/cpu torch==2.8.0+cpu numpy==2.2.6 pillow==13.0.0 onnx==1.24.0
"$work/train/bin/python" scripts/train_review.py "$work/wilson.zip" "$work/review.onnx"
sha256sum "$work"/*.onnx
```
