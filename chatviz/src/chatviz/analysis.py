"""从一个 Chat 里算出报告要用的全部数字。这里只做确定性的统计，不负责叙事。"""
from __future__ import annotations

import html
import re
from collections import Counter

import numpy as np
import pandas as pd

HOUR = 3600
_CJK = re.compile(r"[\u4e00-\u9fff]+")

# 分析时不算「说话」的类型：系统提示、通话记录本身
_LIVE = ("system",)
DAY_START = 6             # 一天从早上 6 点算起：凌晨聊的算前一天的夜里


def is_live(df: pd.DataFrame) -> pd.DataFrame:
    return df[~df["kind"].isin(_LIVE)]


# ---------------------------------------------------------------
# 基础视图
# ---------------------------------------------------------------

def with_clock(chat) -> pd.DataFrame:
    """加上两列本地墙钟时间：t（日期时间）和 date（日子），都去掉时区，画图和分析都方便。

    date 按日历算（天数、日历都是人们直觉里的日子）。只有「一天的第一句 / 最后一句」例外，
    见 first_last_sender。
    """
    wall = chat.frame["ts"].dt.tz_localize(None)
    return chat.frame.assign(t=wall, date=wall.dt.normalize())


def day_range(start, end) -> pd.DatetimeIndex:
    """[start, end] 之间的每一天（含两端）。"""
    return pd.date_range(pd.Timestamp(start).normalize(), pd.Timestamp(end).normalize(), freq="D")


def kind_counts(df: pd.DataFrame) -> dict:
    """每种消息（文字、表情包、语音…）各发了多少：{类型: {"me": n, "them": n}}。不算系统提示。"""
    table = is_live(df).groupby(["kind", "sender"]).size().unstack("sender", fill_value=0)
    return {kind: {"me": int(row.get("me", 0)), "them": int(row.get("them", 0))} for kind, row in table.iterrows()}


def night_share(df: pd.DataFrame) -> float:
    """半夜 0 点到早上 DAY_START 点之间发的消息占多少。"""
    live = is_live(df)
    return float((live["t"].dt.hour < DAY_START).mean()) if len(live) else 0.0


def counts_around(df: pd.DataFrame, word: str, split) -> tuple:
    """一个词在分界日之前、之后各说了多少次。"""
    hit = _has(df, word)
    after = df["date"] >= pd.Timestamp(split)
    return int((hit & ~after).sum()), int((hit & after).sum())


def month_starts(days: pd.DatetimeIndex) -> list:
    """窗口内每个月的第一天。"""
    return list(pd.Series(days).groupby(days.to_period("M")).first())


def month_label(day: pd.Timestamp, first_year: int | None = None) -> str:
    """25.10 / 2026.1月 / 3月：跨年后的第一个月写全年份，窗口的第一个月写两位年份。"""
    if first_year is not None and day.year != first_year:
        return f"{day.year}.{day.month}月"
    if first_year is None:
        return f"{str(day.year)[2:]}.{day.month}"
    return f"{day.month}月"


# ---------------------------------------------------------------
# 每天的一切
# ---------------------------------------------------------------

def daily_counts(df: pd.DataFrame, days: pd.DatetimeIndex) -> pd.Series:
    """每天说了多少条（不算系统提示和通话记录）。没有消息的日子补 0。"""
    return is_live(df).groupby("date").size().reindex(days, fill_value=0).astype(int)


def first_last_sender(df: pd.DataFrame) -> dict:
    """每天睡醒后的第一句、夜里睡前的最后一句分别是谁发的。

    这里的一天从早上 DAY_START 点算起（聊到凌晨的算作前一天夜里）：常聊过半夜的两个人，
    按日历切的话「一天的第一句」多半只是零点刚过的那句，并不是谁先开口。
    """
    day = (df["t"] - pd.Timedelta(hours=DAY_START)).dt.normalize()
    grouped = is_live(df).assign(day=day).sort_values("t", kind="stable").groupby("day")["sender"]
    out = {"days": int(grouped.ngroups)}
    for name, series in (("first", grouped.first()), ("last", grouped.last())):
        counts = series.value_counts()
        out[name] = {"me": int(counts.get("me", 0)), "them": int(counts.get("them", 0))}
    return out


