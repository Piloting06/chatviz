#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ChatViz 纯本地聊天文件批量合并小助手（零联网 · 零第三方依赖 · 透明开源）
==========================================================================
用途：
  如果你在微信里分多次「合并转发」保存了好多段 .txt，或者手头有一堆按月份
  导出的 .html / .csv / .txt / .json 聊天记录，运行本脚本可一键把整个文件夹
  合并、按时间排序、自动去重，生成一份标准「chatviz-已合并.json」，直接拖进
  ChatViz 网页即可生成整年纪念册。

安全承诺：
  1. 仅使用 Python 内置标准库，全程不联网（不含任何网络请求模块）。
  2. 绝不读取微信进程内存，绝不触碰或解密微信本地加密数据库。
  3. 只读取你主动指定文件夹里的文本 / HTML / CSV / JSON 文件。

用法：
  python3 chatviz-本地合并小助手.py 聊天文件夹路径 [--me 你的昵称]
  （不传路径时，会交互提示你直接把文件夹拖进终端窗口后回车）
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import html as html_lib
import json
import re
import sys
from pathlib import Path
from typing import Any


SUPPORTED_EXTS = {".txt", ".html", ".htm", ".csv", ".json"}
ME_ALIASES = {"我", "me", "self", "1", "true", "是", "自己"}

DATE_HEADER_RE = re.compile(
    r"^[—\-=\s]*(\d{4})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?(?:\s*星期[一二三四五六日天])?[—\-=\s]*$"
)
SENDER_FULL_RE = re.compile(
    r"^([^:：\n]{1,32}?)\s+(\d{4})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$"
)
SENDER_TIME_RE = re.compile(
    r"^([^:：\n]{1,32}?)\s+(?:(凌晨|早上|上午|中午|下午|傍晚|晚上)\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$"
)
QQ_HEADER_RE = re.compile(
    r"^(\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)\s+(.+?)\s*$"
)
LINE_TXT_RE = re.compile(
    r"^\[?(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}[ T]\d{1,2}:\d{2}(?::\d{2})?)\]?\s*([^:：\n]{1,40})[:：]\s*(.+)$"
)
CALL_DUR_RE = re.compile(r"(?:通话时长|语音通话|视频通话)[^\d]{0,8}(\d{1,2}):(\d{2})(?::(\d{2}))?")


def to_ts(year: int, month: int, day: int, hour: int, minute: int, sec: int = 0) -> int:
    try:
        return int(dt.datetime(year, month, day, hour, minute, sec).timestamp())
    except ValueError:
        return 0


def parse_dt_str(raw: str) -> int:
    s = raw.strip().replace("/", "-").replace(".", "-").replace("T", " ")
    if re.fullmatch(r"\d{10}", s):
        return int(s)
    if re.fullmatch(r"\d{13}", s):
        return int(s) // 1000
    m = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?", s)
    if not m:
        return 0
    return to_ts(
        int(m.group(1)),
        int(m.group(2)),
        int(m.group(3)),
        int(m.group(4)),
        int(m.group(5)),
        int(m.group(6) or 0),
    )


def infer_kind_and_dur(text: str, raw_kind: str = "") -> tuple[str, int]:
    rk = raw_kind.strip().lower()
    if rk in {"text", "sticker", "image", "voice", "call", "recall", "system"}:
        dur = 0
        if rk == "call":
            dur = parse_call_dur(text)
        return rk, dur
    t = text.strip()
    if any(k in t for k in ("[动画表情]", "[表情]", "[表情包]")):
        return "sticker", 0
    if "[图片]" in t:
        return "image", 0
    if "[语音]" in t:
        return "voice", 0
    if "撤回了一条消息" in t:
        return "recall", 0
    if "拍了拍" in t:
        return "system", 0
    dur = parse_call_dur(t)
    if dur > 0 or "通话时长" in t:
        return "call", dur
    return "text", 0


def parse_call_dur(text: str) -> int:
    m = CALL_DUR_RE.search(text)
    if not m:
        return 0
    a, b, c = int(m.group(1)), int(m.group(2)), int(m.group(3) or -1)
    return a * 3600 + b * 60 + c if c >= 0 else a * 60 + b


