"""文案：开头的大数字和反差、每一节的大字结论和小注。

每个函数拿一个上下文字典（见 report.build_context）。竖版长图上字很大，一行放不下几个字：
开头的反差一句话不超过 23 个字，大字结论不超过两行（每行 18 个字），小注每行 30 个字。
想在哪里换行就在哪里写一个换行符。

文中的「你」指的是对方，名字可以在配置里用 them 换掉。情侣、朋友、家人、同事共用同一套结论：
纪念日叫什么（「在一起」还是「认识」）取自 c["event"]，只适合情侣的那几条由 c["romance"] 决定。
"""
from __future__ import annotations

import numpy as np

from .format import fmt_date, fmt_int, fmt_minutes, fmt_seconds, within

_DIGITS = "零一二三四五六七八九"
LQ, RQ = "「", "」"          # 统一用直角引号，避免同一张图里「」与“”混用

KICKERS = {"calendar": "这些日子", "volume": "每天说了多少", "clock": "什么时候", "calls": "电话",
           "goodnight": "晚安之后", "nicknames": "称呼的进化", "shift": "说法的变化",
           "catch": "口头禅的传染", "latency": "回复速度", "tug": "谁更多"}
SLUGS = {"calendar": "calendar", "volume": "volume", "clock": "clock", "calls": "calls",
         "goodnight": "goodnight", "nicknames": "nicknames", "shift": "shift", "catch": "catchphrases",
         "latency": "reply-speed", "tug": "who-more"}

# 概括两个人的分工：「打字的是我，发语音的是你」
KIND_WORDS = {"text": "打字", "sticker": "发表情包", "voice": "发语音", "image": "发图片", "call": "打电话"}


def cn_number(n: int) -> str:
    """125 → 一百二十五。报告标题用。"""
    n = int(n)
    if n < 10:
        return _DIGITS[n]
    if n < 100:
        tens, rest = divmod(n, 10)
        return ("" if tens == 1 else _DIGITS[tens]) + "十" + (_DIGITS[rest] if rest else "")
    unit, size, name = (100, 1000, "百") if n < 1000 else (1000, 10000, "千")
    head, rest = divmod(n, unit)
    text = _DIGITS[head] + name
    if rest == 0:
        return text
    return text + ("零" + _DIGITS[rest] if rest < 10 else cn_number(rest))


def _who(sender: str, c: dict) -> str:
    return "我" if sender == "me" else c["them"]


def _quoted(word: str) -> str:
    return LQ + word + RQ


def _fold(a: float, b: float) -> str:
    """a 是 b 的几倍：够大就取整，不然留一位小数。"""
    r = a / b if b else float("inf")
    return f"{r:.0f}" if r >= 10 or abs(r - round(r)) < 0.05 else f"{r:.1f}"


def hour_word(hour: int) -> str:
    """半夜 0 点 / 凌晨 3 点 / 早上 7 点 / 上午 10 点 / 中午 12 点 / 下午 3 点 / 晚上 9 点。"""
    h = int(hour) % 24
    if h == 0:
        return "半夜 0 点"
    if h < 6:
        return f"凌晨 {h} 点"
    if h < 9:
        return f"早上 {h} 点"
    if h == 12:
        return "中午 12 点"
    if h < 12:
        return f"上午 {h} 点"
    if h < 18:
        return f"下午 {h - 12} 点"
    return f"晚上 {h - 12} 点"


def clock_word(ts) -> str:
    """一个时刻说成几点：按最接近的整点（5 点 56 分是「早上 6 点」）。"""
    return hour_word(ts.hour + (1 if ts.minute >= 30 else 0))


# ---------------------------------------------------------------
# 开头
# ---------------------------------------------------------------

def day_label(c: dict, ts) -> str:
    """写一个日子：平时是「9.28」；要发出去的版本（c["hide_dates"]）只写到月，是「9 月」。"""
    return f"{ts.month} 月" if c.get("hide_dates") else fmt_date(ts)


def stamp_label(c: dict, ts) -> str:
    """带年份的日子：平时是「2026.09.28」；只写到月时是「2026 年 9 月」。"""
    return f"{ts.year} 年 {ts.month} 月" if c.get("hide_dates") else f"{ts:%Y.%m.%d}"