GOODNIGHT_FROM = 20          # 晚上 8 点以后说的「晚安」才算道晚安
LINGER_MINUTES = 30          # 道完晚安又聊了这么久、又发了这么多条，才算「没去睡」
LINGER_MESSAGES = 10


def goodnights(df: pd.DataFrame, word: str = "晚安") -> pd.DataFrame:
    """每个夜晚第一次道晚安的时刻，和之后又聊了多久。一天从早上 DAY_START 点算起。

    一行一个夜晚，从早到晚：day 是这一夜的日期，at 是道晚安的时刻，who 是谁说的，
    after 是之后又发了多少条，min 是到这一夜最后一条消息隔了多少分钟。
    """
    live = is_live(df).assign(day=lambda f: (f["t"] - pd.Timedelta(hours=DAY_START)).dt.normalize())
    hour = live["t"].dt.hour
    said = live[_has(live, word) & ((hour >= GOODNIGHT_FROM) | (hour < DAY_START))].sort_values("t", kind="stable")
    if said.empty:
        return pd.DataFrame(columns=["day", "at", "who", "after", "min"])
    first = said.groupby("day").first()                 # 这一夜的第一句晚安
    first_at = live["day"].map(first["t"])
    nights = first.index
    return pd.DataFrame({
        "at": first["t"], "who": first["sender"],
        "after": (live["t"] > first_at).groupby(live["day"]).sum().astype(int).loc[nights],
        "min": (live.groupby("day")["t"].max().loc[nights] - first["t"]).dt.total_seconds() / 60,
    }).reset_index()


def lingered(nights: pd.DataFrame) -> pd.Series:
    """哪些夜晚道完晚安没去睡：又聊了至少 LINGER_MINUTES 分钟、LINGER_MESSAGES 条。"""
    return (nights["min"] >= LINGER_MINUTES) & (nights["after"] >= LINGER_MESSAGES)


SORRY = ("对不起", "抱歉")


def words_counts(df: pd.DataFrame, words) -> dict:
    """含这几个词里任何一个的文字消息，两个人各发了多少条。"""
    hit = (np.logical_or.reduce([_has(df, w).to_numpy(dtype=bool) for w in words])
           if len(words) else np.zeros(len(df), dtype=bool))
    counts = df.loc[hit, "sender"].value_counts()
    return {"me": int(counts.get("me", 0)), "them": int(counts.get("them", 0))}


def _weekdays(times) -> np.ndarray:
    """一列时间各是星期几（0 = 周一）。新旧 pandas 的属性名不一样，先试新的。"""
    values = times.dt if hasattr(times, "dt") else times
    return np.asarray(values.day_of_week if hasattr(values, "day_of_week") else values.dayofweek)


# ---------------------------------------------------------------
# 作息：什么时候在聊
# ---------------------------------------------------------------

def hour_grid(df: pd.DataFrame) -> np.ndarray:
    """7 行（周一到周日）× 24 列（0 点到 23 点），每格是发了多少条消息。"""
    live = is_live(df)
    grid = np.zeros((7, 24), dtype=np.int64)
    if len(live):
        np.add.at(grid, (_weekdays(live["t"]), live["t"].dt.hour.to_numpy()), 1)
    return grid


def _cyclic_order(hours) -> list:
    """把几个小时排成时间顺序；跨了午夜的从前面那个开始（22、23、0，而不是 0、22、23）。"""
    hours = sorted(int(h) % 24 for h in hours)
    if len(hours) < 2:
        return hours
    gaps = [(hours[(k + 1) % len(hours)] - hours[k]) % 24 for k in range(len(hours))]
    start = (int(np.argmax(gaps)) + 1) % len(hours)        # 最大的一段空白之后开始
    return hours[start:] + hours[:start]


