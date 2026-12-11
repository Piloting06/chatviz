#!/bin/bash
# 双击打开 ChatViz 本地可视化工作台（100% 离线桌面窗口，无需手改 JSON 或敲命令）

cd "$(dirname "$0")" || exit 1

PY="chatviz/.venv/bin/python"
if [ ! -x "$PY" ]; then
  echo "第一次运行：正在安装依赖（一两分钟）…"
  if command -v uv >/dev/null 2>&1; then
    (cd chatviz && uv sync --quiet) || exit 1
  else
    echo "没有找到 uv。先装它：curl -LsSf https://astral.sh/uv/install.sh | sh"
    read -r -p "按回车关闭窗口…" _
    exit 1
  fi
fi

PYTHONPATH=chatviz/src "$PY" -m chatviz gui --out-dir "$PWD/out"