def parse_json_file(raw: str) -> list[dict[str, Any]]:
    data = json.loads(raw)
    arr = data if isinstance(data, list) else data.get("messages", [])
    out: list[dict[str, Any]] = []
    for item in arr:
        if not isinstance(item, dict):
            continue
        ts = item.get("ts") or item.get("timestamp") or item.get("time")
        ts_int = int(ts) if isinstance(ts, (int, float)) else parse_dt_str(str(ts or ""))
        if ts_int > 10**12:
            ts_int //= 1000
        if ts_int <= 0:
            continue
        who = str(item.get("sender") or item.get("from") or "").strip()
        text = str(item.get("text") or item.get("content") or "").strip()
        kind, dur = infer_kind_and_dur(text, str(item.get("kind") or ""))
        dur = int(item.get("duration") or dur or 0)
        out.append({"ts": ts_int, "who": who, "kind": kind, "text": text, "duration": dur})
    return out


def parse_csv_file(raw: str) -> list[dict[str, Any]]:
    reader = csv.DictReader(raw.splitlines())
    out: list[dict[str, Any]] = []
    for row in reader:
        low = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
        ts_raw = low.get("ts") or low.get("time") or low.get("strtime") or low.get("时间") or low.get("日期") or ""
        ts_int = parse_dt_str(ts_raw)
        if ts_int <= 0:
            continue
        who = low.get("sender") or low.get("issender") or low.get("发送方") or low.get("发送者") or ""
        text = low.get("text") or low.get("strcontent") or low.get("content") or low.get("内容") or ""
        kind, dur = infer_kind_and_dur(text, low.get("kind") or low.get("type") or low.get("类型") or "")
        dur_str = low.get("duration") or low.get("时长") or ""
        if dur_str.isdigit():
            dur = int(dur_str)
        out.append({"ts": ts_int, "who": who, "kind": kind, "text": text, "duration": dur})
    return out


def strip_html_to_lines(raw: str) -> list[str]:
    cleaned = re.sub(r"<(script|style|noscript)[^>]*>[\s\S]*?</\1>", "", raw, flags=re.I)
    cleaned = re.sub(r"<(br|hr)\s*/?>", "\n", cleaned, flags=re.I)
    cleaned = re.sub(r"</(div|p|li|tr|h[1-6]|section|article|header|footer|dd|dt)>", "\n", cleaned, flags=re.I)
    cleaned = re.sub(r"</(td|th)>", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"<[^>]+>", "", cleaned)
    cleaned = html_lib.unescape(cleaned)
    return [line.strip() for line in cleaned.splitlines() if line.strip()]


def parse_text_lines(lines: list[str]) -> list[dict[str, Any]]:
    # 1) 单行时间戳格式
    single_out: list[dict[str, Any]] = []
    for line in lines:
        m = LINE_TXT_RE.match(line)
        if not m:
            continue
        ts_int = parse_dt_str(m.group(1))
        if ts_int > 0:
            kind, dur = infer_kind_and_dur(m.group(3))
            single_out.append({"ts": ts_int, "who": m.group(2).strip(), "kind": kind, "text": m.group(3).strip(), "duration": dur})
    if len(single_out) >= 2:
        return single_out

    # 2) 微信合并转发 / QQ 多行格式
    today = dt.date.today()
    cur_date = (today.year, today.month, today.day)
    out: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None

    def flush() -> None:
        nonlocal cur
        if cur and cur["lines"]:
            text = "\n".join(cur["lines"]).strip()
            kind, dur = infer_kind_and_dur(text)
            out.append({"ts": cur["ts"], "who": cur["who"], "kind": kind, "text": text, "duration": dur})
        cur = None

    for line in lines:
        if re.fullmatch(r"[—\-=]{4,}", line) or line.endswith("的聊天记录"):
            continue
        dm = DATE_HEADER_RE.match(line)
        if dm:
            flush()
            cur_date = (int(dm.group(1)), int(dm.group(2)), int(dm.group(3)))
            continue
        sf = SENDER_FULL_RE.match(line)
        if sf:
            flush()
            y, mo, d = int(sf.group(2)), int(sf.group(3)), int(sf.group(4))
            cur_date = (y, mo, d)
            cur = {"ts": to_ts(y, mo, d, int(sf.group(5)), int(sf.group(6)), int(sf.group(7) or 0)), "who": sf.group(1).strip(), "lines": []}
            continue
        qq = QQ_HEADER_RE.match(line)
        if qq:
            flush()
            ts_int = parse_dt_str(qq.group(1))
            if ts_int > 0:
                who = re.sub(r"\(\d+\)$", "", qq.group(2).strip()).strip()
                cur = {"ts": ts_int, "who": who, "lines": []}
                continue
        st = SENDER_TIME_RE.match(line)
        if st:
            flush()
            period, h, mi, s = st.group(2), int(st.group(3)), int(st.group(4)), int(st.group(5) or 0)
            if period in {"下午", "晚上", "傍晚"} and h < 12:
                h += 12
            elif period in {"上午", "凌晨", "早上"} and h == 12:
                h = 0
            cur = {"ts": to_ts(cur_date[0], cur_date[1], cur_date[2], h, mi, s), "who": st.group(1).strip(), "lines": []}
            continue
        if cur is not None:
            cur["lines"].append(line)
    flush()
    return out