def clock_stats(df: pd.DataFrame) -> dict:
    """一天里什么时候聊得最多：说得最多的三个小时、最热闹的连续三小时，以及上下班时间各占多少。"""
    grid = hour_grid(df)
    total = int(grid.sum())
    share = grid / total if total else grid.astype(float)
    by_hour = share.sum(axis=0)
    top = np.argsort(by_hour)[::-1][:3]
    windows = [by_hour[[h, (h + 1) % 24, (h + 2) % 24]].sum() for h in range(24)]
    weekday = share[:5]
    work = float(weekday[:, 9:19].sum())                         # 工作日 9 点到 18 点
    after = float(weekday[:, :9].sum() + weekday[:, 19:].sum())   # 工作日的下班时间
    return {
        "peak_hour": int(np.argmax(by_hour)), "top": _cyclic_order(top),
        "top3_share": float(by_hour[top].sum()),
        "window_start": int(np.argmax(windows)), "window_share": float(max(windows)),
        "work_share": work, "after_hours": after, "off_hours": 1.0 - work,
        "weekend_share": float(share[5:].sum()), "grid": grid,
    }


# ---------------------------------------------------------------
# 节奏：连着聊、周末、最近和开头
# ---------------------------------------------------------------

def longest_run(df: pd.DataFrame, gap_seconds: int = 300) -> dict:
    """最长的一次连续聊天：相邻两条消息的间隔都不超过 gap_seconds。"""
    live = is_live(df)
    secs = live["t"].to_numpy(dtype="datetime64[s]").astype("int64")
    if len(secs) < 2:
        return {"minutes": 0.0, "n": int(len(secs)), "start": None, "end": None, "long": 0}
    cuts = np.nonzero(np.diff(secs) > gap_seconds)[0] + 1
    starts, ends = np.r_[0, cuts], np.r_[cuts - 1, len(secs) - 1]
    length = secs[ends] - secs[starts]
    k = int(np.argmax(length))
    return {"minutes": float(length[k] / 60), "n": int(ends[k] - starts[k] + 1),
            "start": pd.to_datetime(secs[starts[k]], unit="s"), "end": pd.to_datetime(secs[ends[k]], unit="s"),
            "long": int((length >= 7200).sum())}          # 连着聊了两个小时以上的有几次


def weekend_ratio(per_day: pd.Series) -> float | None:
    """周末平均每天说了多少，是工作日的几倍。日子太少算不出就返回 None。"""
    weekend_days = _weekdays(per_day.index) >= 5
    weekend, weekday = per_day[weekend_days], per_day[~weekend_days]
    if len(weekend) < 4 or not weekday.mean():
        return None
    return float(weekend.mean() / weekday.mean())


def recent_trend(per_day: pd.Series, window: int = 30) -> dict | None:
    """开头 window 天和最近 window 天，平均每天说了多少。不满三个月算不出就返回 None。"""
    per_day = per_day.sort_index()
    if len(per_day) < 3 * window:
        return None
    return {"early": float(per_day.iloc[:window].mean()), "recent": float(per_day.iloc[-window:].mean())}


def night_share_by(df: pd.DataFrame) -> dict:
    """两个人各自的消息里，半夜 0 点到早上 DAY_START 点发的占多少。"""
    live = is_live(df)
    late = live["t"].dt.hour < DAY_START
    return {who: float(late[live["sender"] == who].mean()) for who in ("me", "them")
            if (live["sender"] == who).any()}


def longest_streak(per_day: pd.Series) -> int:
    best = run = 0
    for n in per_day.to_numpy():
        run = run + 1 if n > 0 else 0
        best = max(best, run)
    return best


# ---------------------------------------------------------------
# 通话
# ---------------------------------------------------------------

def call_stats(df: pd.DataFrame) -> dict:
    calls = df[df["kind"] == "call"]
    on = calls[calls["call_sec"] > 0]
    off = calls[calls["call_sec"] == 0]
    longest = on.loc[on["call_sec"].idxmax()] if len(on) else None
    labels = calls["text"].map(call_label)
    return {
        "total": len(calls), "connected": len(on), "hours": float(on["call_sec"].sum() / HOUR),
        "by_me": int((calls["sender"] == "me").sum()), "by_them": int((calls["sender"] == "them").sum()),
        "avg_min": float(on["call_sec"].mean() / 60) if len(on) else 0.0,
        "longest_min": float(longest["call_sec"] / 60) if longest is not None else 0.0,
        "longest_at": longest["t"] if longest is not None else None,
        # 没留下时长的：多半是在手机上接的，电脑端只记一句「已在其它设备接听」
        "elsewhere": int(labels.str.contains("其它设备").sum()),
        "cancelled_by_me": int(((labels == "已取消") & (calls["sender"] == "me")).sum()),
        "cancelled_by_them": int(((labels == "对方已取消") & (calls["sender"] == "them")).sum()),
        "missed_by_me": int((off["sender"] == "them").sum()),       # 对方打来、没接通
        "missed_by_them": int((off["sender"] == "me").sum()),       # 我打去、对方没接
        "labels": labels.str.replace(r"\d+", "N", regex=True).value_counts().head(6).to_dict(),
    }


