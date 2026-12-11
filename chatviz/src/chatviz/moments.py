"""朋友圈六图：从报告里挑出最抓人的几节，做成一样大的六张卡。

一张卡 1080 × 1350 像素（4:5），发朋友圈、小红书都不用裁。第一张是封面（标题、大数字、几条反差），
后面五张各是一节。这是要发出去的版本：只有两个人自己懂的词会打码（见 report.build_context 的 share）。
"""
from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
from matplotlib.patches import FancyBboxPatch

from . import figures as F
from . import report as Rp
from . import story as S
from . import theme as T

WIDTH, HEIGHT = Rp.WIDTH, 9.375            # 1080 × 1350 像素
MARGIN, CONTENT, FS = Rp.MARGIN, Rp.CONTENT, Rp.FS
BRAND = "我们的聊天报告"
PRIVACY = "数据只在这台电脑上生成"
DEFAULT_CTA = "你们的也能做 · 私聊我"
NOTE_SIZE = 15.5
# 想要的几节，以及它做不了时用什么顶上
WANTED = (("calendar", ()), ("goodnight", ("calls", "volume")), ("clock", ()),
          ("latency", ("volume", "calls", "nicknames")), ("tug", ("nicknames", "calls", "volume")))


def _order(ctx: dict) -> list:
    """挑五节：日历、晚安之后、什么时候、回复速度、谁更多；哪一节数据不够就用备选的那一节顶上。"""
    available = dict(Rp._charts(ctx))
    order = []
    for key, backups in WANTED:
        order.append(next((k for k in (key, *backups) if k in available and k not in order), None))
    order = [k for k in order if k]
    for key in ("calls", "volume", "nicknames", "shift"):      # 还是不够五张就依次补
        if len(order) >= 5:
            break
        if key in available and key not in order:
            order.append(key)
    return order[:5]


def _kicker(page: Rp._Page, number: int, total: int, name: str) -> None:
    """卡片最上面一行：左边是名字，右边是第几张。"""
    page.y += page.text(MARGIN, BRAND if number == 1 else f"· {name}", FS["kicker"], color=T.PINK,
                        fontweight="bold")
    page.text(WIDTH - MARGIN, f"{number} / {total}", FS["kicker"], color=T.MUTED, align="right")


def _footer(page: Rp._Page, cta: str) -> None:
    """卡片最下面一行：左边一句招呼（可以不写），右边一句「数据没有上传」。"""
    if cta:
        page.text(MARGIN, cta, 16, color=T.PINK, fontweight="bold", dy=HEIGHT - 0.62 - page.y)
    page.text(WIDTH - MARGIN, PRIVACY, FS["small"], color=T.MUTED, align="right", dy=HEIGHT - 0.60 - page.y)


def _cover(ctx: dict, total: int, cta: str) -> Rp._Page:
    page = Rp._Page(WIDTH, ctx["redact"])
    page.y = 0.46
    _kicker(page, 1, total, "封面")
    page.gap(0.2)
    head = S.header(ctx)
    page.y += page.text(MARGIN, head["title"], 48, fontfamily=T.SERIF, leading=1.0)
    page.gap(0.32)
    for row in range(2):                                   # 四个大数字排成整齐的两行
        for col in range(2):
            i = row * 2 + col
            if i >= len(head["numbers"]):
                break
            number, label = head["numbers"][i]
            x = MARGIN + col * CONTENT / 2
            page.text(x, number, 52, fontfamily=T.SERIF, color=T.PINK if i == 0 else T.INK, leading=1.0)
            page.text(x, label, FS["kicker"], color=T.MUTED, dy=52 * Rp.LINE / 72 + 0.02)
        page.y += 52 * Rp.LINE / 72 + 0.02 + FS["kicker"] * Rp.LINE / 72 + 0.16
    page.gap(0.12)
    hooks = S.hooks(ctx, n=5)
    # 先量一量放得下几条，再写「先看 N 个反差」：写出来的条数和实际画的一样多
    need, shown = 0.0, []
    for hook in hooks:
        need += page.height_of(hook, 19, width=CONTENT - 0.5, leading=1.12) + 0.10
        if page.y + FS["kicker"] * Rp.LINE / 72 + 0.18 + need > HEIGHT - 1.0:   # 「先看 N 个反差」那一行也要占地方
            break
        shown.append(hook)
    if shown:
        page.y += page.text(MARGIN, f"先看 {len(shown)} 个反差", FS["kicker"], color=T.PINK, fontweight="bold")
        page.gap(0.18)
        for i, hook in enumerate(shown):
            page.text(MARGIN, str(i + 1), 19, color=T.PINK, fontweight="bold", fontfamily=T.SERIF)
            page.y += page.text(MARGIN + 0.5, hook, 19, width=CONTENT - 0.5, leading=1.12) + 0.10
    _footer(page, cta)
    return page


def _halve(text: str) -> str:
    """一行放不下的大字结论：在最接近中间的那个标点后面断开，两行才长短相当。"""
    if "\n" in text:
        return text
    marks = [k for k, ch in enumerate(text) if ch in "，：、；"]
    if not marks:
        return text
    at = min(marks, key=lambda k: abs(k - len(text) / 2))
    return text[:at + 1] + "\n" + text[at + 1:]


