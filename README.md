# ChatViz — 离线聊天纪念日可视化报告引擎

把两个人的聊天记录变成一份有叙事、有反差感、有编辑部质感的可视化纪念报告。  
**100% 本地离线计算，AST 单测保障零联网模块；不上传任何聊天数据。**

🌐 **纯浏览器本地离线 Web 工作室（在线直用，零上传）**：[https://mine.hyfnoir.click/chatviz/](https://mine.hyfnoir.click/chatviz/)

> 本仓库仅包含「标准聊天记录（JSON / CSV / TXT）→ 叙事可视化报告」分析与渲染引擎，不包含任何第三方即时通讯软件的解密或逆向提取工具。

## 核心特性

- **三种成品形态**
  - **高清竖版长图 + 每节单卡**（`1080px` 宽，手机端原图直读无压力）
  - **朋友圈 / 小红书六图**（`1080×1350` 4:5 免裁切，自动隐私打码、默认只写到月、可自定义页脚）
  - **单文件离线交互式 HTML 报告**（零外链、断网双击即开，支持实时切换 4 套配色主题、悬停看每日/每小时/每夜明细、一键截屏防窥与打印 PDF）
- **零联网桌面可视化工作台（Desktop Studio GUI）**
  - 基于 Python 标准库 `tkinter`，无需手改 JSON、无需命令行，双击 [打开可视化界面.command](打开可视化界面.command)（macOS）或 [打开可视化界面.bat](打开可视化界面.bat)（Windows）点选配置、一键出图。
- **多关系自适应叙事 & 4 套编辑部配色主题**
  - `情侣` → **樱粉**（含纪念日前后称呼换代、谁先说「我爱你」等专属洞察）
  - `朋友 / 闺蜜 / 搭子` → **青墨**（暖宣纸 + 竹青松墨）
  - `家人 / 爸妈` → **暖茶**（陶橘 + 蓝灰）
  - `同事 / 领导` → **靛蓝**（钢靛蓝 + 深海青，侧重下班后与工作日/周末对比）
- **自动挖掘「反差感」结论**
  - 自动从数据提炼最多 8 条高反差钩子：晚安之后又聊多久、中位秒回 vs 平均等待、打字 vs 表情包分工、口头禅传染滞后天数、谁先开口 vs 谁说最后一句等。

## 示例效果（全部由合成示例数据生成）

| 情侣 · 樱粉（朋友圈 6 图脱敏版） | 朋友 · 青墨 | 同事 · 靛蓝 |
| :---: | :---: | :---: |
| ![情侣脱敏六图预览](docs/samples/couple-moments-preview.png) | ![朋友青墨封面](docs/samples/friend-celadon-cover.png) | ![同事靛蓝拔河对比](docs/samples/colleague-slate-tug.png) |

## 快速开始

### 1. 安装环境（Python ≥ 3.10）

```bash
cd chatviz
uv sync
# 或使用 pip:
# python3 -m venv .venv && .venv/bin/pip install -e .
```

### 2. 用合成示例数据 10 秒体验

```bash
cd chatviz
# 生成一份合成聊天记录
PYTHONPATH=src .venv/bin/python -m chatviz sample --out ../out/demo.json --relation 情侣

# 生成高清长图 + 分节单卡 + 单文件离线交互 HTML
PYTHONPATH=src .venv/bin/python -m chatviz report \
  --input ../out/demo.json \
  --config ../stories/example-couple.json \
  --out ../out/demo-report.png \
  --cards ../out/demo-cards \
  --html ../out/demo-report.html

# 生成朋友圈 6 图（自动打码、只写到月）
PYTHONPATH=src .venv/bin/python -m chatviz moments \
  --input ../out/demo.json \
  --config ../stories/example-couple.json \
  --out-dir ../out/demo-moments
```

### 3. 启动本地桌面可视化工作台

- macOS：双击 `打开可视化界面.command`
- Windows：双击 `打开可视化界面.bat`
- 命令行：`cd chatviz && PYTHONPATH=src .venv/bin/python -m chatviz gui`

## 输入数据格式

支持 `chatviz/v1` JSON 或通用 CSV，字段极简：

```json
{
  "schema": "chatviz/v1",
  "tz": "Asia/Shanghai",
  "me": "我",
  "them": "你",
  "messages": [
    {"ts": 1772323200, "sender": "me", "kind": "text", "text": "早安", "duration": 0},
    {"ts": 1772323215, "sender": "them", "kind": "sticker", "text": "", "duration": 0}
  ]
}
```

CSV 列名：`timestamp, sender, kind, text, duration`（`sender` 取 `me` / `them`，`kind` 取 `text` / `sticker` / `image` / `voice` / `call` / `system` / `recall`）。详细配置项见 [使用说明.md](使用说明.md)。

## 隐私与离线保障

- 报告侧源码（`chatviz/src/chatviz/`）**零网络模块、零 `subprocess`**，由 [test_offline.py](chatviz/tests/test_offline.py) 通过 AST 静态扫描持续守护。
- 生成的 `.context.json`、PNG 与单文件 HTML **仅含聚合统计数字与脱敏后的少量关键词，绝不写入原始聊天正文**。
- 分享模式（`moments` / `html --share`）在写入图片和 HTML 源码前即完成关键词 `■` 打码与日期隐藏（只写到月），查看源代码也无法还原隐私词。

## 运行测试

```bash
cd chatviz && PYTHONPATH=src .venv/bin/python -m unittest discover -s tests
```