_VOIP_MSG = re.compile(r"<msg><!\[CDATA\[(.*?)\]\]></msg>", re.S)


def call_label(text: str) -> str:
    """通话记录的人话：「通话时长 47:43」「对方已取消」「已在其它设备接听」…（原始内容是 XML 时取 <msg> 里的那句）。"""
    if text.startswith("<"):
        m = _VOIP_MSG.search(text)
        return html.unescape(m.group(1)).strip() if m else ""
    return text


def weekly_call_minutes(df: pd.DataFrame, week_starts: pd.DatetimeIndex) -> pd.Series:
    """每周（周一到周日）打了多少分钟电话。"""
    calls = df[df["kind"] == "call"]
    week = calls["date"].dt.to_period("W-SUN").dt.start_time
    return (calls.groupby(week)["call_sec"].sum() / 60).reindex(week_starts, fill_value=0.0)


def week_starts(days: pd.DatetimeIndex) -> pd.DatetimeIndex:
    """窗口里出现过的每一周的周一。"""
    return pd.DatetimeIndex(sorted({d - pd.Timedelta(days=d.weekday()) for d in days}))


# ---------------------------------------------------------------
# 回复速度
# ---------------------------------------------------------------

def reply_latencies(df: pd.DataFrame, max_gap: int = 6 * HOUR) -> dict:
    """对方说完话之后，你隔了多久才回。只算 6 小时以内、且没有跨过夜里 1 点到 7 点的等待。

    key 是「回话的人」：me = 我回你，them = 你回我。单位是秒。
    """
    live = is_live(df)
    # 不依赖 pandas 的时间戳精度（新版默认是微秒）：先按秒取整再转成整数
    secs = live["t"].to_numpy(dtype="datetime64[s]").astype("int64")
    mine = (live["sender"] == "me").to_numpy()
    if len(secs) < 2:
        return {"me": np.array([], dtype=int), "them": np.array([], dtype=int)}
    switch = np.nonzero(mine[1:] != mine[:-1])[0]
    gap = secs[switch + 1] - secs[switch]
    ok = gap <= max_gap
    # 跨夜的等待不算「没回」：以收到回复那天的凌晨 1 点到 7 点为准
    answered = pd.to_datetime(secs[switch + 1], unit="s")
    asked = pd.to_datetime(secs[switch], unit="s")
    dawn = answered.normalize() + pd.Timedelta(hours=1)
    dusk = answered.normalize() + pd.Timedelta(hours=7)
    ok &= ~((asked < dusk) & (answered > dawn))
    replier_is_me = mine[switch + 1]
    return {"me": gap[ok & replier_is_me], "them": gap[ok & ~replier_is_me]}


def latency_summary(seconds: np.ndarray) -> dict:
    if len(seconds) == 0:
        return {"n": 0, "mean": 0.0, "median": 0.0, "p90": 0.0, "within_1m": 0.0, "within_30m": 0.0}
    return {
        "n": int(len(seconds)), "mean": float(seconds.mean()), "median": float(np.median(seconds)),
        "p90": float(np.percentile(seconds, 90)),
        "within_1m": float((seconds <= 60).mean()), "within_30m": float((seconds <= 30 * 60).mean()),
    }


# ---------------------------------------------------------------
# 词
# ---------------------------------------------------------------

AFFECTION = ("我爱你", "喜欢你", "好想你", "抱抱", "亲亲", "晚安", "早安")