def title(c: dict) -> str:
    return c.get("title") or f"我们的{cn_number(c['h']['days'])}天"


def header(c: dict) -> dict:
    """日期行、标题、四个大数字。"""
    h = c["h"]
    dates = f"{stamp_label(c, c['start'])} — {stamp_label(c, c['end'])}"
    if h.get("together_days"):
        dates += f"   ·   {c['event']}第 {h['together_days']} 天"
    numbers = [(fmt_int(h["messages"]), "条消息"),
               (f"{h['days']} 天", "一天都没断" if h["blank_days"] == 0 else f"里聊过天的是 {h['active_days']} 天")]
    if h["calls"]["total"]:
        numbers.append((f"{h['calls']['hours']:.1f}", "小时通话"))
    numbers.append((fmt_int(h["stickers"]), "个表情包"))
    return {"dates": dates, "title": title(c), "numbers": numbers}


def _division(c: dict) -> tuple | None:
    """两个人各擅长哪一种：「打字的是我，发表情包的是你」。

    优先用最经典的「打字对表情包」；不成立时，找差得最远的一对（我发得最多的那种、对方发得最多的那种）。
    返回 (我的那件事, 对方的那件事)。
    """
    kinds = c.get("kinds", {})
    text, sticker = kinds.get("text"), kinds.get("sticker")
    if text and sticker:
        r_text = text["me"] / max(text["them"], 1)
        r_sticker = sticker["me"] / max(sticker["them"], 1)
        if r_text >= 1.15 and r_sticker <= 0.87:
            return KIND_WORDS["text"], KIND_WORDS["sticker"]
        if r_text <= 0.87 and r_sticker >= 1.15:
            return KIND_WORDS["sticker"], KIND_WORDS["text"]
    ratios = {k: v["me"] / max(v["them"], 1) for k, v in kinds.items()
              if k in KIND_WORDS and v["me"] + v["them"] >= 200}
    if not ratios:
        return None
    mine = max(ratios, key=ratios.get)
    theirs = min(ratios, key=ratios.get)
    if mine != theirs and ratios[mine] >= 1.6 and ratios[theirs] <= 0.62:
        return KIND_WORDS[mine], KIND_WORDS[theirs]
    return None