def _headline(page: Rp._Page, text: str) -> None:
    """大字结论：能一行放下就一行（字号从 36 往下试到 28）；放不下就断成两行。"""
    for size in (36, 34, 32, 30, 28):
        if len(page._lines(text, size, CONTENT)) == 1:
            page.y += page.text(MARGIN, text, size, width=CONTENT, fontfamily=T.SERIF, leading=1.0)
            return
    page.y += page.text(MARGIN, _halve(text), 30, width=CONTENT, fontfamily=T.SERIF, leading=1.12)


def _section(ctx: dict, key: str, number: int, total: int, chart, cta: str) -> Rp._Page:
    page = Rp._Page(WIDTH, ctx["redact"])
    sec = S.section(key, ctx)
    page.y = 0.46
    _kicker(page, number, total, sec["kicker"])
    page.gap(0.2)
    _headline(page, sec["headline"])
    # 小注钉在卡片底部，页脚在它下面；标题和小注之间剩下的高度都给图
    note_h = page.height_of(sec["note"], NOTE_SIZE, width=CONTENT, leading=1.15) if sec["note"] else 0.0
    note_top = HEIGHT - 0.88 - note_h
    page.gap(0.28)
    page.stretch = True                                       # 图把标题和小注之间剩下的高度占满
    chart(page, fit=max(note_top - 0.36 - page.y, 1.5))
    if sec["note"]:
        page.text(MARGIN, sec["note"], NOTE_SIZE, width=CONTENT, color="#767676", fontfamily=T.SERIF,
                  leading=1.15, dy=note_top - page.y)
    _footer(page, cta)
    return page


def _with_weeks(ctx: dict, calendar):
    """卡片里的日历：格子是正方形的，拉不高，下面会空出一大块。空出来的地方画「每个星期一共说了多少」，
    每一根柱子对着上面的一列格子。空间不够（日历本来就很满）就还是只画日历。"""
    days, per_day = ctx["_days"], ctx["_per_day"]
    week0 = days[0] - pd.Timedelta(days=days[0].weekday())
    n = (days[-1] - week0).days // 7 + 1
    cell = min(0.42, (CONTENT - F.WEEK_GUTTER) / (n + 0.06))       # 和 report._charts 里的格子一样大
    totals = per_day.groupby(per_day.index.to_period("W-SUN").start_time).sum()
    totals = totals.reindex(pd.DatetimeIndex([week0 + pd.Timedelta(days=7 * k) for k in range(n)]), fill_value=0)

    def chart(page, fit=None):
        used = calendar(page)
        room = fit - used - 0.12 if fit is not None else 0.0
        if room >= 1.1:
            height = min(room, 2.6)
            page.text(MARGIN, "每个星期一共说了多少", FS["small"], color=T.MUTED, dy=used + 0.40)
            page.axes(MARGIN + F.WEEK_GUTTER, n * cell, height - 0.74,
                      lambda ax: F.weekly_volume(ax, totals), dy=used + 0.74)
            used += 0.40 + height
        return used
    return chart


def moments(ctx: dict, out_dir: str | Path, dpi: int = 144, cta: str | None = None) -> list:
    """生成六张卡，返回文件路径。out_dir 里上一轮的卡会先清掉。"""
    with T.use_theme(ctx.get("theme")):
        return _moments_in_theme(ctx, out_dir, dpi=dpi, cta=cta)


def _moments_in_theme(ctx: dict, out_dir: str | Path, dpi: int = 144, cta: str | None = None) -> list:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.png"):
        old.unlink()
    cta = DEFAULT_CTA if cta is None else cta
    charts = dict(Rp._charts(ctx))
    if "calendar" in charts:
        charts["calendar"] = _with_weeks(ctx, charts["calendar"])
    order = _order(ctx)
    total = len(order) + 1
    pages = [("cover", _cover(ctx, total, cta))]
    pages += [(key, _section(ctx, key, number, total, charts[key], cta)) for number, key in enumerate(order, start=2)]

    T.setup()
    paths = []
    for number, (key, page) in enumerate(pages, start=1):
        fig = Rp.paint(page, HEIGHT + 0.5 / dpi)            # 多出半像素，存出来才是整 1350
        fig.add_artist(FancyBboxPatch((0.014, 0.014), 0.972, 0.972, boxstyle="round,pad=0,rounding_size=0.022",
                                      mutation_aspect=WIDTH / HEIGHT, transform=fig.transFigure,
                                      facecolor="none", edgecolor=T.RULE, lw=1.4))
        path = out_dir / f"{number:02d}-{S.SLUGS.get(key, 'cover')}.png"
        fig.savefig(path, dpi=dpi, facecolor=T.PAPER)
        plt.close(fig)
        paths.append(path)
    return paths


def contact_sheet(paths: list, out_path: str | Path, columns: int = 3, tile: int = 540) -> Path:
    """把几张卡拼成一张预览图（只用来检查效果，发出去的还是单张）。"""
    from PIL import Image

    tiles = [Image.open(p).convert("RGB") for p in paths]
    if not tiles:
        raise ValueError("没有卡可拼")
    ratio = tiles[0].size[1] / tiles[0].size[0]
    w, h = tile, int(tile * ratio)
    rows = -(-len(tiles) // columns)
    sheet = Image.new("RGB", (columns * w + (columns + 1) * 12, rows * h + (rows + 1) * 12), "white")
    for k, im in enumerate(tiles):
        sheet.paste(im.resize((w, h), Image.LANCZOS), (12 + (k % columns) * (w + 12), 12 + (k // columns) * (h + 12)))
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return out_path