# 通用的高频片段：找口头禅、找用词变化时都不把它们当成一个「词」
STOPWORDS = frozenset("""
真的 就是 然后 可以 没有 什么 这个 那个 一个 我们 你们 他们 自己 现在 已经 还是 不是 觉得 知道 怎么
因为 所以 如果 但是 而且 可能 应该 需要 这里 那里 一下 一点 时候 东西 开始 最后 今天 明天 昨天 这样
那样 问题 感觉 一样 只有 还有 或者 以及 不过 其实 确实 居然 竟然 稍微 一会 一会儿 是不是 有没有
能不能 要不要 不知道 为什么 怎么样 怎么办 好吧 好的 嗯嗯 行吧 是的 对呀 对啊 对对 回来 出去 上去
下来 起来 看看 试试 想想 说说 问问 等等 再说 再看 先去 刚刚 刚才 马上 立刻 突然 第一 第二 第三
实际 感情 喜欢 讨厌 跟我 给我 和我 跟你 给你 和你 让我 让你 我要 你要 我去 你去 我说 你说 我看
你看 我想 你想 我觉得 你觉得 我知道 你知道 多点 少点 有点 一些 很多 非常 特别 怎样 这么 那么
反正 结果 目前 以后 之前 以前 本来 原来 必须 肯定 当然 对了 其他 别的 这些 那些 一块 一起 总是
经常 偶尔 有时 好像 似乎 差不多 几乎 大概 大约 而已 来说 对于 关于 根据 通过 按照 除了 以外
发消息 睡觉 吃饭 朋友 出来 一直 没事 个人 视频 电话 学校 上课 下课 回去 回家 外面 里面 上面
下面 前面 后面 地方 事情 办法 意思 样子 作业 老师 同学 工作 公司 路上 等会 等下 看见 听到 收到
回复 消息 图片 表情 链接 好多 一堆 第一次 第二次 每次 这次 那次 上次 告诉 说好 记得 忘记 准备
好呀 好啊 好嘞 好滴 行啊 可以呀 没问题 不用 谢谢 再见 是啊 对不起 不理 没事 知道了 没错 真的呀
""".split())

# 以这些字开头的片段多半是半句话（我不、你也…），找用词变化时不算一个词
_FUNCTION_HEADS = frozenset("我你他她它的了是不就也都有在和跟把被让给这那什怎为哪又再还而去到")


def _has(frame: pd.DataFrame, word: str) -> pd.Series:
    """frame 的哪些文字消息里含 word（不分大小写）。"""
    return (frame["kind"] == "text") & frame["text"].str.lower().str.contains(word.lower(), regex=False)


def mentions(df: pd.DataFrame, word: str) -> pd.DataFrame:
    """每天提到 word 的消息条数，按发送人分成 me / them 两列。只看文字消息。"""
    out = df[_has(df, word)].groupby(["date", "sender"]).size().unstack("sender", fill_value=0)
    for column in ("me", "them"):
        if column not in out:
            out[column] = 0
    return out[["me", "them"]].astype(int)


def first_use(df: pd.DataFrame, word: str) -> dict:
    """每个人第一次说 word 是什么时候。只返回时间：报告用不到原话，中间结果里也就不放。"""
    out = {}
    for sender, group in df[_has(df, word)].groupby("sender"):
        row = group.sort_values("t", kind="stable").iloc[0]
        out[sender] = {"t": row["t"]}
    return out


def word_counts(df: pd.DataFrame, word: str) -> dict:
    counts = df[_has(df, word)]["sender"].value_counts()
    return {"me": int(counts.get("me", 0)), "them": int(counts.get("them", 0))}


def gram_counts(df: pd.DataFrame, max_len: int = 4) -> tuple:
    """2～4 字的中文片段，在多少条文字消息里出现过（一条消息里重复出现只算一次）。"""
    me, them = Counter(), Counter()
    for sender, text in zip(df.loc[df["kind"] == "text", "sender"].to_numpy(),
                            df.loc[df["kind"] == "text", "text"].to_numpy()):
        seen = set()
        for run in _CJK.findall(text):
            n = len(run)
            for length in range(2, min(max_len, n) + 1):
                seen.update(run[i:i + length] for i in range(n - length + 1))
        (me if sender == "me" else them).update(seen)
    return me, them


