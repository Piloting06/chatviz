"""配色、字体和通用样式：整张报告的质感都从这里来。"""
from __future__ import annotations

from contextlib import contextmanager
import logging

import matplotlib as mpl

mpl.use("Agg")             # 只存文件、不开窗口。固定用 Agg，存出来的像素尺寸才和「英寸 × dpi」严格对得上
                             # （窗口后端的 figure.dpi 不一定是 100，同样的尺寸会差一两个像素）
from matplotlib import font_manager
from matplotlib.colors import LinearSegmentedColormap

# 主题配色库：每种关系有对应的默认配色，也可以在设定里用 theme 或命令行 --theme 自由切换。
# 约定字段：accent/them 用 PINK*，me 用 BLUE*，高亮用 ORANGE*，热力图色阶用 HEATMAP。
THEMES = {
    "樱粉": {
        "PINK": "#D9647C", "PINK_MID": "#E89AAE", "PINK_LIGHT": "#F3C9D3", "PINK_PALE": "#FBE9ED",
        "BLUE": "#5B8FD9", "BLUE_LIGHT": "#C7DBF5", "BLUE_PALE": "#E9F1FC",
        "ORANGE": "#E39B3D", "ORANGE_LIGHT": "#F6DDAE",
        "INK": "#333333", "MUTED": "#9B9B9B", "FAINT": "#CFCFCF",
        "RULE": "#E4E1DC", "PAPER": "#FDFCFB", "BLANK": "#F1EFEC", "OTHER": "#D9D6D1",
        "NICK_COLORS": ["#D9647C", "#5B8FD9", "#E39B3D", "#B49BD8", "#9FC7A2", "#8FB0E8"],
        "HEATMAP": ["#FBE9ED", "#F2B3C2", "#E27C96", "#C5446B", "#8C1C42"],
        "names": {"them": "粉色", "me": "蓝色", "highlight": "橙色"},
    },
    "青墨": {
        "PINK": "#3E8C7D", "PINK_MID": "#74B4A7", "PINK_LIGHT": "#BCDCD4", "PINK_PALE": "#E8F3F0",
        "BLUE": "#4B6E99", "BLUE_LIGHT": "#BDD0E6", "BLUE_PALE": "#EAF0F7",
        "ORANGE": "#D4883A", "ORANGE_LIGHT": "#F2D4B0",
        "INK": "#2B3030", "MUTED": "#8E9492", "FAINT": "#C9CECC",
        "RULE": "#E3E1DA", "PAPER": "#FCFAF6", "BLANK": "#EFECE6", "OTHER": "#D5D3CC",
        "NICK_COLORS": ["#3E8C7D", "#4B6E99", "#D4883A", "#8B7BB8", "#7AA874", "#7C9BBF"],
        "HEATMAP": ["#E8F3F0", "#B5DBD2", "#6EB3A5", "#3C8879", "#1E564C"],
        "names": {"them": "青色", "me": "蓝色", "highlight": "橙色"},
    },
    "暖茶": {
        "PINK": "#C96F4B", "PINK_MID": "#DF9D81", "PINK_LIGHT": "#F0CBB9", "PINK_PALE": "#FAF0EB",
        "BLUE": "#5E7EA3", "BLUE_LIGHT": "#C2D2E4", "BLUE_PALE": "#EDF2F8",
        "ORANGE": "#B64E38", "ORANGE_LIGHT": "#ECC3B8",
        "INK": "#362D27", "MUTED": "#978A81", "FAINT": "#D1C7BF",
        "RULE": "#E7DFD6", "PAPER": "#FDFBF7", "BLANK": "#F3EEE7", "OTHER": "#DBD3CA",
        "NICK_COLORS": ["#C96F4B", "#5E7EA3", "#B64E38", "#9B86B8", "#88A882", "#D69E54"],
        "HEATMAP": ["#FAF0EB", "#F0C9B5", "#DC9673", "#BE643F", "#87381B"],
        "names": {"them": "暖橘色", "me": "蓝灰色", "highlight": "赤红色"},
    },
    "靛蓝": {
        "PINK": "#4C6B9E", "PINK_MID": "#829CC7", "PINK_LIGHT": "#C2D1EA", "PINK_PALE": "#EDF2FA",
        "BLUE": "#2F8583", "BLUE_LIGHT": "#B3D9D7", "BLUE_PALE": "#E8F5F4",
        "ORANGE": "#D9822B", "ORANGE_LIGHT": "#F4D3AE",
        "INK": "#272E3B", "MUTED": "#8B93A3", "FAINT": "#C8CED9",
        "RULE": "#E2E6EE", "PAPER": "#FCFCFD", "BLANK": "#F0F2F6", "OTHER": "#D4D8E1",
        "NICK_COLORS": ["#4C6B9E", "#2F8583", "#D9822B", "#8879B8", "#6C9E7D", "#7899C8"],
        "HEATMAP": ["#EDF2FA", "#C4D4EE", "#87A3D3", "#4F71AB", "#284475"],
        "names": {"them": "靛蓝色", "me": "青绿色", "highlight": "橙色"},
    },
}

