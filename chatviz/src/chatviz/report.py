"""把分析结果排成一张竖版长图：开头是标题、几个大数字和几个反差，然后一节一节往下走，
每一节是「编号 · 名字」、一句大字结论、一张图、一行小注。

版面按手机来：7.5 英寸宽（144dpi 正好 1080 像素），字很大，一行放不下几个字。
每一节还可以单独存成一张卡（cards），方便发朋友圈。

什么关系都能做：设定里的 relation 决定纪念日叫什么、默认找哪些称呼词、要不要只适合情侣的结论。
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field, fields
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from matplotlib.lines import Line2D
from matplotlib.transforms import Bbox

from . import analysis as A
from . import figures as F
from . import relations as R
from . import story as S
from . import theme as T
from .format import wrap_cjk

WIDTH = 7.5             # 画布宽（英寸）。144dpi 下是 1080 像素
MARGIN = 0.30           # 左右留白
CONTENT = WIDTH - 2 * MARGIN
FS = T.FS
GAP = 0.52              # 两个内容块之间的空隙
LINE = 1.37             # matplotlib 里一行字的高度是字号的多少倍（实测），算文字块的高度要乘上
FOOT_GAP = 0.45         # 最后一节下面那条线和页脚之间的空隙
CARD_PAD = 0.5          # 单独存一张卡时，上下各留的边
LEFT = MARGIN + 0.64    # 带纵轴刻度的图从这里起画，左边留给刻度文字
GOODNIGHT_ROWS = 100     # 「晚安之后」那张图最多画多少个夜晚（只画最近的）
GOODNIGHT_HEIGHT = 4.7   # 那张图最高多少英寸
LOVE = "我爱你"
# 大家都在用的称呼和口头禅：发出去的版本也不打码（打了反而看不懂，而且光凭它们认不出是谁）
GENERIC = frozenset({
    "我爱你", "爱你", "喜欢你", "好想你", "晚安", "早安", "抱抱", "亲亲", "哈哈哈", "哈哈", "嘿嘿", "呜呜呜",
    "宝宝", "宝贝", "亲爱的", "老公", "老婆", "笨蛋", "傻瓜", "哥哥", "姐姐", "妹妹", "弟弟",
    "兄弟", "姐妹", "老铁", "哥们", "死党", "大佬", "妈妈", "爸爸", "老妈", "老爸", "奶奶", "爷爷",
    "老师", "老板", "领导",
    *(term for rel in R.RELATIONS.values() for term in rel.terms),
})
TUG_KINDS = (("text", "打字", "条"), ("sticker", "表情包", "个"), ("voice", "语音", "条"),
             ("image", "图片", "张"), ("call", "打电话", "通"))


@dataclass
class Story:
    """一份报告的叙事设定：两个人是什么关系、怎么称呼、纪念日是哪天、想标注什么。全部可以留空，留空就自动来。

    nicknames / catchphrases / shift_words 是想单独看的称呼、口头禅、前后对比的词；
    不填就自动找，自动找的不合心意再回来填。hooks 是开头那几句反差，想自己写就写在这里。
    """

    me: str = "我"
    them: str | None = None                           # 图里怎么称呼对方；不填是「你」
    title: str | None = None
    start: str | None = None
    end: str | None = None
    relation: str = "情侣"                            # 情侣 / 朋友 / 家人 / 同事，或者自己起一个名字
    together: str | None = None                       # 纪念日：在一起、认识……的那一天
    event: str | None = None                          # 纪念日在图里叫什么；不填按关系来（情侣是「在一起」）
    events: list = field(default_factory=list)        # 想标出来的日子 [{"date": "2026-10-01", "label": "出去玩", "days": 3}]
    notes: list = field(default_factory=list)         # 日历上的标注 [{"date", "label", "dx", "ha"}]
    catchphrases: list = field(default_factory=list)  # 想看的口头禅；留空则自动找
    nicknames: list = field(default_factory=list)     # 想看的称呼；留空则用这种关系常见的称呼
    shift_words: list = field(default_factory=list)   # 想比较前后变化的词；留空则自动找
    hooks: list = field(default_factory=list)         # 开头的反差；留空则自动挑
    mask: list = field(default_factory=list)          # 要打码的词（做成 ■）。发出去的版本还会自动打码称呼、口头禅、拍一拍的后缀
    hide_dates: bool = False                           # 不写具体某一天，只写到月（朋友圈版默认这样）
    theme: str | None = None                          # 配色主题：樱粉 / 青墨 / 暖茶 / 靛蓝；留空按关系自动选
    cta: str | None = None                            # 朋友圈卡片最下面那句话；留空用默认，写 "" 隐藏

    @classmethod
    def from_json(cls, path: str | Path) -> "Story":
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        known = {f.name for f in fields(cls)}
        return cls(**{k: v for k, v in data.items() if k in known})


def make_redactor(words) -> "callable | None":
    """把一组词换成一串 ■ 的函数（长词先换，免得「大笨蛋」被「笨蛋」拆开）。没有要打的词就返回 None。"""
    words = sorted({str(w).strip() for w in words if w is not None and str(w).strip()}, key=len, reverse=True)
    if not words:
        return None
    pattern = re.compile("|".join(re.escape(w) for w in words))
    return lambda text: pattern.sub(lambda m: "■" * len(m.group()), text)


def _weekly(daily: pd.Series, weeks: pd.DatetimeIndex) -> pd.Series:
    """按天的计数 → 按周合计。"""
    return daily.groupby(daily.index.to_period("W-SUN").start_time).sum().reindex(weeks, fill_value=0)


def _order_shift(items) -> list:
    """按给定的顺序去掉互相包含的词，再排成「变多的在前、从多到少，变少的在后、从少到少」。"""
    kept = []
    for it in items:
        if any(it["word"] in k["word"] or k["word"] in it["word"] for k in kept):
            continue
        kept.append(it)
    return (sorted((it for it in kept if it["ratio"] >= 1), key=lambda it: -it["ratio"])
            + sorted((it for it in kept if it["ratio"] < 1), key=lambda it: it["ratio"]))


def _tug_rows(kinds: dict, first_last: dict, nick: list, pat_totals: dict, recalls: dict, sorry: dict) -> list:
    """可以一较高下的事：每一项两个人各做了多少。差得最远的排前面。"""
    rows = []
    for kind, label, unit in TUG_KINDS:
        c = kinds.get(kind)
        if c and c["me"] + c["them"] >= 40:
            rows.append({"key": kind, "label": label, "me": c["me"], "them": c["them"], "unit": unit})
    for key, label in (("first", "先开口"), ("last", "最后一句")):
        c = first_last[key]
        if c["me"] + c["them"]:
            rows.append({"key": key, "label": label, "me": c["me"], "them": c["them"], "unit": "天"})
    if nick:
        top = nick[0]
        rows.append({"key": "nickname", "label": f"「{top['term']}」", "me": top["me"], "them": top["them"],
                     "unit": "次"})
    if pat_totals["me"] + pat_totals["them"] >= 10:
        rows.append({"key": "pat", "label": "拍一拍", **pat_totals, "unit": "次"})
    if sorry["me"] + sorry["them"] >= 30:
        rows.append({"key": "sorry", "label": "说对不起", **sorry, "unit": "次"})
    if recalls["me"] + recalls["them"] >= 10:
        rows.append({"key": "recall", "label": "撤回", **recalls, "unit": "条"})
    rows.sort(key=lambda r: -abs(np.log((r["me"] + 1) / (r["them"] + 1))))
    return rows


def build_context(chat, story: Story | None = None, *, share: bool = False) -> dict:
    """算出报告要用的全部数字。带下划线前缀的键是画图用的原始数据。

    share=True 是要发出去的版本：只适合两个人自己看的词（称呼、口头禅、拍一拍的后缀）会被打码，
    小注里也不再出现拍一拍的后缀。
    """
    story = story or Story()
    df = A.with_clock(chat)
    start = pd.Timestamp(story.start) if story.start else df["date"].min()
    end = pd.Timestamp(story.end) if story.end else df["date"].max()
    days = A.day_range(start, end)
    df = df[(df["date"] >= start) & (df["date"] <= end)].reset_index(drop=True)
    if df.empty:
        raise ValueError("这个时间范围内没有消息")
    together = pd.Timestamp(story.together) if story.together else None
    has_together = together is not None and start <= together <= end
    relation = R.resolve(story.relation)
    theme_key = T.resolve_theme(story.theme, relation.key)
    palette = T.THEMES[theme_key]
    them = story.them or relation.them
    event = story.event or relation.event or "纪念日"

    h = A.headline(df, days, together if has_together else None)
    per_day, weeks = A.daily_counts(df, days), A.week_starts(days)
    first_last = A.first_last_sender(df)

    marks = [days[0], *([together] if has_together else [])]
    notes = []
    for day, label in ((days[0], "第一句话"), (together if has_together else None, event)):
        if day is not None:
            when = S.day_label({"hide_dates": story.hide_dates}, day)
            notes.append({"date": day, "label": f"{when} {label}".strip()})
    notes += [{**n, "date": pd.Timestamp(n["date"])} for n in story.notes]

    call_min = A.weekly_call_minutes(df, weeks)
    highlights = []
    if has_together:
        week = together - pd.Timedelta(days=together.weekday())
        if week in weeks:
            highlights.append((list(weeks).index(week), f"{event}后的第一个星期"))
    if call_min.max() > 0:
        best = int(np.argmax(call_min.to_numpy()))
        if all(best != i for i, _ in highlights):
            highlights.append((best, "打得最久的一个星期"))

    index = {d: i for i, d in enumerate(days)}
    events = []
    if has_together:
        events.append(((index[together], index[together]), "在一起"))
    for ev in story.events:
        first = pd.Timestamp(ev["date"])
        last = min(first + pd.Timedelta(days=int(ev.get("days", 1)) - 1), days[-1])
        if first in index:
            events.append(((index[first], index[last]), ev["label"]))

    # 在一起前后各两周，平均每天说多少
    trend = None
    if has_together and (together - start).days >= 14 and (end - together).days >= 14:
        before = per_day[(per_day.index >= together - pd.Timedelta(days=14)) & (per_day.index < together)].mean()
        after = per_day[(per_day.index >= together) & (per_day.index < together + pd.Timedelta(days=14))].mean()
        trend = {"before": float(before), "after": float(after)}

    lat = A.reply_latencies(df)

    # 口头禅：设定里给了就用给的，否则自动找
    words = list(story.catchphrases) or [c["word"] for c in A.find_catchphrases(df)]
    catch, catch_daily = [], []
    for word in list(dict.fromkeys(words))[:4]:
        info = A.catchphrase_stats(df, word)
        if info is None:
            continue
        catch.append({k: v for k, v in info.items() if k != "daily"})
        catch_daily.append(info["daily"])

    # 称呼：互相包含、又是同一种叫法的只留更常用的那个（「笨蛋」和「大笨蛋」）
    nick = A.nicknames(df, story.nicknames, defaults=relation.terms)
    for item in nick:
        item["role"] = A.nickname_role(item)
        item["label"] = A.nickname_label(item, them)
    terms = []
    for item in nick:
        if any(t["role"] == item["role"] and (item["term"] in t["term"] or t["term"] in item["term"]) for t in terms):
            continue
        terms.append(item)
        if len(terms) == 4:
            break
    nick_weekly, rest = None, None
    if terms:
        columns = {t["term"]: _weekly(A.mentions(df, t["term"]).sum(axis=1), weeks) for t in terms}
        for item in nick:
            if item not in terms and item["me"] + item["them"] >= 20:
                series = _weekly(A.mentions(df, item["term"]).sum(axis=1), weeks)
                rest = series if rest is None else rest + series
        columns["其他"] = rest.fillna(0) if rest is not None else pd.Series(0, index=weeks)
        nick_weekly = pd.DataFrame(columns).reindex(weeks, fill_value=0)
    # 在一起之前叫得最多的是哪个；之后是不是真的换了一个（换了才算「换代」）
    nick_switch = None
    if has_together and nick_weekly is not None:
        before = nick_weekly[nick_weekly.index < together].sum().drop(index="其他", errors="ignore")
        if len(before) and before.sum() >= 30:
            old, new = str(before.idxmax()), terms[0]["term"]
            old_b, old_a = A.counts_around(df, old, together)
            new_b, new_a = A.counts_around(df, new, together)
            if old != new and old_a < 0.2 * old_b and new_a > 2 * new_b:
                nick_switch = {"before": old, "after": new, "before_before": old_b, "before_after": old_a,
                               "after_before": new_b, "after_after": new_a}

    shift = []
    if has_together and (together - start).days >= 7 and (end - together).days >= 7:
        if story.shift_words:
            items = A.shift_ratio(df, together, list(dict.fromkeys(story.shift_words)))
            shift = _order_shift([it for it in items if it["before"] + it["after"] >= 20])
        else:
            shift = A.pick_shift(A.shift_candidates(df, together, terms=relation.terms))

    pat_df = A.pats(df)
    pats = []
    if len(pat_df):
        pat_df = pat_df.assign(week=pat_df["t"].dt.to_period("W-SUN").dt.start_time)
        for sender, color, is_me in (("me", palette["BLUE"], True), ("them", palette["PINK"], False)):
            part = pat_df[pat_df["sender"] == sender]
            if part.empty:
                continue
            suffix = part["suffix"].value_counts().idxmax()
            chosen = part[part["suffix"] == suffix]
            pats.append({"suffix": suffix, "n": int(len(chosen)), "is_me": is_me, "color": color,
                         "weekly": chosen.groupby("week").size().reindex(weeks, fill_value=0)})
    pat_totals = pat_df.groupby("sender").size().to_dict() if len(pat_df) else {}

    # 「我爱你」是谁先说的、在一起多久之后（只适合情侣）
    love_first = None
    if has_together and relation.romance:
        first, counts = A.first_use(df, LOVE), A.word_counts(df, LOVE)
        if "me" in first and "them" in first and counts["me"] + counts["them"] >= 20:
            who = "me" if first["me"]["t"] <= first["them"]["t"] else "them"
            day = (first[who]["t"].normalize() - together).days + 1
            if 1 <= day <= 60:
                love_first = {"word": LOVE, "who": who, "t": first[who]["t"], "day": day, **counts}

    kinds = A.kind_counts(df)

    # 道了晚安之后又聊了多久：一夜一行，lingered 的是「说完没去睡」的那些夜晚
    nights = A.goodnights(df)
    nights["lingered"] = A.lingered(nights) if len(nights) else []
    again = nights[nights["lingered"]]
    goodnight = {"nights": int(len(nights)), "again": int(len(again)), "longest": None,
                 "shown": min(len(nights), GOODNIGHT_ROWS)}       # 图里最多画多少个夜晚
    if len(again):
        top = again.loc[again["min"].idxmax()]
        goodnight["longest"] = {"day": top["day"], "at": top["at"], "min": float(top["min"]),
                                "after": int(top["after"]),
                                "end": top["at"] + pd.Timedelta(minutes=float(top["min"]))}
    sorry = A.words_counts(df, A.SORRY)

    # 作息和节奏；要发出去的版本里，把只有两个人自己懂的词打码
    clock = A.clock_stats(df)
    hidden = list(story.mask)                             # 自己点名的词一定打码
    if share:
        # 称呼、口头禅（自己列的 + 自动找到的）、拍一拍的后缀：只有你们自己懂的词。自动找到的口头禅也可能是
        # 你们之间的梗，会出现在开头的反差里，所以一并打码
        auto = [*story.nicknames, *story.shift_words, *story.catchphrases, *(it["word"] for it in catch),
                *(p["suffix"] for p in pats)]
        hidden += [w for w in auto if w is not None and str(w).strip() not in GENERIC]
    redact = make_redactor(hidden)

    ctx = {
        "me": story.me, "them": them, "title": story.title,
        "relation": relation.key, "event": event, "romance": relation.romance,
        "theme": theme_key, "theme_names": T.theme_names(theme_key),
        "start": start, "end": end, "together": together if has_together else None,
        "window_name": f"我们的{S.cn_number(len(days))}天",
        "h": h, "calls": h["calls"], "call_highlights": highlights,
        "first_last": first_last,
        "lat_me": A.latency_summary(lat["me"]), "lat_them": A.latency_summary(lat["them"]),
        "events": events, "shift_up": [it for it in shift if it["ratio"] >= 1],
        "shift_down": [it for it in shift if it["ratio"] < 1], "shift": shift,
        "catch": catch, "nick": nick, "nick_terms": [t["term"] for t in terms], "nick_switch": nick_switch,
        "pat_series": [(p["suffix"], p["n"], p["is_me"]) for p in pats],
        "kinds": kinds, "night_share": A.night_share(df), "love_first": love_first, "trend": trend,
        "goodnight": goodnight, "sorry": sorry,
        "clock": {k: v for k, v in clock.items() if k != "grid"},
        "longest_run": A.longest_run(df), "weekend": A.weekend_ratio(per_day),
        "recent": A.recent_trend(per_day), "night_by": A.night_share_by(df),
        "share": share, "redact": redact, "hide_dates": story.hide_dates,
        "tug": _tug_rows(kinds, first_last, nick, {"me": int(pat_totals.get("me", 0)),
                                                    "them": int(pat_totals.get("them", 0))}, h["recalled"], sorry),
        "hooks": list(story.hooks),
        "_df": df, "_days": days, "_weeks": weeks, "_per_day": per_day, "_marks": marks, "_notes": notes,
        "_call_min": call_min, "_lat": lat, "_pats": pats, "_goodnights": nights,
        "_clock_grid": clock["grid"],
        "_catch_daily": catch_daily, "_nick_weekly": nick_weekly,
    }
    if redact:
        _mask_context(ctx, redact)
    return ctx


def _mask_context(ctx: dict, redact) -> None:
    """把图里会直接拿去当文字的地方先打码：日历标注、口头禅的标题、称呼图例、「谁更多」的项目名……
    排版时写的字还会再过一遍 redact，这里是给画在图里面的那些。"""
    for note in ctx["_notes"]:
        note["label"] = redact(note["label"])
    for item in ctx["catch"]:
        item["word"] = redact(item["word"])
    for item in ctx["nick"]:
        item["term"] = redact(item["term"])
        item["label"] = redact(item["label"])
    ctx["nick_terms"] = [redact(t) for t in ctx["nick_terms"]]
    for row in ctx["tug"]:
        row["label"] = redact(row["label"])
    ctx["call_highlights"] = [(i, redact(label)) for i, label in ctx["call_highlights"]]
    ctx["events"] = [(span, redact(label)) for span, label in ctx["events"]]
    ctx["pat_series"] = [(redact(suffix), n, mine) for suffix, n, mine in ctx["pat_series"]]
    if ctx["nick_switch"]:
        for key in ("before", "after"):
            ctx["nick_switch"][key] = redact(ctx["nick_switch"][key])
    for item in ctx["shift"]:
        item["word"] = redact(item["word"])
    if ctx["title"]:
        ctx["title"] = redact(ctx["title"])
    if ctx["_nick_weekly"] is not None:
        ctx["_nick_weekly"] = ctx["_nick_weekly"].rename(columns=lambda name: redact(str(name)))


def public_context(ctx: dict) -> dict:
    """去掉画图用的原始数据，时间戳转成文字，方便存成 JSON 看一眼。"""

    def plain(value):
        if isinstance(value, pd.Timestamp):
            return value.strftime("%Y-%m-%d %H:%M:%S")
        if isinstance(value, dict):
            return {k: plain(v) for k, v in value.items()}
        if isinstance(value, (list, tuple)):
            return [plain(v) for v in value]
        if isinstance(value, np.integer):
            return int(value)
        if isinstance(value, np.floating):
            return float(value)
        return value

    return plain({k: v for k, v in ctx.items() if not k.startswith("_") and not callable(v)})


# ---------------------------------------------------------------
# 排版：从上往下一块块叠
# ---------------------------------------------------------------

class _Page:
    """一张长图的草稿。位置都用英寸、从顶部往下量；先记下每样东西放哪，最后一起画到画布上。

    redact 是一个把某些词换成 ■ 的函数（见 make_redactor）；写在上面的每段字都会先过它一遍。
    """

    def __init__(self, width: float, redact=None):
        self.width, self.y, self.items, self.blocks = width, 0.0, [], []
        self.redact = redact
        self.stretch = False        # True 时给了 fit 的图正好占满 fit（朋友圈卡片尺寸固定）

    def gap(self, inches: float) -> None:
        self.y += inches

    def _lines(self, s, size: float, width: float | None) -> list:
        """一段字打完码、折好行之后的每一行。"""
        s = self.redact(str(s)) if self.redact else str(s)
        if not width:
            return s.split("\n")
        return [ln for part in s.split("\n") for ln in wrap_cjk(part, width * 72 / size)]

    def height_of(self, s, size: float, *, width: float, leading: float = 1.35) -> float:
        """一段字写出来会有多高（英寸），不占位置。"""
        return len(self._lines(s, size, width)) * size * LINE * leading / 72

    def text(self, x: float, s: str, size: float, *, width: float | None = None, dy: float = 0.0,
             **style) -> float:
        """写一段字，左上角在 (x, 当前游标 + dy)。给了 width 就按它折行（文本里的换行符照着换）。
        返回这段字占的高度。"""
        lines = self._lines(s, size, width)
        leading = style.pop("leading", 1.35)
        align = style.pop("align", "left")
        style = {"fontsize": size, "color": T.INK, **style}
        self.items.append(("text", x, self.y + dy, "\n".join(lines),
                           dict(leading=leading, align=align, **style)))
        return len(lines) * size * LINE * leading / 72

    def rule(self, color: str | None = None, lw: float = 0.8) -> None:
        self.items.append(("rule", self.y, T.RULE if color is None else color, lw))

    def axes(self, x: float, w: float, h: float, draw, dy: float = 0.0) -> None:
        self.items.append(("axes", x, self.y + dy, w, h, draw))

    def block(self, name: str) -> None:
        self.blocks.append((name, self.y))


def _with_room(room: float, draw):
    """axes 顶部留出 room 英寸（放图例、标题），剩下的交给 draw。"""
    def painted(ax):
        box = ax.get_position()
        height = box.height * ax.figure.get_figheight()
        ax.set_position([box.x0, box.y0, box.width, box.height * (1 - room / height)])
        draw(ax)
    return painted


def _fit(natural: float, fit: float | None, page: "_Page") -> float:
    """一张图本来多高；给了可用的最大高度（fit）就不超过它。
    page.stretch 时（朋友圈卡片尺寸是固定的）正好占满这个高度。"""
    if fit is None:
        return natural
    return fit if page.stretch else max(1.5, min(natural, fit))


def _charts(ctx: dict) -> list:
    """报告里的每一节：(名字, 往 page 上画图并返回高度的函数)。数据不够的节不出现在这里。

    画图的函数可以带一个 fit：这张图最多能占多高（朋友圈卡片尺寸固定，要用到）。
    """
    days, per_day, weeks, them = ctx["_days"], ctx["_per_day"], ctx["_weeks"], ctx["them"]
    charts = []

    week0 = days[0] - pd.Timedelta(days=days[0].weekday())
    n_weeks = (days[-1] - week0).days // 7 + 1
    cell = min(0.42, (CONTENT - 0.44) / (n_weeks + 0.06))     # 左边 0.44 英寸留给星期几，这样横竖的一格一样长
    rows = max((p[2] for p in F.calendar_notes(ctx["_notes"], days, cell)), default=0) + 1

    def calendar(page, fit=None):
        c = cell if fit is None else max(0.12, min(cell, (fit - F.MONTH_ROW - 0.58 - rows * 0.42) / 7))
        height = F.calendar_height(rows, c)
        page.axes(MARGIN, CONTENT, height,
                  lambda ax: F.calendar(ax, per_day, ctx["_marks"], ctx["_notes"], cell=c))
        return height
    charts.append(("calendar", calendar))

    def volume(page, fit=None):
        height = _fit(3.2, fit, page)
        page.axes(LEFT, CONTENT + MARGIN - LEFT, height, lambda ax: F.daily_volume(ax, per_day, ctx["events"]))
        return height
    charts.append(("volume", volume))

    def clock(page, fit=None):
        height = _fit(3.0, fit, page)
        page.axes(LEFT, CONTENT + MARGIN - LEFT, height,
                  _with_room(0.4, lambda ax: F.clock_heat(ax, ctx["_clock_grid"])))
        return height
    charts.append(("clock", clock))

    if ctx["calls"]["total"]:
        def calls(page, fit=None):
            height = _fit(3.4, fit, page)
            page.axes(LEFT, CONTENT + MARGIN - LEFT, height, lambda ax: F.weekly_calls(
                ax, ctx["_call_min"], ctx["call_highlights"]))
            return height
        charts.append(("calls", calls))

    # 晚安之后：夜晚太多就只画最近的 GOODNIGHT_ROWS 夜，结论里的数字还是按全部夜晚算
    gn = ctx["goodnight"]
    if gn["nights"] >= 10:
        nights = ctx["_goodnights"].tail(GOODNIGHT_ROWS).reset_index(drop=True)
        natural = max(2.4, min(0.058 * len(nights), GOODNIGHT_HEIGHT))
        top = gn["longest"]
        where = nights.index[nights["day"] == top["day"]] if top else []
        longest = int(where[0]) if len(where) else None
        when = (f"{top['day'].month} 月" if ctx["hide_dates"] else f"{top['day'].month}.{top['day'].day}")
        label = f"{when} · 聊到{S.clock_word(top['end'])}" if longest is not None else ""

        def goodnight(page, fit=None):
            height = _fit(natural, fit, page)
            page.axes(LEFT, CONTENT + MARGIN - LEFT, height, _with_room(0.42, lambda ax: F.goodnight(
                ax, nights, them, longest, label)))
            return height
        charts.append(("goodnight", goodnight))

    if ctx["_nick_weekly"] is not None:
        term = ctx["nick_terms"][0]
        top_term = next(n for n in ctx["nick"] if n["term"] == term)
        who = "me" if "me" in top_term["first"] else "them"
        first = top_term["first"][who]["t"]

        def nicknames(page, fit=None):
            height = _fit(3.6, fit, page)
            page.axes(LEFT, CONTENT + MARGIN - LEFT, height, _with_room(0.5, lambda ax: F.nicknames(
                ax, weeks, ctx["_nick_weekly"], first_at=first, first_label=f"{S.stamp_label(ctx, first)}\n第一次叫「{term}」")))
            return height
        charts.append(("nicknames", nicknames))

    if ctx["shift"]:
        def shift(page, fit=None):
            height = _fit(3.9, fit, page)
            page.axes(MARGIN + 1.75, CONTENT - 1.75, height, _with_room(0.42, lambda ax: F.word_shift(ax, ctx["shift"])))
            return height
        charts.append(("shift", shift))

    if ctx["catch"]:
        items = list(zip(ctx["catch"], ctx["_catch_daily"]))
        cols = 2 if len(items) > 1 else 1
        tile_w = (CONTENT - 0.36 * (cols - 1)) / cols
        tile_h = 2.62        # 图 2.0 英寸 + 上面的词和那行小字；行间还要放得下刻度

        def catch(page, fit=None):
            for k, (item, daily) in enumerate(items):
                origin = "我" if item["origin"] == "me" else them
                adopter = them if item["origin"] == "me" else "我"
                subtitle = f"{origin}先说，{adopter}从 {S.day_label(ctx, item['adopted_at'])} 起跟着说"
                page.axes(MARGIN + (k % cols) * (tile_w + 0.36), tile_w, tile_h,
                          _with_room(0.66, lambda ax, it=item, d=daily, s=subtitle: F.catchphrase(
                              ax, days, d, it["word"], s, it["adopted_at"])),
                          dy=(k // cols) * (tile_h + 0.45))
            return ((len(items) + cols - 1) // cols) * (tile_h + 0.45) - 0.45
        charts.append(("catch", catch))
    if ctx["lat_me"]["n"] and ctx["lat_them"]["n"]:
        def latency(page, fit=None):
            height = _fit(3.2, fit, page)
            page.axes(LEFT, CONTENT + MARGIN - LEFT, height, lambda ax: F.latency_cdf(ax, ctx["_lat"], them))
            return height
        charts.append(("latency", latency))

    if ctx["tug"]:
        def tug(page, fit=None):
            height = _fit(0.9 + 0.44 * len(ctx["tug"]), fit, page)
            page.axes(MARGIN, CONTENT, height, lambda ax: F.tug_of_war(ax, ctx["tug"], them))
            return height
        charts.append(("tug", tug))

    return charts


def render(ctx: dict, out_path: str | Path, dpi: int = 144, cards_dir: str | Path | None = None) -> Path:
    with T.use_theme(ctx.get("theme")):
        return _render_in_theme(ctx, out_path, dpi=dpi, cards_dir=cards_dir)


def _render_in_theme(ctx: dict, out_path: str | Path, dpi: int = 144, cards_dir: str | Path | None = None) -> Path:
    T.setup()
    page = _Page(WIDTH, ctx["redact"])
    hooks = S.hooks(ctx)
    charts = _charts(ctx)

    # ---------- 开头：日期、标题、四个大数字、几个反差 ----------
    page.gap(0.5)
    page.block("cover")
    head = S.header(ctx)
    page.y += page.text(MARGIN, head["dates"], FS["kicker"], color=T.MUTED)
    page.gap(0.18)
    page.y += page.text(MARGIN, head["title"], FS["title"], fontfamily=T.SERIF, leading=1.0)
    page.gap(0.6)
    for i, (number, label) in enumerate(head["numbers"]):
        if i and i % 2 == 0:
            page.gap(0.46)
        x = MARGIN + (i % 2) * CONTENT / 2
        height = FS["number"] * LINE / 72
        page.text(x, number, FS["number"], fontfamily=T.SERIF, color=T.PINK if i == 0 else T.INK, leading=1.0)
        page.text(x, label, FS["kicker"], color=T.MUTED, dy=height + 0.02)
        page.y += height + 0.02 + FS["kicker"] * LINE / 72
    if hooks:
        page.gap(0.85)
        page.y += page.text(MARGIN, f"先看 {len(hooks)} 个反差", FS["kicker"], color=T.PINK, fontweight="bold")
        page.gap(0.28)
        for i, hook in enumerate(hooks):
            page.text(MARGIN, str(i + 1), FS["hook"], color=T.PINK, fontweight="bold", fontfamily=T.SERIF)
            page.y += page.text(MARGIN + 0.5, hook, FS["hook"], width=CONTENT - 0.5, leading=1.12) + 0.2
    page.gap(GAP + 0.12)
    page.rule()

    # ---------- 一节一节往下 ----------
    for number, (key, chart) in enumerate(charts, start=1):
        sec = S.section(key, ctx)
        page.gap(GAP)
        page.block(sec["slug"])
        page.text(MARGIN, f"{number:02d}", FS["kicker"], color=T.PINK, fontweight="bold")
        page.text(MARGIN + 0.58, "· " + sec["kicker"], FS["kicker"], color=T.MUTED)
        page.y += FS["kicker"] * LINE / 72
        page.gap(0.2)
        page.y += page.text(MARGIN, sec["headline"], FS["headline"], width=CONTENT, fontfamily=T.SERIF,
                            leading=1.08)
        page.gap(0.34)
        page.y += chart(page)
        if sec["note"]:
            page.gap(0.38)
            page.y += page.text(MARGIN, sec["note"], FS["note"], width=CONTENT, color="#767676",
                                fontfamily=T.SERIF, leading=1.08)
        page.gap(GAP + 0.12)
        page.rule()

    page.gap(FOOT_GAP)
    page.block("footer")
    page.y += page.text(MARGIN, S.footer(ctx) + f"   ·   {pd.Timestamp.now():%Y.%m.%d}", FS["foot"], color=T.MUTED)
    page.y += 0.34

    fig = paint(page, page.y)
    height = page.y
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out_path, dpi=dpi, facecolor=T.PAPER)
    if cards_dir:
        cards = Path(cards_dir)
        cards.mkdir(parents=True, exist_ok=True)
        for old in cards.glob("*.png"):                # 上一轮存的卡先清掉，免得混在一起
            old.unlink()
        # 每张卡：从这一节的编号往上 0.5 英寸，到它下面那条分隔线再往下一点
        blocks = page.blocks
        for i, (name, y0) in enumerate(blocks):
            if name == "footer":
                continue                               # 页脚不进任何一张卡
            following = blocks[i + 1][1] if i + 1 < len(blocks) else height
            following -= FOOT_GAP if i + 1 < len(blocks) and blocks[i + 1][0] == "footer" else GAP
            y0 = max(y0 - CARD_PAD, 0.0)
            y1 = following + 0.26
            fig.savefig(cards / f"{len(list(cards.glob('*.png'))) + 1:02d}-{name}.png", dpi=dpi,
                        facecolor=T.PAPER, bbox_inches=Bbox.from_bounds(0, height - y1, WIDTH, y1 - y0))
    plt.close(fig)
    return out_path


def paint(page: _Page, height: float):
    """把一份草稿画到一张 page.width 宽、height 高的画布上（返回 figure，由调用方保存和关闭）。"""
    fig = plt.figure(figsize=(page.width, height))
    top = lambda y: 1 - y / height
    for item in page.items:
        if item[0] == "text":
            _, x, y, s, style = item
            fig.text(x / page.width, top(y), s, va="top", ha=style["align"], linespacing=style["leading"],
                     **{k: v for k, v in style.items() if k not in ("align", "leading")})
        elif item[0] == "rule":
            _, y, color, lw = item
            fig.add_artist(Line2D([MARGIN / page.width, 1 - MARGIN / page.width], [top(y)] * 2,
                                  transform=fig.transFigure, color=color, lw=lw))
        else:
            _, x, y, w, h, draw = item
            draw(fig.add_axes([x / page.width, top(y + h), w / page.width, h / height]))
    return fig