def _distinct(words, total: Counter) -> list:
    """互相包含的片段只留一个：长的优先。短的只有经常单独出现时才留下（「宝宝」和「小宝宝」算两个词）。"""
    kept = []
    for w in sorted(words, key=lambda w: (-len(w), -total[w])):
        if any(w != k and w in k and total[k] >= 0.7 * total[w] for k in kept):
            continue
        kept.append(w)
    return kept


# ---- 口头禅的传染 ----

def _takeoff(adopter: pd.Series, origin: pd.Series, since) -> pd.Timestamp | None:
    """另一个人从哪天起开始跟着说：到此为止的两周里说了至少 8 次，
    且不少于先说的那个人同一时期说的四分之一。"""
    mine = adopter.rolling(14, min_periods=1).sum().to_numpy()
    theirs = origin.rolling(14, min_periods=1).sum().to_numpy()
    for day, a, o in zip(adopter.index, mine, theirs):
        if day >= since and a >= 8 and a >= 0.25 * o:
            return day
    return None


def catchphrase_stats(df: pd.DataFrame, word: str) -> dict | None:
    """一个词是谁先说的、另一个人从哪天起跟着说。两个人都说过才有结果。

    「跟着说」不看第一次说（谁都可能偶尔说一次），看的是从哪天起 _takeoff 成立。
    找不到这样的日子时退回「另一个人第一次说的那天」。
    """
    hit = df[_has(df, word)]
    daily = hit.groupby(["date", "sender"]).size().unstack("sender", fill_value=0)
    daily = daily.reindex(pd.date_range(df["date"].min(), df["date"].max(), freq="D"), fill_value=0)
    for column in ("me", "them"):
        if column not in daily:
            daily[column] = 0
    daily = daily[["me", "them"]].astype(int)
    if not daily["me"].sum() or not daily["them"].sum():
        return None
    ordered = hit.sort_values("t", kind="stable")
    first = {}
    for sender in ("me", "them"):
        row = ordered[ordered["sender"] == sender].iloc[0]
        first[sender] = {"t": row["t"]}          # 只留时间：中间结果里不放聊天原话
    origin, adopter = ("me", "them") if first["me"]["t"] <= first["them"]["t"] else ("them", "me")
    since = first[origin]["t"].normalize()
    adopted_at = _takeoff(daily[adopter], daily[origin], since) or first[adopter]["t"].normalize()
    before = int(daily.loc[daily.index < adopted_at, adopter].sum())
    return {
        "word": word, "me": int(daily["me"].sum()), "them": int(daily["them"].sum()), "first": first,
        "origin": origin, "adopter": adopter, "adopted_at": adopted_at,
        "lag_days": int((adopted_at - since).days),
        "origin_early": int(daily.loc[(daily.index >= since) & (daily.index < since + pd.Timedelta(days=28)), origin].sum()),
        "adopter_before": before, "adopter_after": int(daily[adopter].sum() - before), "daily": daily,
    }


def find_catchphrases(df: pd.DataFrame, *, min_total: int = 40, top: int = 4) -> list:
    """自动找口头禅：两个人都在说、且是一个人先说了一阵子、另一个人隔了些日子才跟着说的词。

    按显眼程度排好：跟着说的人后来都说了很多次，隔的时间越长越像「学会的」。
    """
    me, them = gram_counts(df)
    total = me + them
    words = [w for w, n in total.items()
             if n >= min_total and w not in STOPWORDS and w not in AFFECTION
             and min(me[w], them[w]) >= 8 and min(me[w], them[w]) * 25 >= n]
    kept = _distinct(words, total)
    kept.sort(key=lambda w: -min(me[w], them[w]))
    out = []
    for w in kept[:150]:
        info = catchphrase_stats(df, w)
        if info is None:
            continue
        if info["lag_days"] < 5 or info["origin_early"] < 10:
            continue                                    # 两个人一开始就都在说，谈不上谁教谁
        if info["adopter_after"] < 30 or info["adopter_before"] > 0.3 * (info["adopter_before"] + info["adopter_after"]):
            continue                                    # 跟着说得太少，或者之前就一直在说
        info["score"] = info["adopter_after"] * (1 + min(info["lag_days"], 180) / 30)
        out.append(info)
    out.sort(key=lambda d: -d["score"])
    return [{k: v for k, v in d.items() if k != "score"} for d in out[:top]]