def hooks(c: dict, n: int = 8) -> list:
    """开头先亮出来的几个反差。能成立的才写，越有意思的越靠前；设定里写了 hooks 就用写的。

    每一条都是两件摆在一起有点意外的事：之前和之后、多和少、快和慢、说了和做了、我和你。
    """
    if c.get("hooks"):
        return [str(s) for s in c["hooks"]][:n]
    them, event = c["them"], c["event"]
    out = []

    sw = c.get("nick_switch")
    if sw:
        out.append(f"{event}之前叫「{sw['before']}」，之后改叫「{sw['after']}」。")

    gn = c.get("goodnight")
    if gn and gn["again"] >= 5 and gn["again"] >= 0.2 * gn["nights"]:
        out.append(f"道了 {gn['nights']} 次晚安，{gn['again']} 次说完又接着聊。")

    love = c.get("love_first")
    if love:
        out.append(f"「{love['word']}」是{_who(love['who'], c)}先说的，{event}第 {love['day']} 天"
                   f"{clock_word(love['t'])}。")

    fl = c["first_last"]
    first, last = fl["first"], fl["last"]
    if sum(first.values()) and sum(last.values()):
        even = min(first.values()) / sum(first.values()) >= 0.4          # 先开口的次数半斤八两
        if even and max(last.values()) / sum(last.values()) >= 0.7:
            who = "我" if last["me"] > last["them"] else them
            out.append(f"先开口差不多，{max(last.values()) / sum(last.values()):.0%} 的夜里"
                       f"最后一句是{who}说的。")

    split = _division(c)
    if split:
        out.append(f"{split[0]}的是我，{split[1]}的是{them}。")

    me, other = c["lat_me"], c["lat_them"]
    if me["n"] and me["median"] <= 120 and me["mean"] >= 3 * max(me["median"], 1):
        out.append(f"我一半回复{within(me['median'])}，平均却要{c['them']}等 {fmt_seconds(me['mean'])}。")
    if me["n"] and other["n"]:
        fast, slow = (other, me) if other["median"] <= me["median"] else (me, other)
        if fast["median"] <= 30 and slow["median"] >= 60 and slow["median"] >= 4 * max(fast["median"], 1):
            out.append(f"{_who('them' if fast is other else 'me', c)}一半回复{within(fast['median'])}，"
                       f"{_who('me' if slow is me else 'them', c)}却要{fmt_seconds(slow['median'])}。")

    run = c.get("longest_run")
    if run and run["minutes"] >= 120 and run["n"] >= 300:
        out.append(f"最长的一次连着聊了 {fmt_minutes(run['minutes'])}，{fmt_int(run['n'])} 条。")

    sorry = c.get("sorry")
    if sorry and sum(sorry.values()) >= 40 and max(sorry.values()) >= 2.5 * min(sorry.values(), default=1):
        more, less = ("me", "them") if sorry["me"] > sorry["them"] else ("them", "me")
        tail = (f"{_who(less, c)}一次都没说过" if not sorry[less]
                else f"{_who(less, c)}说了 {fmt_int(sorry[less])} 次")
        out.append(f"「对不起」{_who(more, c)}说了 {fmt_int(sorry[more])} 次，{tail}。")

    if sum(first.values()) >= 20:
        share = max(first.values()) / sum(first.values())
        if share >= 0.65:
            who = f"我先找{them}" if first["me"] > first["them"] else f"{them}先找我"
            out.append(f"{share:.0%} 的日子是{who}的。")

    h = c["h"]
    if h["blank_days"] == 0 and h["quietest"] and h["busiest"]["n"] >= 8 * max(h["quietest"]["n"], 1):
        out.append(f"最热闹的一天 {fmt_int(h['busiest']['n'])} 条，最冷清的也有 {h['quietest']['n']} 条。")

    weekend = c.get("weekend")
    if weekend is not None:
        if weekend >= 1.4:
            out.append(f"周末每天的话，是工作日的 {_fold(weekend, 1)} 倍。")
        elif weekend <= 0.72:
            out.append(f"周末每天的话，反而比工作日少 {(1 - weekend):.0%}。")

    recent = c.get("recent")
    if recent and recent["early"]:
        ratio = recent["recent"] / recent["early"]
        if ratio >= 1.5:
            out.append(f"最近一个月每天的话，比第一个月多了 {(ratio - 1):.0%}。")
        elif ratio <= 0.6:
            out.append(f"最近一个月每天的话，比第一个月少了 {(1 - ratio):.0%}。")

    if c.get("night_share", 0) >= 0.12:
        out.append(f"每 {round(1 / c['night_share'])} 条消息，有 1 条发在半夜 0 点到 6 点。")

    by = c.get("night_by", {})
    if len(by) == 2 and max(by.values()) >= 0.15 and max(by.values()) >= 1.6 * min(by.values()):
        hi, lo = ("me", "them") if by["me"] > by["them"] else ("them", "me")
        out.append(f"{_who(hi, c)}的消息有 {by[hi]:.0%} 发在半夜 0 点到 6 点，{_who(lo, c)}的只有 {by[lo]:.0%}。")

    pat = next((r for r in c.get("tug", []) if r["key"] == "pat"), None)
    if pat and max(pat["me"], pat["them"]) >= 1.5 * min(pat["me"], pat["them"]):
        if pat["me"] > pat["them"]:
            out.append(f"我拍了{them} {fmt_int(pat['me'])} 次，{them}只拍了我 {fmt_int(pat['them'])} 次。")
        else:
            out.append(f"{them}拍了我 {fmt_int(pat['them'])} 次，我只拍了{them} {fmt_int(pat['me'])} 次。")

    for item in c["catch"]:
        if item["lag_days"] >= 30:
            adopter = "我才" if item["adopter"] == "me" else f"{them}才"
            out.append(f"{_quoted(item['word'])}是{_who(item['origin'], c)}先说的，{item['lag_days']} 天后"
                       f"{adopter}跟上。")
            break
    return out[:n]


# ---------------------------------------------------------------
# 每一节：大字结论 + 小注
# ---------------------------------------------------------------