def parse_any_file(path: Path) -> list[dict[str, Any]]:
    raw = path.read_text(encoding="utf-8", errors="ignore").lstrip("\ufeff")
    ext = path.suffix.lower()
    if ext == ".json":
        return parse_json_file(raw)
    if ext == ".csv":
        return parse_csv_file(raw)
    if ext in {".html", ".htm"}:
        return parse_text_lines(strip_html_to_lines(raw))
    return parse_text_lines([ln.strip() for ln in raw.splitlines() if ln.strip()])


def main() -> int:
    parser = argparse.ArgumentParser(description="ChatViz 纯本地聊天文件批量合并小助手（零联网）")
    parser.add_argument("folder", nargs="?", help="存放已导出聊天文件（.txt/.html/.csv/.json）的文件夹路径")
    parser.add_argument("--me", default="", help="可选：你自己在聊天记录里的昵称（用来区分「我」和「对方」）")
    parser.add_argument("--out", default="", help="可选：输出 JSON 路径（默认保存在目标文件夹旁）")
    args = parser.parse_args()

    folder_raw = args.folder
    if not folder_raw:
        folder_raw = input("请把存放聊天文件的文件夹拖进来，然后按回车：").strip().strip("'\"")
    folder = Path(folder_raw).expanduser().resolve()
    if not folder.exists() or not folder.is_dir():
        print(f"找不到文件夹：{folder}")
        return 1

    files = sorted(p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS)
    if not files:
        print(f"文件夹里没有找到 .txt / .html / .csv / .json 文件：{folder}")
        return 1

    raw_items: list[dict[str, Any]] = []
    ok_files = 0
    for fp in files:
        try:
            got = parse_any_file(fp)
            if got:
                raw_items.extend(got)
                ok_files += 1
                print(f"  ✓ 已读取 {fp.name}（{len(got)} 条）")
        except Exception as exc:
            print(f"  - 跳过 {fp.name}（{exc}）")

    if not raw_items:
        print("没有解析出有效聊天记录，请确认文件包含日期、发送者与内容。")
        return 1

    distinct_senders: list[str] = []
    for it in raw_items:
        w = it["who"]
        if w and w not in distinct_senders:
            distinct_senders.append(w)

    me_name = args.me.strip()
    if not me_name:
        for s in distinct_senders:
            if s.lower() in ME_ALIASES or s in ME_ALIASES:
                me_name = s
                break
        if not me_name and distinct_senders:
            me_name = distinct_senders[0]

    them_name = next((s for s in distinct_senders if s != me_name), "对方")

    seen: set[tuple[Any, ...]] = set()
    merged: list[dict[str, Any]] = []
    deduped = 0
    for it in raw_items:
        sender = "me" if (it["who"] == me_name or it["who"].lower() in ME_ALIASES) else "them"
        key = (it["ts"], sender, it["kind"], it["text"], it["duration"])
        if key in seen:
            deduped += 1
            continue
        seen.add(key)
        merged.append({
            "ts": it["ts"],
            "sender": sender,
            "kind": it["kind"],
            "text": it["text"],
            "duration": it["duration"],
        })

    merged.sort(key=lambda x: x["ts"])
    out_path = Path(args.out).expanduser().resolve() if args.out else folder.parent / "chatviz-已合并.json"
    payload = {
        "schema": "chatviz/v1",
        "title": f"{folder.name}（合并）",
        "me": me_name or "我",
        "them": them_name or "对方",
        "messages": merged,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n完成！共合并 {ok_files} 个文件 → {len(merged)} 条消息（自动去重 {deduped} 条）。")
    print(f"生成文件：{out_path}")
    print("现在把这个 JSON 文件直接拖进 https://mine.hyfnoir.click/chatviz/ 即可生成纪念册！")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