# ---- 在一起前后说法的变化 ----

def shift_ratio(df: pd.DataFrame, split, words) -> list:
    """分界日前后每个词说了多少次。rate 是每一千条文字消息里出现几次；
    ratio 是之后 ÷ 之前，各按半次平滑，免得之前一次都没说过时除以零。"""
    text = df[df["kind"] == "text"]
    after_mask = (text["date"] >= pd.Timestamp(split)).to_numpy()
    low = text["text"].str.lower()
    n_before, n_after = int((~after_mask).sum()), int(after_mask.sum())
    out = []
    for w in words:
        hit = low.str.contains(w.lower(), regex=False).to_numpy()
        nb, na = int((hit & ~after_mask).sum()), int((hit & after_mask).sum())
        out.append({
            "word": w, "before": nb, "after": na,
            "rate_before": nb / n_before * 1000 if n_before else 0.0,
            "rate_after": na / n_after * 1000 if n_after else 0.0,
            "ratio": ((na + 0.5) / max(n_after, 1)) / ((nb + 0.5) / max(n_before, 1)),
        })
    return out


def shift_candidates(df: pd.DataFrame, split, *, min_total: int = 60, terms=()) -> list:
    """自动找「分界日之后说法变了」的词，按变化幅度 × 常用程度从显眼到不显眼排好。

    terms 是这种关系常见的称呼词：单字的片段找不到它们，要单独加进来。
    """
    me, them = gram_counts(df)
    total = me + them
    words = [w for w, n in total.items()
             if n >= min_total and w not in STOPWORDS and w[0] not in _FUNCTION_HEADS]
    words += [w for w in (*AFFECTION, *terms) if total[w] >= min_total and w not in STOPWORDS]
    items = shift_ratio(df, split, _distinct(dict.fromkeys(words), total))
    for it in items:
        it["score"] = abs(np.log(it["ratio"])) * np.log(max(it["before"] + it["after"], 2))
    return sorted(items, key=lambda it: -it["score"])


def pick_shift(items, up: int = 3, down: int = 3, *, min_fold: float = 1.5, min_count: int = 40) -> list:
    """从 shift_candidates 里挑要画的词：之前或之后至少说过 min_count 次，变化不到 min_fold 倍的不算，
    和已经选中的词互相包含的跳过。变多的在前、从多到少，变少的在后。

    一边几乎是 0 的词（新出现的、不再说的）要多说一些才算数，免得偶然说过几次的词占位置。
    """
    chosen = []
    for rising, limit in ((True, up), (False, down)):
        taken = 0
        for it in items:                                # 已经按显眼程度排好
            changed = it["ratio"] >= min_fold if rising else it["ratio"] <= 1 / min_fold
            rare = min(it["before"], it["after"]) < 5
            if not changed or max(it["before"], it["after"]) < (4 if rare else 1) * min_count:
                continue
            if any(it["word"] in c["word"] or c["word"] in it["word"] for c in chosen):
                continue
            chosen.append(it)
            taken += 1
            if taken == limit:
                break
    return (sorted((it for it in chosen if it["ratio"] >= 1), key=lambda it: -it["ratio"])
            + sorted((it for it in chosen if it["ratio"] < 1), key=lambda it: it["ratio"]))


# ---------------------------------------------------------------
# 称呼
# ---------------------------------------------------------------

def nicknames(df: pd.DataFrame, terms=(), min_count: int = 5, defaults=()) -> list:
    """每个称呼是谁在叫谁：双方都用 / 只有我叫 / 只有对方叫，以及各自第一次是什么时候。

    terms 是设定里点名要看的称呼，defaults 是这种关系默认去找的称呼词（见 relations.py）。
    """
    out = []
    for term in dict.fromkeys([*terms, *defaults]):
        counts = word_counts(df, term)
        if counts["me"] + counts["them"] < min_count:
            continue
        out.append({"term": term, **counts, "first": first_use(df, term)})
    out.sort(key=lambda d: -(d["me"] + d["them"]))
    return out


