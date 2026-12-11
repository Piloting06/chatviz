"""竖版长图里每一张图的画法。axes 有多大就画多大；字号统一取 T.FS（手机上读得清的大小）。

横轴有日期的图一律用「第几格」当横坐标（0、1、2…），刻度文字另配，位置才好算。
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from matplotlib.colors import LinearSegmentedColormap, PowerNorm
from matplotlib.lines import Line2D
from matplotlib.patches import Patch, Rectangle
from matplotlib.ticker import FuncFormatter, MaxNLocator, NullLocator

from . import theme as T
from .analysis import month_label
from .format import fmt_int, fmt_seconds, text_width, within

FS = T.FS
ROSE = LinearSegmentedColormap.from_list("rose", ["#FBE9ED", "#F2B3C2", "#E27C96", "#C5446B", "#8C1C42"])
LATENCY_TICKS = [(5, "5秒"), (30, "30秒"), (300, "5分钟"), (1800, "30分钟"), (21600, "6小时")]
SHIFT_FLOOR = 0.05          # 用词变化图横轴的最小值：之前一次都没说过的词画在这里
THOUSANDS = FuncFormatter(lambda v, _: f"{v:,.0f}")


# ---------------------------------------------------------------
# 坐标轴
# ---------------------------------------------------------------

def day_axis(ax, days: pd.DatetimeIndex, fontsize: float = FS["tick"], sparse: bool = False) -> None:
    """横轴一天一格，刻度落在每个月的 1 号（窗口第一天也算一个）。sparse 只留两个刻度，给小图用。"""
    ax.set_xlim(-0.6, len(days) - 0.4)
    ticks, labels = [], []
    for i, day in enumerate(days):
        if i == 0:
            ticks.append(i)
            labels.append(month_label(day, None))
        elif day.day == 1:
            ticks.append(i)
            labels.append(month_label(day, days[0].year))
    if sparse and len(ticks) > 2:
        keep = min(range(1, len(ticks)), key=lambda k: abs(ticks[k] - len(days) * 0.62))
        ticks, labels = [ticks[0], ticks[keep]], [labels[0], labels[keep]]
    ax.set_xticks(ticks)
    ax.set_xticklabels(labels, fontsize=fontsize)


def week_axis(ax, week_starts: pd.DatetimeIndex, fontsize: float = FS["tick"]) -> None:
    """横轴一周一格，刻度落在每个月的第一周。"""
    ax.set_xlim(-0.6, len(week_starts) - 0.4)
    ticks, labels = [], []
    for i, week in enumerate(week_starts):
        firsts = [week + pd.Timedelta(days=k) for k in range(7) if (week + pd.Timedelta(days=k)).day == 1]
        if i == 0:
            ticks.append(i)
            labels.append(month_label(week, None))
        elif firsts:
            ticks.append(i)
            labels.append(month_label(firsts[0], week_starts[0].year))
    ax.set_xticks(ticks)
    ax.set_xticklabels(labels, fontsize=fontsize)


# ---------------------------------------------------------------
# 日历热力图
# ---------------------------------------------------------------

WEEK_GUTTER = 0.44          # 日历左边留给「一 四 日」的宽度（英寸）
MONTH_ROW = 0.42            # 格子上面放月份的那一行（英寸）
LEGEND_W = 2.0              # 右下角色阶图例的宽度（英寸），标注的文字不能伸进去


def calendar_notes(notes, days: pd.DatetimeIndex, cell: float) -> list:
    """日历上的标注各在第几列、指向第几行，文字排第几行（挨得太近的换一行）。"""
    week0 = days[0] - pd.Timedelta(days=days[0].weekday())
    inside = [n for n in notes if days[0] <= pd.Timestamp(n["date"]) <= days[-1]]
    out, last_x, row = [], -99.0, 0
    for note in sorted(inside, key=lambda n: pd.Timestamp(n["date"])):
        day = pd.Timestamp(note["date"])
        x = (day - week0).days // 7 + 0.5
        row = row + 1 if (x - last_x) * cell < 2.4 else 0       # 两句文字挨不到 2.4 英寸就分行
        last_x = x
        out.append((x, 6 - day.weekday(), row, note))
    return out


def calendar_height(rows: int, cell: float) -> float:
    """日历图的总高度（英寸）：上面一行月份，七行格子，下面是标注。"""
    return MONTH_ROW + cell * 7 + 0.52 + rows * 0.42 + 0.06


def _note_anchor(ha: str, at: float, width: float, limit: float) -> tuple:
    """一句标注从哪里起笔：(对齐方式, 锚点离左边多远, 引线从文字上边的几分处出发)。

    at 是它指的那一格的中心离左边的距离。文字右边会伸进图例的话改成右对齐、顶着图例；
    左边出界的话从边缘起笔。
    """
    edge = {"left": -0.05, "center": 0.0, "right": 0.05}[ha]     # 文字和格子中心错开一点，引线不压字
    reach = {"left": (0.0, width), "center": (width / 2, width / 2), "right": (width, 0.0)}[ha]
    if at + edge + reach[1] > limit:
        return "right", min(limit, at + 0.05), 1.0
    if at + edge - reach[0] < 0:
        return "left", max(0.0, at - 0.05), 0.0
    return ha, at + edge, {"left": 0.0, "right": 1.0}.get(ha, 0.5)


TEXT_H = FS["kicker"] * 1.37 / 72     # 一行标注有多高（英寸）


def _text_box(ha: str, tx: float, width: float) -> tuple:
    """一段文字占 [左, 右]：tx 是锚点，左对齐是左端，右对齐是右端，居中是中点。"""
    if ha == "left":
        return tx, tx + width
    if ha == "right":
        return tx - width, tx
    return tx - width / 2, tx + width / 2


def _crosses(x0, y0, x1, y1, box) -> bool:
    """线段 (x0, y0)→(x1, y1) 有没有穿过方框 (左, 右, 下, 上)。"""
    lo, hi, bottom, top = box
    floor, ceil = sorted((bottom, top))
    low, high = min(y0, y1), max(y0, y1)
    if high < floor or low > ceil:
        return False
    if y0 == y1:
        return max(x0, x1) >= lo and min(x0, x1) <= hi
    at = lambda y: x0 + (x1 - x0) * (y - y0) / (y1 - y0)
    left, right = sorted((at(max(floor, low)), at(min(ceil, high))))
    return right >= lo and left <= hi


def calendar(ax, per_day: pd.Series, marks=(), notes=(), cell: float = 0.34) -> None:
    """一格一天，颜色深浅是那天说了多少话。marks 描边，notes 带引线标在格子下面。

    cell 是一格的边长（英寸），格子永远是正方形：日历短的时候右边空着。月份写在格子上面，
    标注的引线就不会从月份上穿过去。
    """
    days = per_day.index
    week0 = days[0] - pd.Timedelta(days=days[0].weekday())
    n_weeks = (days[-1] - week0).days // 7 + 1
    w_in = ax.get_position().width * ax.figure.get_figwidth()      # 这块地方有多宽（英寸）
    X = lambda inches: (inches - WEEK_GUTTER) / cell                # 离左边几英寸 → 横坐标（单位：格）
    positive = per_day.to_numpy()[per_day.to_numpy() > 0]
    vmax = max(float(np.percentile(positive, 97)) if len(positive) else 1.0, 1.0)
    norm = PowerNorm(gamma=0.45, vmin=1, vmax=vmax)
    cmap = T.heatmap_cmap()
    marked = {pd.Timestamp(m) for m in marks}

    for day, n in per_day.items():
        x = (day - week0).days // 7
        y = 6 - day.weekday()
        patch = Rectangle((x + 0.07, y + 0.07), 0.86, 0.86,
                          facecolor=cmap(norm(n)) if n > 0 else T.BLANK, edgecolor="none")
        if day in marked:
            patch.set_edgecolor(T.INK)
            patch.set_linewidth(1.6)
        ax.add_patch(patch)

    placed = calendar_notes(notes, days, cell)
    rows = max((p[2] for p in placed), default=0) + 1
    ax.set_xlim(X(0.0), X(w_in))                       # 横竖都是一格 cell 英寸，格子才是正方形
    ax.set_ylim(-(calendar_height(rows, cell) - MONTH_ROW - 7 * cell) / cell, 7 + MONTH_ROW / cell)
    ax.axis("off")
    for y, label in ((6, "一"), (3, "四"), (0, "日")):
        ax.text(X(WEEK_GUTTER - 0.13), y + 0.5, label, ha="right", va="center", fontsize=FS["tick"],
                color=T.MUTED)
    last = None
    for day in days:                                   # 月份写在格子上面；挤在一起的只留一个
        if day != days[0] and day.day != 1:
            continue
        x = (day - week0).days // 7
        if last is not None and (x == last or (x - last) * cell < 0.6):
            continue
        last = x
        ax.text(X(WEEK_GUTTER + (x + (0.1 if day == days[0] else 0.5)) * cell), 7 + MONTH_ROW / 2 / cell,
                month_label(day, None if day == days[0] else days[0].year),
                ha="left" if day == days[0] else "center", va="center", fontsize=FS["tick"], color=T.MUTED)

    limit = w_in - LEGEND_W - 0.1                     # 标注的文字不能伸到右下角的图例里
    stack = []                                        # 上下挨着的几条标注里，上面各行文字占的地方
    for x, y, row, note in placed:
        label = note["label"]
        width = text_width(label, FS["kicker"]) + 0.1
        at = WEEK_GUTTER + x * cell + note.get("dx", 0.0)          # 那一格的中心离左边多远
        if row == 0:
            stack = []
        want = note.get("ha") or ("left" if at < w_in / 2 else "center")
        center = 0.69 + 0.42 * row                    # 文字中线在格子下沿之下多远（纵轴向下为正）
        choices = [_note_anchor(want, at, width, limit),
                   ("left", max([at - 0.05, *(b[1] for b in stack)]) + 0.25, 0.0),      # 挪到上面几行文字的右边
                   ("right", min([at + 0.05, *(b[0] for b in stack)]) - 0.25, 1.0)]     # 或者左边
        chosen = None
        for ha, tx, start in choices:                 # 引线不能穿过上面几行的文字
            lo, hi = _text_box(ha, tx, width)
            if lo < 0 or hi > limit:
                continue
            line = (lo + start * width, center - TEXT_H / 2, at, -(y + 0.04) * cell)
            if not any(_crosses(*line, box) for box in stack):
                chosen = ha, tx, start
                break
        ha, tx, start = chosen or _note_anchor(want, at, width, limit)
        lo, hi = _text_box(ha, tx, width)
        stack.append((lo, hi, center + TEXT_H / 2, center - TEXT_H / 2))
        # 引线从文字的上边出发，走到那一格的下沿
        ax.annotate(label, xy=(x, y + 0.04), xytext=(X(tx), -center / cell),
                    ha=ha, va="center", fontsize=FS["kicker"], color=T.INK,
                    arrowprops=dict(arrowstyle="-", color=T.MUTED, lw=0.8, shrinkA=3, shrinkB=1,
                                    relpos=(start, 1.0)))

    right = w_in                                                   # 色阶图例贴着右边
    ax.text(X(right), -0.69 / cell, "多", ha="right", va="center", fontsize=FS["small"], color=T.MUTED)
    for i, t in enumerate(np.linspace(0, 1, 5)):
        ax.add_patch(Rectangle((X(right - 0.48 - 0.225 * (5 - i)), -0.79 / cell), 0.19 / cell, 0.2 / cell,
                               facecolor=cmap(t), edgecolor="none"))
    ax.text(X(right - 0.48 - 0.225 * 5 - 0.06), -0.69 / cell, "少", ha="right", va="center",
            fontsize=FS["small"], color=T.MUTED)


# ---------------------------------------------------------------
# 每周通话
# ---------------------------------------------------------------

def weekly_calls(ax, minutes: pd.Series, highlights=()) -> None:
    """一周一根柱子，单位小时。highlights 是 [(第几周, 说明)]，橙色的柱子，上面写小时数。"""
    hours = minutes.to_numpy() / 60
    x = np.arange(len(hours))
    top = max(float(hours.max()), 1.0)
    marked = dict(highlights)
    ax.bar(x, hours, width=0.68, color=[T.ORANGE if i in marked else T.PINK_LIGHT for i in x],
           edgecolor="none", zorder=3)
    for i, h in enumerate(hours):
        if i in marked and h > 0:
            ax.text(i, h + top * 0.03, f"{h:.1f} 小时", ha="center", va="bottom", fontsize=FS["tick"], color=T.INK)
    ax.set_ylim(0, top * (1.62 if marked else 1.15))
    ax.yaxis.set_major_locator(MaxNLocator(3))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, _: f"{v:g}"))
    week_axis(ax, minutes.index)
    T.tidy(ax)
    near = len(highlights) > 1 and abs(highlights[0][0] - highlights[-1][0]) < 8
    for k, (i, label) in enumerate(highlights):        # 两根柱子挨得近时，说明文字一左一右错开
        tx = i + (4.0 if near and k % 2 else -4.0 if near else 0)
        ax.annotate(label, xy=(i, hours[i] + top * 0.2), xytext=(tx, top * (1.27 + 0.17 * k)),
                    ha="center", va="center", fontsize=FS["kicker"],
                    arrowprops=dict(arrowstyle="-", color=T.MUTED, lw=0.8, shrinkA=5, shrinkB=2))


# ---------------------------------------------------------------
# 晚安之后
# ---------------------------------------------------------------

NIGHT_FROM = 20             # 「一夜」的横轴从晚上 8 点画到早上 6 点
NIGHT_TICKS = ("晚上 8 点", "10 点", "半夜 0 点", "2 点", "4 点", "早上 6 点")
NIGHT_X = (-0.5, 10.9)      # 横轴的范围（小时），两头留出刻度文字的宽度


def goodnight(ax, nights: pd.DataFrame, them_label: str = "你", longest: int | None = None,
              highlight_label: str = "") -> None:
    """每个夜晚一行：圆点是这一夜第一次道「晚安」的时刻，后面的横线是又聊了多久。

    nights 一行一个夜晚（从上往下是从早到晚）：at（道晚安的时刻）、who（谁说的）、
    min（之后又聊了多少分钟）、lingered（是不是聊了半小时以上）。蓝色圆点是我说的，粉色是对方；
    聊了很久的横线是粉色，第 longest 行是橙色，旁边写 highlight_label。
    """
    n = len(nights)
    clock = lambda ts: (ts.hour - NIGHT_FROM) % 24 + ts.minute / 60      # 这一夜里过了几个小时
    start = nights["at"].map(clock).to_numpy()
    end = start + nights["min"].to_numpy() / 60
    y = np.arange(n)[::-1].astype(float)
    row_pt = ax.get_position().height * ax.figure.get_figheight() / max(n, 1) * 72     # 一行有多少磅
    lw = max(1.4, min(3.6, row_pt * 0.42))
    lingered = nights["lingered"].to_numpy(dtype=bool)
    for k in range(n):
        if end[k] - start[k] > 0.02:
            ax.plot([start[k], end[k]], [y[k], y[k]], lw=lw, solid_capstyle="round", zorder=3,
                    color=T.ORANGE if k == longest else T.PINK_MID if lingered[k] else T.FAINT)
    dot = dict(linewidths=0, s=max(2.6, min(5.6, row_pt * 0.66)) ** 2, zorder=4)
    mine = (nights["who"] == "me").to_numpy()
    ax.scatter(start[mine], y[mine], color=T.BLUE, **dot)
    ax.scatter(start[~mine], y[~mine], color=T.PINK, **dot)
    if longest is not None and highlight_label:
        # 写在线的左边；线开始得太早就写在线的右边；两头都放不下就不写
        width = text_width(highlight_label, FS["small"]) * 1.1
        hours = ax.get_position().width * ax.figure.get_figwidth() / (NIGHT_X[1] - NIGHT_X[0])   # 一小时多宽
        room = dict(va="center", fontsize=FS["small"], color=T.ORANGE, fontweight="bold", zorder=5)
        if (start[longest] - NIGHT_X[0]) * hours >= width + 0.2:
            ax.text(start[longest] - 0.2 / hours, y[longest], highlight_label, ha="right", **room)
        elif (NIGHT_X[1] - end[longest]) * hours >= width + 0.2:
            ax.text(end[longest] + 0.2 / hours, y[longest], highlight_label, **room)
    # 左边只标月份；挨得太近的月份（跨月的那两夜）并成一个
    ticks, labels = [], []
    for k, day in enumerate(nights["day"]):
        if k == 0 or day.month != nights["day"].iloc[k - 1].month:
            if not ticks or ticks[-1] - y[k] > 13.5 * 1.37 / row_pt * 1.1:
                ticks.append(y[k])
                labels.append(month_label(day, nights["day"].iloc[0].year))
            else:
                labels[-1] = month_label(day, nights["day"].iloc[0].year)
    ax.set_yticks(ticks)
    ax.set_yticklabels(labels, fontsize=FS["tick"])
    ax.set_xlim(*NIGHT_X)                             # 两头留的空当正好放下刻度文字
    ax.set_ylim(-0.7, n - 0.3)
    ax.set_xticks(range(0, 11, 2))
    ax.set_xticklabels(NIGHT_TICKS, fontsize=FS["tick"])
    ax.tick_params(axis="y", length=0)
    T.tidy(ax, grid="x")
    handles = [Line2D([], [], marker="o", ls="", ms=6.5, mfc=T.BLUE, mec=T.BLUE, label="我说的晚安"),
               Line2D([], [], marker="o", ls="", ms=6.5, mfc=T.PINK, mec=T.PINK, label=f"{them_label}说的晚安"),
               Line2D([], [], color=T.PINK_MID, lw=3, solid_capstyle="round", label="说完还在聊")]
    ax.legend(handles=handles, loc="lower left", bbox_to_anchor=(0.0, 1.0), ncol=3, frameon=False,
              fontsize=FS["legend"], handletextpad=0.15, columnspacing=1.1, borderaxespad=0.15, labelcolor=T.INK)


# ---------------------------------------------------------------
# 什么时候在聊
# ---------------------------------------------------------------

def clock_heat(ax, grid) -> None:
    """一行是一个星期几，一列是一个小时，颜色深浅是那一个小时说了多少话（占全部消息的比例）。"""
    share = grid / max(int(grid.sum()), 1)
    base_cmap = T.heatmap_cmap()
    cmap = base_cmap.with_extremes(bad=T.BLANK)         # 一条消息都没有的格子画成空的
    ax.imshow(np.ma.masked_equal(share, 0), aspect="auto", cmap=cmap, interpolation="nearest",
              norm=PowerNorm(gamma=0.5, vmin=0, vmax=max(float(share.max()), 1e-6)))
    ax.set_xticks(np.arange(-0.5, 24), minor=True)
    ax.set_yticks(np.arange(-0.5, 7), minor=True)
    ax.grid(which="minor", color=T.PAPER, lw=1.4)
    for spine in ax.spines.values():
        spine.set_visible(False)
    ax.set_yticks(range(7))
    ax.set_yticklabels(list("一二三四五六日"), fontsize=FS["tick"])
    ax.set_xticks(range(0, 24, 3))
    ax.set_xticklabels([f"{h} 点" for h in range(0, 24, 3)], fontsize=FS["tick"])
    ax.tick_params(which="both", length=0)
    for i, t in enumerate(np.linspace(0, 1, 5)):        # 右上角的色阶图例
        ax.add_patch(Rectangle((0.805 + 0.036 * i, 1.035), 0.03, 0.045, transform=ax.transAxes,
                               facecolor=base_cmap(t), edgecolor="none", clip_on=False))
    ax.text(0.795, 1.057, "少", transform=ax.transAxes, ha="right", va="center", fontsize=FS["small"],
            color=T.MUTED)
    ax.text(1.0, 1.057, "多", transform=ax.transAxes, ha="left", va="center", fontsize=FS["small"], color=T.MUTED)


# ---------------------------------------------------------------
# 每天说了多少 + 说法的变化
# ---------------------------------------------------------------

def daily_volume(ax, per_day: pd.Series, events=()) -> None:
    """每根竖条是一天；events 是 [(起止日, 标签)]，画成粉色竖带，标签竖着写在竖带上沿。"""
    values = per_day.to_numpy()
    top = max(float(values.max()), 1.0)
    n = len(values)
    ax.bar(np.arange(n), values, width=0.92, color=T.PINK_LIGHT, edgecolor="none", zorder=3)
    for (i, j), label in events:
        ax.axvspan(i - 0.5, j + 0.5, color=T.PINK, alpha=0.16, lw=0, zorder=2)
        # 文字转了 90 度之后才对齐：ha 说的是它落在竖带的哪一侧，va="bottom" 是从下往上写
        if j - i >= 4:
            at, side = (i + j) / 2, "center"
        elif j + 3 <= n:
            at, side = j + 0.8, "left"
        else:
            at, side = i - 0.8, "right"
        ax.text(at, top * 1.04, label, rotation=90, ha=side, va="bottom", fontsize=FS["kicker"],
                color=T.PINK, zorder=6)
    ax.set_ylim(0, top * 1.6)
    ax.yaxis.set_major_locator(MaxNLocator(3))
    ax.yaxis.set_major_formatter(THOUSANDS)
    day_axis(ax, per_day.index)
    T.tidy(ax)


def weekly_volume(ax, weekly: pd.Series) -> None:
    """一周一根柱子：那一周一共说了多少话。画在日历热力图的正下方，每一根对着上面的一列格子，
    所以不写横轴刻度。最高的那根在顶上写数字。
    """
    values = weekly.to_numpy()
    top = max(float(values.max()), 1.0)
    best = int(np.argmax(values))
    ax.bar(np.arange(len(values)), values, width=0.78, color=T.PINK, edgecolor="none", zorder=3)
    label = fmt_int(values[best])
    bar_in = ax.get_position().width * ax.figure.get_figwidth() / max(len(values), 1) * 0.78    # 一根柱子多宽（英寸）
    if text_width(label, FS["tick"]) * 1.1 <= bar_in - 0.1:      # 柱子够宽就写在里面（白字），不够就写在顶上
        ax.text(best, values[best] - top * 0.06, label, ha="center", va="top", fontsize=FS["tick"],
                fontweight="bold", color=T.PAPER, zorder=4)
        ax.set_ylim(0, top * 1.08)
    else:
        ax.text(best, values[best] + top * 0.06, label, ha="center", va="bottom", fontsize=FS["tick"],
                fontweight="bold", color=T.INK, zorder=4)
        ax.set_ylim(0, top * 1.3)
    ax.set_xlim(-0.5, len(values) - 0.5)
    ax.set_xticks([])
    ax.set_yticks([])
    for spine in ax.spines.values():
        spine.set_visible(False)


def word_shift(ax, items) -> None:
    """每个词在分界日前后各说了多频繁：空心圆是之前，实心圆是之后，中间连一条线。

    横轴取对数（「宝宝」之后每 5 条消息就出现一次，之前一千条都轮不到一次）。
    粉色是之后说得更多，蓝色是更少；左边是词和原始次数，右边是倍数。
    """
    before = [max(it["rate_before"], SHIFT_FLOOR) for it in items]
    after = [max(it["rate_after"], SHIFT_FLOOR) for it in items]
    y = np.arange(len(items))[::-1]
    ax.set_xscale("log")
    ax.set_xlim(SHIFT_FLOOR / 2.2, max(*after, *before, 1.0) * 16)
    ax.set_ylim(-0.6, len(items) - 0.4)
    left = ax.get_yaxis_transform()
    for yi, b, a, it in zip(y, before, after, items):
        rising = it["ratio"] >= 1
        color = T.PINK if rising else T.BLUE
        fold = it["ratio"] if rising else 1 / it["ratio"]
        ax.plot([b, a], [yi, yi], color=color, lw=1.8, zorder=2, solid_capstyle="round")
        ax.plot(b, yi, "o", ms=8, mfc=T.PAPER, mec=T.INK, mew=1.3, zorder=3)
        ax.plot(a, yi, "o", ms=10.5, mfc=color, mec=color, zorder=4)
        label = f"×{fold:.0f}" if fold >= 10 else f"×{fold:.1f}"
        if not rising:
            label = "÷" + label[1:]
        ax.text(max(a, b) * 1.45, yi, label, va="center", ha="left", fontsize=15, color=color,
                fontweight="bold")                        # 变少的词实心圆在左边，标签跟在最右边的点后面
        ax.text(-0.03, yi + 0.17, f"「{it['word']}」", transform=left, ha="right", va="center",
                fontsize=17, color=T.INK)
        ax.text(-0.03, yi - 0.22, f"{fmt_int(it['before'])} → {fmt_int(it['after'])} 次", transform=left,
                ha="right", va="center", fontsize=FS["small"], color=T.MUTED)
    ticks = [t for t in (0.1, 1, 10, 100, 1000) if ax.get_xlim()[0] < t < ax.get_xlim()[1]]
    ax.set_xticks(ticks)
    ax.set_xticklabels([f"{t:g}" for t in ticks], fontsize=FS["tick"])
    ax.set_yticks([])
    ax.xaxis.set_minor_locator(NullLocator())
    ax.tick_params(length=0)
    ax.xaxis.grid(True, color=T.RULE, lw=0.8)
    ax.set_axisbelow(True)
    for spine in ax.spines.values():
        spine.set_visible(False)
    handles = [Line2D([], [], marker="o", ls="", ms=9, mfc=T.INK, mec=T.INK, label="之后"),
               Line2D([], [], marker="o", ls="", ms=8, mfc=T.PAPER, mec=T.INK, mew=1.3, label="之前")]
    ax.legend(handles=handles, loc="lower right", bbox_to_anchor=(1.0, 1.0), ncol=2, frameon=False,
              fontsize=FS["legend"], handletextpad=0.2, columnspacing=0.9, borderaxespad=0.15, labelcolor=T.INK)


# ---------------------------------------------------------------
# 回复速度
# ---------------------------------------------------------------

def latency_cdf(ax, latencies: dict, them_label: str = "你") -> None:
    """收到对方消息后，隔了多久才回：两条累积曲线（阶梯状），虚线指出一半的回复用时。"""
    ax.set_xscale("log")
    ax.set_xlim(1, 6 * 3600)
    ax.set_ylim(0, 104)
    medians = {}
    for who, color in (("me", T.BLUE), ("them", T.PINK)):
        raw = np.sort(latencies[who])
        if not len(raw):
            continue
        s = np.maximum(raw, 1)                         # 同一秒里回的也算 1 秒，对数轴上才画得出来
        y = np.arange(1, len(s) + 1) / len(s) * 100
        ax.fill_between(s, 0, y, step="post", color=color, alpha=0.10, lw=0)
        ax.step(s, y, where="post", color=color, lw=2.2, zorder=3, solid_capstyle="round")
        medians[who] = float(np.median(raw))
        ax.plot([1, medians[who], medians[who]], [50, 50, 0], color=color, lw=1.0, ls=(0, (3, 3)), zorder=4)
    me, them = medians.get("me"), medians.get("them")
    if me is not None and them is not None and max(me, them) < 1.5 * max(min(me, them), 1):
        ax.text(max(me, them) * 1.14, 3, f"我们都有一半{within(max(me, them))}", fontsize=15,
                color=T.INK, ha="left", va="bottom")
    else:
        # 说明文字写在竖虚线的脚下：那里只有淡淡的填充色，不会压到曲线
        if me is not None:
            ax.text(me * 1.14, 12.5, f"我有一半{within(me)}", fontsize=15, color=T.BLUE,
                    ha="left", va="bottom")
        if them is not None:
            ax.text(them * 1.14, 3, f"{them_label}有一半{within(them)}", fontsize=15, color=T.PINK,
                    ha="left", va="bottom")
    # 平均等待写在右半边的空白处：曲线到了那里都贴着顶
    means = [(who, float(np.mean(latencies[who]))) for who in ("me", "them") if len(latencies[who])]
    if means:
        ax.text(0.985, 0.80, "平均等待", transform=ax.transAxes, ha="right", va="center",
                fontsize=FS["small"], color=T.MUTED)
    for k, (who, mean) in enumerate(means):
        ax.text(0.985, 0.725 - 0.085 * k, ("我 " if who == "me" else f"{them_label} ") + fmt_seconds(mean),
                transform=ax.transAxes, ha="right", va="center", fontsize=15.5,
                color=T.BLUE if who == "me" else T.PINK, fontweight="bold")
    ax.axhline(50, color=T.FAINT, lw=0.8, zorder=1)
    ax.set_xticks([t for t, _ in LATENCY_TICKS])
    ax.set_xticklabels([label for _, label in LATENCY_TICKS], fontsize=FS["tick"])
    ax.set_yticks([0, 50, 100])
    ax.set_yticklabels(["0", "50%", "100%"], fontsize=FS["tick"])
    ax.text(-0.012, 1.0, "已回复", transform=ax.transAxes, ha="right", va="bottom", fontsize=FS["small"],
            color=T.MUTED)                                     # 写在刻度上面，不占图旁边的位置
    ax.get_xticklabels()[-1].set_horizontalalignment("right")  # 最右一个刻度不伸出页边
    T.tidy(ax, grid="")


# ---------------------------------------------------------------
# 口头禅的传染
# ---------------------------------------------------------------

def catchphrase(ax, days: pd.DatetimeIndex, daily: pd.DataFrame, word: str, subtitle: str,
                adopted_at=None) -> None:
    """一个词每天被谁说（7 天滚动平均）：蓝我粉你，虚线是另一个人开始跟着说的那天。"""
    daily = daily.reindex(days, fill_value=0)
    x = np.arange(len(days))
    for column, color in (("me", T.BLUE), ("them", T.PINK)):
        series = daily[column].rolling(7, min_periods=1).mean()
        ax.fill_between(x, 0, series, color=color, alpha=0.13, lw=0)
        ax.plot(x, series, color=color, lw=2.0)
    if adopted_at is not None:
        day = pd.Timestamp(adopted_at).normalize()
        if days[0] <= day <= days[-1]:
            ax.axvline(list(days).index(day), color=T.MUTED, lw=1.0, ls=(0, (2, 3)))
    top = max(float(daily.to_numpy().max()), 1.0)
    half = float(np.ceil(top / 2 / 5) * 5) or 5.0
    ax.set_ylim(0, top * 1.22)
    ax.set_yticks([half])
    ax.set_yticklabels([f"{half:g}"], fontsize=FS["small"])
    ax.grid(axis="y", color=T.RULE, lw=0.8)
    ax.set_axisbelow(True)
    ax.set_title(f"「{word}」", fontsize=20, color=T.INK, pad=30, loc="left")
    ax.text(0, 1.03, subtitle, transform=ax.transAxes, fontsize=FS["legend"], color=T.MUTED)
    day_axis(ax, days, fontsize=FS["small"], sparse=True)
    for side in ("left", "top", "right"):
        ax.spines[side].set_visible(False)
    ax.tick_params(length=0)


# ---------------------------------------------------------------
# 称呼的演化
# ---------------------------------------------------------------

def nicknames(ax, weeks: pd.DatetimeIndex, weekly: pd.DataFrame, first_at=None, first_label: str = "") -> None:
    """每周的称呼里各种叫法各占多少，堆叠成 100%。weekly 的列是叫法（用得多的在前），行是每一周。

    相邻三周取平均，某一周叫得少的时候色带才不会乱跳。
    """
    smooth = weekly.rolling(3, min_periods=1, center=True).mean()
    share = smooth.div(smooth.sum(axis=1), axis=0).fillna(0.0) * 100
    names = list(share.columns)
    colors = [T.OTHER if name == "其他" else T.NICK_COLORS[i % len(T.NICK_COLORS)]
              for i, name in enumerate(names)]
    ax.stackplot(np.arange(len(weeks)), [share[c].to_numpy() for c in names], colors=colors,
                 edgecolor=T.PAPER, lw=1.0, baseline="zero")
    week_axis(ax, weeks)
    ax.set_xlim(0, len(weeks) - 1)
    ax.set_ylim(0, 100)
    ax.set_yticks([50, 100])
    ax.set_yticklabels(["50%", "100%"], fontsize=FS["tick"])
    for side in ("left", "bottom"):
        ax.spines[side].set_visible(False)
    T.tidy(ax, grid="")
    handles = [Patch(facecolor=c, edgecolor=T.PAPER, label=name) for name, c in zip(names, colors)]
    ax.legend(handles=handles, loc="lower left", bbox_to_anchor=(0, 1.0), ncol=len(names), handlelength=1.2,
              handleheight=1.0, columnspacing=1.3, handletextpad=0.5, borderaxespad=0.2, labelcolor=T.INK,
              fontsize=FS["legend"])
    if first_at is not None:
        week = pd.Timestamp(first_at).normalize() - pd.Timedelta(days=pd.Timestamp(first_at).weekday())
        if week in weeks and week >= weeks[0]:
            xi = list(weeks).index(week)
            room_right = len(weeks) - 1 - xi > len(weeks) * 0.3
            ax.axvline(xi, color=T.INK, lw=0.9, ls=(0, (2, 3)))
            ax.text(xi + (0.2 if room_right else -0.2), 99, first_label, ha="left" if room_right else "right",
                    va="top", fontsize=FS["kicker"], color=T.INK, linespacing=1.45,
                    bbox=dict(boxstyle="round,pad=0.45", facecolor=T.PAPER, edgecolor="none", alpha=0.93))


# ---------------------------------------------------------------
# 谁更多
# ---------------------------------------------------------------

def tug_of_war(ax, rows, them_label: str = "你") -> None:
    """谁更多：每一行是一件事，蓝色往左是我，粉色往右是对方；长度按这一行里较多的那个算。

    条够长就把次数写在条里面（白字），太短就写在条外面。
    """
    n = len(rows)
    y = np.arange(n)[::-1]
    center, half, span = 0.625, 0.375, 0.92    # 中线、半宽、条最长占半宽的比例
    width_in = ax.get_position().width * ax.figure.get_figwidth()
    em = 15.5 / 72 / width_in                    # 一个数字大约多宽（占图宽的比例）
    ax.set_xlim(0, 1)
    ax.set_ylim(-0.6, n - 0.4 + 0.8)
    top = n - 0.4 + 0.35
    ax.axvline(center, ymin=0, ymax=1 - 0.85 / (n + 0.8), color=T.FAINT, lw=1.0, zorder=1)
    for yi, r in zip(y, rows):
        me, them = r["me"], r["them"]
        big = max(me, them, 1)
        wm, wt = me / big * half * span, them / big * half * span
        ax.barh(yi, wm, left=center - wm, height=0.58, color=T.BLUE, edgecolor="none", zorder=3)
        ax.barh(yi, wt, left=center, height=0.58, color=T.PINK, edgecolor="none", zorder=3)
        for value, length, x_in, x_out, ha_in, color in (
                (me, wm, center - 0.016, center - wm - 0.014, "right", T.BLUE),
                (them, wt, center + 0.016, center + wt + 0.014, "left", T.PINK)):
            text = fmt_int(value)
            inside = length > len(text) * 0.62 * em + 0.04
            ax.text(x_in if inside else x_out, yi, text, ha=ha_in if inside else ("right" if ha_in == "right" else "left"),
                    va="center", fontsize=15.5, color=T.PAPER if inside else color, fontweight="bold", zorder=5)
        ax.text(0.0, yi, r["label"], ha="left", va="center", fontsize=17, color=T.INK)
        if r["unit"] != "条":
            ax.text(0.012 + len(r["label"]) * 17 / 72 / width_in, yi, f"（{r['unit']}）", ha="left",
                    va="center", fontsize=FS["small"], color=T.MUTED)
    ax.text(center - half / 2, top, "我更多 ←", ha="center", va="center", fontsize=15, color=T.BLUE,
            fontweight="bold")
    ax.text(center + half / 2, top, f"→ {them_label}更多", ha="center", va="center", fontsize=15, color=T.PINK,
            fontweight="bold")
    ax.axis("off")