_THEME_ALIASES = {
    "rose": "樱粉", "pink": "樱粉", "默认": "樱粉",
    "celadon": "青墨", "ink": "青墨", "素笺": "青墨", "青绿": "青墨",
    "amber": "暖茶", "warm": "暖茶", "茶褐": "暖茶",
    "slate": "靛蓝", "navy": "靛蓝", "商务": "靛蓝", "蓝灰": "靛蓝",
}

RELATION_DEFAULT_THEME = {
    "情侣": "樱粉",
    "朋友": "青墨",
    "家人": "暖茶",
    "同事": "靛蓝",
    "自定义": "青墨",
}

_PALETTE_KEYS = (
    "PINK", "PINK_MID", "PINK_LIGHT", "PINK_PALE",
    "BLUE", "BLUE_LIGHT", "BLUE_PALE",
    "ORANGE", "ORANGE_LIGHT",
    "INK", "MUTED", "FAINT", "RULE", "PAPER", "BLANK", "OTHER", "NICK_COLORS",
)

ACTIVE_THEME = "樱粉"

# 两个人的颜色默认是樱粉主题：粉色是你，蓝色是我（会被 use_theme 动态切换）
PINK = "#D9647C"          # 你
PINK_MID = "#E89AAE"
PINK_LIGHT = "#F3C9D3"
PINK_PALE = "#FBE9ED"
BLUE = "#5B8FD9"          # 我
BLUE_LIGHT = "#C7DBF5"
BLUE_PALE = "#E9F1FC"
ORANGE = "#E39B3D"        # 用来点出「特别的那个」
ORANGE_LIGHT = "#F6DDAE"
INK = "#333333"
MUTED = "#9B9B9B"
FAINT = "#CFCFCF"
RULE = "#E4E1DC"          # 细线
PAPER = "#FDFCFB"         # 纸白
BLANK = "#F1EFEC"         # 热力图里没有消息的日子

# 称呼演化图里各种叫法的颜色（从用得最多的开始排），最后一个是「其他」
NICK_COLORS = [PINK, BLUE, ORANGE, "#B49BD8", "#9FC7A2", "#8FB0E8"]
OTHER = "#D9D6D1"


def resolve_theme(name: str | None, relation_key: str = "情侣") -> str:
    """按名字找主题；留空时按关系自动选默认主题，不认识的名字给出明确提示。"""
    if not name or not str(name).strip():
        return RELATION_DEFAULT_THEME.get(relation_key, "樱粉")
    raw = str(name).strip()
    if raw in THEMES:
        return raw
    alias = _THEME_ALIASES.get(raw.lower())
    if alias:
        return alias
    choices = " / ".join(THEMES)
    raise ValueError(f"不认识的主题「{raw}」，可选：{choices}")