def _calendar(c: dict) -> tuple:
    h = c["h"]
    head = (f"{h['days']} 天，一天都没断" if h["blank_days"] == 0
            else f"{h['days']} 天里，{h['active_days']} 天有消息")
    if not h["busiest"] or not h["quietest"]:
        return head, "一格是一天，颜色越深，那天说得越多。"
    be = "在" if c.get("hide_dates") else "是"      # 只写到月的时候，「在 9 月」比「是 9 月」通顺
    note = (f"最深的一格{be} {day_label(c, h['busiest']['date'])}，{fmt_int(h['busiest']['n'])} 条；"
            f"最浅的{be} {day_label(c, h['quietest']['date'])}，{'也' if h['blank_days'] == 0 else ''}"
            f"有 {h['quietest']['n']} 条。")
    return head, note


def _volume(c: dict) -> tuple:
    h, trend = c["h"], c.get("trend")
    if not h["busiest"]:
        return "每天说了多少话", ""
    hidden = bool(c.get("hide_dates"))
    be = "在" if hidden else "是"
    head = (f"最热闹的一天{be} {day_label(c, h['busiest']['date'])}，"
            f"说了 {fmt_int(h['busiest']['n'])} 条")
    ratio = trend["after"] / trend["before"] if trend and trend["before"] else 0
    if ratio >= 1.3:                       # 都聊了这么久了，在一起之后话反而更多
        head = (f"{c['event']}之后两周，每天的话翻了一倍" if abs(ratio - 2) < 0.15
                else f"{c['event']}之后两周，每天的话是之前的 {_fold(ratio, 1)} 倍")
    note = ""
    colors = c.get("theme_names") or {"them": "粉色", "me": "蓝色", "highlight": "橙色"}
    if c.get("together") is not None:
        band = f"标出了{c['event']}的那一天" if hidden else f"是 {fmt_date(c['together'])}，{c['event']}"
        note = f"{colors['them']}竖带{band}。"
    if trend and trend["before"] and trend["after"]:
        if trend["after"] >= 1.2 * trend["before"]:
            note += f"\n之后两周，每天的话是之前两周的 {_fold(trend['after'], trend['before'])} 倍。"
        elif trend["after"] <= 0.8 * trend["before"]:
            note += f"\n之后两周，每天的话少了 {(1 - trend['after'] / trend['before']):.0%}。"
    elif h["quietest"]:
        note += f"\n最少的一天{be} {day_label(c, h['quietest']['date'])}，{h['quietest']['n']} 条。"
    return head, note.lstrip("\n")


def _clock(c: dict) -> tuple:
    k = c.get("clock")
    if not k or not c["h"]["messages"]:
        return "什么时候在聊", ""
    peak = k["peak_hour"]
    if c["relation"] == "同事" and k["after_hours"] >= 0.25:
        head = f"下班以后还在聊：{k['after_hours']:.0%} 的话说在下班后"
    elif c["relation"] != "同事" and k["off_hours"] >= 0.7:
        head = f"{k['off_hours']:.0%} 的话，说在下班以后和周末"
    elif peak >= 22 or peak <= 1:
        head = f"最热闹的不是白天，是{hour_word(peak)}"
    else:
        head = f"最热闹的是{hour_word(peak)}"
    names = [hour_word(h) for h in k["top"]]
    most = names[0] if len(names) == 1 else "、".join(names[:-1]) + "和" + names[-1]
    which = {1: "这一个小时", 2: "这两个小时"}.get(len(names), "这三个小时")
    note = (f"一行是一个星期几，一格是一个小时。\n说得最多的是{most}，\n"
            f"{which}说了全部对话的 {k['top3_share']:.0%}。")
    return head, note


def _calls(c: dict) -> tuple:
    k = c["calls"]
    if not k["total"]:
        return "我们没打过电话", ""
    if k["longest_at"] is not None:
        head = f"一通 {fmt_minutes(k['longest_min'])}的电话，从{clock_word(k['longest_at'])}开始"
    else:
        head = f"一共打了 {fmt_minutes(k['hours'] * 60)} 电话"
    note = f"一共 {k['total']} 通，加起来 {fmt_minutes(k['hours'] * 60)}。"
    colors = c.get("theme_names") or {"them": "粉色", "me": "蓝色", "highlight": "橙色"}
    if c["call_highlights"]:
        note += f"\n{colors['highlight']}的柱子是" + "，".join(label for _, label in c["call_highlights"]) + "。"
    return head, note