def nickname_role(item: dict) -> str:
    """双方都用（both）/ 只有我叫（me）/ 只有对方叫（them）。"""
    if item["me"] >= 5 and item["them"] >= 5:
        return "both"
    return "me" if item["me"] >= item["them"] else "them"


def nickname_label(item: dict, them: str = "你") -> str:
    """图例文字：宝宝（双方） / 我叫你“老婆” / 你叫我“老公”。"""
    role = nickname_role(item)
    if role == "both":
        return f"{item['term']}（双方）"
    if role == "them":
        return f"{them}叫我“{item['term']}”"
    return f"我叫{them}“{item['term']}”"


# ---------------------------------------------------------------
# 拍一拍、撤回
# ---------------------------------------------------------------

_PAT_BY_ME = re.compile(r'^我拍了拍 "(.*?)"\s*(.*)$')       # 我拍了拍 "对方" 并递了一杯奶茶
_PAT_BY_THEM = re.compile(r'^"(.*?)" 拍了拍我\s*(.*)$')     # "对方" 拍了拍我并催我去早睡


def pats(df: pd.DataFrame) -> pd.DataFrame:
    """把「拍了拍」的系统提示拆成：谁拍的、拍了谁、后缀是什么。"""
    rows = []
    hit = df[(df["kind"] == "system") & df["text"].str.contains("拍了拍")]
    for sender, t, text in zip(hit["sender"], hit["t"], hit["text"]):
        if (m := _PAT_BY_THEM.match(text)):
            who, suffix = "them", m.group(2)
        elif (m := _PAT_BY_ME.match(text)):
            who, suffix = "me", m.group(2)
        else:
            continue
        rows.append({"sender": who, "suffix": suffix.strip(), "target": m.group(1), "t": t})
    return pd.DataFrame(rows, columns=["sender", "suffix", "target", "t"])


def recalls(df: pd.DataFrame) -> dict:
    """谁撤回了多少条。提示语的写法是「你撤回了一条消息」（自己）或「“对方备注” 撤回了一条消息」。"""
    hit = df[(df["kind"] == "system") & df["text"].str.contains("撤回了一条消息")]
    mine = hit["text"].str.startswith("你")
    return {"me": int(mine.sum()), "them": int((~mine).sum())}


# ---------------------------------------------------------------
# 总览
# ---------------------------------------------------------------

def headline(df: pd.DataFrame, days: pd.DatetimeIndex, together=None) -> dict:
    """报告开头要用到的总括数字。"""
    live = is_live(df)
    per_day = daily_counts(df, days)
    active = per_day[per_day > 0]
    kinds = live["kind"].value_counts()
    clock = live["t"].dt.hour.value_counts()
    # 睡得最晚的一次：凌晨 6 点以前算作「前一天夜里」的延续，所以加 24 小时再比
    hour = live["t"].dt.hour + (live["t"].dt.hour < 6) * 24
    night = hour * 3600 + live["t"].dt.minute * 60 + live["t"].dt.second
    return {
        "messages": int(len(live)),
        "text": int(kinds.get("text", 0)), "stickers": int(kinds.get("sticker", 0)),
        "images": int(kinds.get("image", 0)), "voice": int(kinds.get("voice", 0)),
        "me": int((live["sender"] == "me").sum()), "them": int((live["sender"] == "them").sum()),
        "days": int(len(days)), "active_days": int(len(active)), "blank_days": int((per_day == 0).sum()),
        "longest_streak": longest_streak(per_day),
        "median_per_day": float(active.median()) if len(active) else 0.0,
        "busiest": {"date": per_day.idxmax(), "n": int(per_day.max())} if len(active) else None,
        "quietest": {"date": active.idxmin(), "n": int(active.min())} if len(active) else None,
        "first_at": live["t"].min() if len(live) else None,
        "last_at": live["t"].max() if len(live) else None,
        "peak_hour": int(clock.idxmax()) if len(clock) else None,
        "latest_at": live.loc[night.idxmax(), "t"] if len(live) else None,
        "recalled": recalls(df), "calls": call_stats(df),
        "together_days": (days[-1] - pd.Timestamp(together)).days + 1 if together is not None else None,
    }
