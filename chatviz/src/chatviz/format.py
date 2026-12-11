"""数字和文字的格式化：秒数、时长、日期，以及给中文排版的折行。"""
from __future__ import annotations

import re
import unicodedata


def fmt_int(n) -> str:
    return f"{int(n):,}"


def fmt_seconds(seconds: float) -> str:
    """不到 1 秒 / 5 秒 / 54 秒 / 3 分钟 / 2.5 小时。"""
    if seconds < 1:
        return "不到 1 秒"
    if seconds < 60:
        return f"{seconds:.0f} 秒"
    if seconds < 3600:
        return f"{seconds / 60:.0f} 分钟"
    return _hours(seconds / 3600)


def within(seconds: float) -> str:
    """「在 5 秒内」「在不到 1 秒内」，直接接在句子后面，省得「在」和「不到」之间多出一个空格。"""
    return "在不到 1 秒内" if seconds < 1 else f"在 {fmt_seconds(seconds)}内"


def fmt_minutes(minutes: float) -> str:
    if minutes < 60:
        return f"{minutes:.0f} 分钟"
    return _hours(minutes / 60)


def _hours(hours: float) -> str:
    text = f"{hours:.1f}"
    return text.rstrip("0").rstrip(".") + " 小时"


def fmt_date(ts) -> str:
    """9.28 这种写法。"""
    return f"{ts.month}.{ts.day}"


def fmt_long_date(ts) -> str:
    """2026.9.28"""
    return f"{ts.year}.{ts.month}.{ts.day}"


def fmt_clock(ts) -> str:
    return ts.strftime("%H:%M")


_FULL = frozenset("■□▪▫◆◇○●★☆")     # 这些符号在汉字字体里占一个字宽（打码用的 ■ 就在其中）


def _width(ch: str) -> float:
    return 1.0 if unicodedata.east_asian_width(ch) in ("W", "F") or ch in _FULL else 0.55


def text_width(text: str, size: float) -> float:
    """一段字大概有多宽（英寸）：汉字一个字宽，拉丁字符窄一些。摆放文字的位置时用。"""
    return sum(_width(ch) for ch in text) * size / 72


_TOKEN = re.compile(r"[A-Za-z0-9][A-Za-z0-9,.:%'\-]*|\s+|.", re.S)   # 数字、英文单词整体算一段
_NO_START = "，。、；：？！”’」『）〕】…—"       # 不能出现在行首
_NO_END = "“‘「『（〔【"                        # 不能出现在行尾


def wrap_cjk(text: str, capacity: float, first_capacity: float | None = None) -> list:
    """按显示宽度折行：汉字算 1，拉丁字符算 0.55。capacity 是一行能放多少个「汉字宽」。

    遵守两条排版规矩：数字和英文单词不拆开（「15,970」不会被拆成两行）；
    句号、顿号、右引号不领行，左引号不留在行尾。文本里的换行符照着换。
    """
    limit = first_capacity if first_capacity is not None else capacity
    lines, line, used = [], "", 0.0
    for part in text.split("\n"):
        for token in _TOKEN.findall(part):
            w = sum(_width(ch) for ch in token)
            if used + w > limit and line:
                if token[0] in _NO_START:               # 句读跟着上一行，宁可挤一点
                    line, used = line + token, used + w
                    continue
                carried = ""
                if line[-1] in _NO_END:                 # 左引号带到下一行去
                    carried, line = line[-1], line[:-1]
                lines.append(line.rstrip())
                line, used, limit = carried, (_width(carried) if carried else 0.0), capacity
                if token.isspace():
                    continue                            # 行首不留空格
            line += token
            used += w
        lines.append(line.rstrip())
        line, used, limit = "", 0.0, capacity
    return lines