def _goodnight(c: dict) -> tuple:
    gn = c.get("goodnight")
    if not gn or not gn["nights"]:
        return "晚安之后", ""
    nights, again = gn["nights"], gn["again"]
    if again >= 5 and again >= 0.2 * nights:
        head = f"{nights} 次「晚安」，{again} 次说完没去睡"
    else:
        head = f"{nights} 次「晚安」，{nights - again} 次说完就没再聊"
    note = "晚上 8 点以后第一次说「晚安」，到这一夜最后一条消息隔了半小时以上，才算「没去睡」。"
    top = gn.get("longest")
    if again >= 5 and again >= 0.2 * nights:
        if top:
            note = (f"最长的一次{'在' if c.get('hide_dates') else '是'} {day_label(c, top['day'])}："
                    f"{clock_word(top['at'])}说完晚安，又聊到{clock_word(top['end'])}。\n" + note)
    else:
        note = f"这样的夜晚只有 {again} 个。\n" + note
    if gn.get("shown", nights) < nights:
        note = f"图里是最近的 {gn['shown']} 个夜晚。\n" + note
    return head, note


def _nicknames(c: dict) -> tuple:
    sw = c.get("nick_switch")
    if sw:
        since = (f"{day_label(c, c['together'])}之后" if not c.get("hide_dates") else "那之后")
        return (f"{c['event']}之前，\n我们叫得最多的是「{sw['before']}」",
                f"{since}换成了「{sw['after']}」，之后又叫了 {fmt_int(sw['after_after'])} 次。\n"
                f"「{sw['before']}」只剩 {sw['before_after']} 次。")
    if not c["nick"]:
        return "我们怎么称呼对方", "这段对话里没有找到常用的称呼。"
    top = c["nick"][0]
    who = "me" if "me" in top["first"] else "them"
    return (f"叫得最多的是「{top['term']}」，\n一共 {fmt_int(top['me'] + top['them'])} 次",
            f"每周的称呼里各种叫法各占多少。\n它第一次出现是在 {stamp_label(c, top['first'][who]['t'])}，"
            f"是{_who(who, c)}先叫的。")


def _shift(c: dict) -> tuple:
    ups, downs = c["shift_up"], c["shift_down"]
    event = c["event"]
    if ups:
        top = ups[0]
        name = _quoted(top["word"])
        if top["before"] == 0:
            head = f"{name}之前没人说过，之后说了 {fmt_int(top['after'])} 次"
        elif top["before"] <= 5:
            head = f"{name}之前只说过 {top['before']} 次，之后说了 {fmt_int(top['after'])} 次"
        else:
            head = f"{event}之后，{name}说得是之前的 {_fold(top['ratio'], 1)} 倍"
    elif downs:
        head = (f"{event}之后，{_quoted(downs[0]['word'])}不再说了" if downs[0]["after"] == 0
                else f"{event}之后，{_quoted(downs[0]['word'])}没那么常说了")
    else:
        return f"{event}之前和之后，说法有什么不同", "空心圆是之前，实心圆是之后。"
    note = "空心圆是之前，实心圆是之后。"
    if downs:
        # 变多变少看的是「每一千条消息里出现几次」：之后话变多了，一个词的次数可能反而更多
        top = downs[0]
        if top["after"] == 0:
            tail = "之后再也没说过"
        elif top["after"] < top["before"]:
            tail = f"之后只剩 {fmt_int(top['after'])} 次"
        else:
            tail = f"之后每一千条消息里只有 {top['rate_after']:.0f} 次"
        lead = "不再说的是" if top["after"] == 0 else "没那么常说的是"
        note = f"{lead}{_quoted(top['word'])}：之前 {fmt_int(top['before'])} 次，{tail}。"
        if len(downs) > 1 and downs[1]["after"] < downs[1]["before"]:
            note += f"\n{_quoted(downs[1]['word'])}也从 {fmt_int(downs[1]['before'])} 次掉到 {fmt_int(downs[1]['after'])} 次。"
    return head, note


