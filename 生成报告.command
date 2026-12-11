#!/bin/bash
# 双击运行：生成聊天纪念日报告，生成后自动打开。
#
#   双击它                     → 竖版长图 + 每一节单独一张卡（自己看的版本，不打码）
#   带上 --moments             → 朋友圈六图（自动打码、只写到月）
#   带上 --html                → 单文件离线交互式 HTML 报告
#   ./生成报告.command "联系人" stories/example-couple.json out/report.png
#   ./生成报告.command --list   看看本地有哪些联系人可以选
#
# 如需在本地固定默认联系人而不提交到 Git，新建 .chatviz.local 写入 CONTACT="xxx" 和 STORY="stories/xxx.json"。

cd "$(dirname "$0")" || exit 1

CONTACT=""
STORY="stories/example-couple.json"
OUT="out/report.png"
CARDS="out/cards"
MOMENTS="out/moments"
HTML_OUT="out/report.html"

# 读取本机私用覆盖（.chatviz.local 已在 .gitignore 中忽略）
[ -f ".chatviz.local" ] && . "./.chatviz.local"

MODE="report"
if [ "$1" = "--list" ]; then
  LIST=1
elif [ "$1" = "--moments" ]; then
  MODE="moments"
  shift
  [ -n "$1" ] && CONTACT="$1"
  [ -n "$2" ] && STORY="$2"
elif [ "$1" = "--html" ]; then
  MODE="html"
  shift
  [ -n "$1" ] && CONTACT="$1"
  [ -n "$2" ] && STORY="$2"
else
  [ -n "$1" ] && CONTACT="$1"
  [ -n "$2" ] && STORY="$2"
  [ -n "$3" ] && OUT="$3"
fi

finish() {
  echo
  if [ "$1" -eq 0 ]; then
    echo "✅ 完成。"
  else
    echo "❌ 没成功（退出码 $1）。"
  fi
  [ -z "$CHATVIZ_NO_WAIT" ] && read -r -p "按回车关闭窗口…" _
  exit "$1"
}

PY="chatviz/.venv/bin/python"
if [ ! -x "$PY" ]; then
  echo "第一次运行：正在安装依赖（一两分钟）…"
  if command -v uv >/dev/null 2>&1; then
    (cd chatviz && uv sync --quiet) || finish 1
  else
    echo "没有找到 uv。先装它：curl -LsSf https://astral.sh/uv/install.sh | sh"
    finish 1
  fi
fi

DB=$(PYTHONPATH=chatviz/src "$PY" -c 'from chatviz import store; print(store.latest_account() or "")')
if [ -z "$DB" ]; then
  echo "⚠️  未检测到本地聊天目录，将先生成示例数据并渲染演示报告。"
  INPUT="out/sample.json"
  PYTHONPATH=chatviz/src "$PY" -m chatviz sample --out "$INPUT" || finish 1
  CONTACT_ARGS=()
else
  if [ -n "$LIST" ]; then
    PYTHONPATH=chatviz/src "$PY" -m chatviz contacts --db "$DB"
    finish $?
  fi
  if [ -z "$CONTACT" ]; then
    PYTHONPATH=chatviz/src "$PY" -m chatviz contacts --db "$DB"
    echo
    read -r -p "请输入要生成报告的联系人备注名：" CONTACT
  fi
  INPUT="$DB"
  CONTACT_ARGS=(--contact "$CONTACT")
fi

if [ ! -f "$STORY" ]; then
  CONFIG=()
else
  CONFIG=(--config "$STORY")
fi

echo "数据：$INPUT"
[ -n "$CONTACT" ] && echo "联系人：$CONTACT"
echo
if [ "$MODE" = "moments" ]; then
  PYTHONPATH=chatviz/src "$PY" -m chatviz moments --input "$INPUT" "${CONTACT_ARGS[@]}" "${CONFIG[@]}" --out-dir "$MOMENTS"
  STATUS=$?
  if [ "$STATUS" -eq 0 ]; then
    echo "朋友圈六图：$MOMENTS/"
    [ -z "$CHATVIZ_NO_OPEN" ] && open "$MOMENTS/_preview.png"
  fi
elif [ "$MODE" = "html" ]; then
  PYTHONPATH=chatviz/src "$PY" -m chatviz html --input "$INPUT" "${CONTACT_ARGS[@]}" "${CONFIG[@]}" --out "$HTML_OUT"
  STATUS=$?
  if [ "$STATUS" -eq 0 ]; then
    echo "离线交互报告：$HTML_OUT"
    [ -z "$CHATVIZ_NO_OPEN" ] && open "$HTML_OUT"
  fi
else
  PYTHONPATH=chatviz/src "$PY" -m chatviz report --input "$INPUT" "${CONTACT_ARGS[@]}" "${CONFIG[@]}" \
    --out "$OUT" --context "${OUT%.*}.context.json" --cards "$CARDS"
  STATUS=$?
  if [ "$STATUS" -eq 0 ]; then
    echo "长图：$OUT"
    echo "分节的卡：$CARDS/"
    [ -z "$CHATVIZ_NO_OPEN" ] && open "$OUT"
  fi
fi
finish "$STATUS"