def theme_names(name: str | None = None) -> dict:
    """返回这个主题里「对方/我/高亮」对应的中文颜色词，让文案与配色一致。"""
    key = resolve_theme(name) if name else ACTIVE_THEME
    return dict(THEMES[key]["names"])


def heatmap_cmap(name: str | None = None) -> LinearSegmentedColormap:
    """当前主题（或指定主题）的热力图色阶。"""
    key = resolve_theme(name) if name else ACTIVE_THEME
    return LinearSegmentedColormap.from_list(f"chatviz_{key}", THEMES[key]["HEATMAP"])


def _apply_palette(name: str) -> None:
    global ACTIVE_THEME
    spec = THEMES[name]
    g = globals()
    for k in _PALETTE_KEYS:
        val = spec[k]
        g[k] = list(val) if isinstance(val, list) else val
    ACTIVE_THEME = name


@contextmanager
def use_theme(name: str | None = None):
    """在渲染期间临时切换配色主题，退出时自动恢复原主题。"""
    prev = ACTIVE_THEME
    target = resolve_theme(name) if name else prev
    _apply_palette(target)
    try:
        yield target
    finally:
        _apply_palette(prev)

# 竖版长图的字号（磅）。画布 7.5 英寸宽、144dpi 时正好 1080 像素，1 磅 = 2 像素：
# 手机上原大看，小注 33 像素、刻度 27 像素，都读得清。
FS = {"title": 46,     # 标题
      "number": 56,   # 开头的大数字
      "hook": 20,     # 开头每个反差的一句话
      "headline": 27, # 每一节的大字结论
      "note": 16.5,   # 每一节图下面的小注
      "kicker": 15,   # 开头的日期行、每节的编号和名字
      "tick": 13.5,   # 坐标轴刻度
      "legend": 13.5, "small": 12.5, "foot": 12}

def sender_color(sender: str) -> str:
    return BLUE if sender == "me" else PINK


def sender_light(sender: str) -> str:
    return BLUE_LIGHT if sender == "me" else PINK_LIGHT


_SANS_LATIN = ["Avenir Next", "Helvetica Neue", "Helvetica", "Segoe UI"]
_SANS_CJK = ["PingFang SC", "Hiragino Sans GB", "Heiti SC", "Noto Sans CJK SC",
             "Source Han Sans SC", "Microsoft YaHei", "SimHei"]
_SERIF_LATIN = ["Iowan Old Style", "Charter", "Georgia", "Times New Roman"]
_SERIF_CJK = ["Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun"]


def _installed(names: list) -> list:
    known = {f.name for f in font_manager.fontManager.ttflist}
    return [n for n in names if n in known]


# 图表里的字：无衬线；标题和图注：衬线。拉丁字符和汉字各用各的字体，按顺序回退。
SANS = _installed(_SANS_LATIN) + _installed(_SANS_CJK) or ["DejaVu Sans"]
SERIF = _installed(_SERIF_LATIN) + _installed(_SERIF_CJK) or ["DejaVu Serif"]


def setup() -> None:
    # 回退字体偶尔缺某个字重，matplotlib 会为它打一行警告，不影响出图
    logging.getLogger("matplotlib.font_manager").setLevel(logging.ERROR)
    mpl.rcParams.update({
        "font.family": SANS,
        "axes.unicode_minus": False,
        "figure.facecolor": PAPER,
        "savefig.facecolor": PAPER,
        "axes.facecolor": PAPER,
        "text.color": INK,
        "axes.labelcolor": MUTED,
        "axes.edgecolor": RULE,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "axes.titlesize": 11,
        "axes.labelsize": 8.5,
        "xtick.labelsize": 8,
        "ytick.labelsize": 8,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.linewidth": 0.8,
        "legend.frameon": False,
        "legend.fontsize": 8.5,
    })


def tidy(ax, grid: str = "y") -> None:
    """去掉上、右边框，刻度不画短线，只留很淡的网格线。"""
    ax.tick_params(length=0)
    if grid:
        ax.grid(axis=grid, color=RULE, lw=0.7)
        ax.set_axisbelow(True)