def _tug(c: dict) -> tuple:
    rows = c.get("tug", [])
    if not rows:
        return "谁更多", ""
    won = [r for r in rows if r["them"] > r["me"]]
    them = c["them"]
    if not won:
        head = f"{len(rows)} 项比下来，每一项都是我更多"
    elif len(won) == len(rows):
        head = f"{len(rows)} 项比下来，每一项都是{them}更多"
    elif len(won) <= 3:
        head = f"{them}只赢了 {len(won)} 项：" + "、".join(r["label"] for r in won)
    else:
        head = f"{len(rows)} 项里，{them}赢了 {len(won)} 项"
    parts = []
    fl = c["first_last"]
    if sum(fl["last"].values()):
        parts.append(f"睡前的最后一句：我 {fl['last']['me']} 个夜里，{them} {fl['last']['them']} 个")
    by_me = next((p for p in c["pat_series"] if p[2]), None)
    by_them = next((p for p in c["pat_series"] if not p[2]), None)
    if by_me and by_them:
        if c.get("share"):                              # 发出去的版本不带拍一拍的后缀，那是两个人私下的玩笑
            parts.append(f"我拍{them} {fmt_int(by_me[1])} 次，{them}拍我 {fmt_int(by_them[1])} 次")
        else:
            parts.append(f"我拍{them} {fmt_int(by_me[1])} 次「{by_me[0]}」，{them}拍我 {fmt_int(by_them[1])} 次"
                         f"「{by_them[0]}」")
    recall = next((r for r in rows if r["key"] == "recall"), None)
    if recall:
        parts.append(f"我撤回了 {fmt_int(recall['me'])} 条，{them} {fmt_int(recall['them'])} 条")
    return head, ("。".join(parts[:2]) + "。" if parts else "")      # 小注只留前两句


def _latency(c: dict) -> tuple:
    me, them = c["lat_me"], c["lat_them"]
    if not me["n"] or not them["n"]:
        return "从收到到回", "这段对话里没有足够的一来一回，画不出等待时间。"
    if me["median"] <= 120 and me["mean"] >= 3 * max(me["median"], 1):
        head = f"我一半回复{within(me['median'])}，平均却要{c['them']}等 {fmt_seconds(me['mean'])}"
    elif them["median"] <= 120 and them["mean"] >= 3 * max(them["median"], 1):
        head = f"{c['them']}一半回复{within(them['median'])}，平均要我等 {fmt_seconds(them['mean'])}"
    else:
        pooled = np.concatenate([c["_lat"]["me"], c["_lat"]["them"]])   # 两个人所有的回复放在一起算
        head = f"我们俩的回复，一半在{within(float(np.median(pooled)))}"
    note = (f"{c['them']}回我：一半{within(them['median'])}，九成{within(them['p90'])}。\n"
            f"只算 6 小时以内、没跨过半夜的回复。")
    return head, note


def _catch(c: dict) -> tuple:
    them = c["them"]
    if not c["catch"]:
        return "口头禅也会传染", "这段对话里没找到「一个人先说、隔了一阵子另一个人也跟着说」的词。"
    top = max(c["catch"], key=lambda it: it["lag_days"])
    name = _quoted(top["word"])
    if top["lag_days"] >= 10:
        tail = (f"{top['lag_days']} 天后我才跟上" if top["adopter"] == "me"
                else f"{top['lag_days']} 天后{them}才跟上")
        head = f"{name}是{_who(top['origin'], c)}先说的，{tail}"
    else:
        head = f"{name}是{_who(top['origin'], c)}先说的，{_who(top['adopter'], c)}也跟着说"
    colors = c.get("theme_names") or {"them": "粉色", "me": "蓝色", "highlight": "橙色"}
    note = (f"每天说它的次数（7 天平均），{colors['me']}是我，{colors['them']}是{them}。\n"
            f"虚线是另一个人开始跟着说的那天。")
    return head, note


_WRITERS = {"calendar": _calendar, "volume": _volume, "clock": _clock, "calls": _calls,
            "goodnight": _goodnight, "nicknames": _nicknames, "shift": _shift, "catch": _catch,
            "latency": _latency, "tug": _tug}


def section(key: str, c: dict) -> dict:
    """某一节的文字：kicker（名字）、headline（大字结论）、note（图下的小注）、slug（存文件用）。"""
    headline, note = _WRITERS[key](c)
    return {"key": key, "kicker": KICKERS[key], "headline": headline, "note": note, "slug": SLUGS[key]}


def footer(c: dict) -> str:
    return f"数据来自 {fmt_int(c['h']['messages'])} 条聊天记录，只在这台电脑上生成，没有上传到任何地方"
