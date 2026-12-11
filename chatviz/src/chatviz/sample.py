"""生成一份示例聊天：没有真实数据时用它试效果、跑测试。故事是编的，可以按关系换口味。"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .model import DEFAULT_TZ, Chat

# (谁先说的词, 另一个人从第几天开始说)：用来演示「口头禅的传染」
CATCHPHRASES = [("嘿嘿", "me", 40), ("呜呜呜", "me", 62), ("哦哦", "them", 31), ("哈哈哈", "them", 48)]

# 各种关系的口味：几点聊、每天聊多少、电话多不多、谁先开口（正数偏向我，负数偏向对方）、周末是不是更多
PROFILES = {
    "情侣": dict(hours=(7, 25), peak=(12.5, 2.5), evening=(22, 6, 1.6), mean=(700, 1050), bump=True,
                 calls=2.2, call_len=45, sticker=0.15, first=0.61, last=0.68, weekend=1.0, goodnight=0.85),
    "朋友": dict(hours=(8, 24), peak=(13, 3), evening=(21.5, 4, 1.5), mean=(260, 340), bump=True,
                 calls=0.5, call_len=15, sticker=0.12, first=0.0, last=0.0, weekend=1.4, goodnight=0.4),
    "家人": dict(hours=(6, 23), peak=(8, 1.2), evening=(20, 2.0, 1.6), mean=(90, 150), bump=True,
                 calls=0.6, call_len=50, sticker=0.04, first=-0.8, last=0.5, weekend=1.3, goodnight=0.7),
    "同事": dict(hours=(8, 22), peak=(10.5, 3), evening=(15.5, 3, 1.0), mean=(220, 220), bump=False,
                 calls=0.4, call_len=8, sticker=0.03, first=0.55, last=0.5, weekend=0.08, goodnight=0.3),
}
WORDS = {
    "情侣": (("笨蛋", "大笨蛋", "小可爱", "在干嘛", "咋啦", "不理我"), ("嘻嘻", "讨厌你", "没事呀", "为什么", "和你说"),
          ("宝宝", "早安", "不知道", "我喜欢"), ("我爱你", "喜欢你", "好想你", "抱抱", "亲亲")),
    "朋友": (("兄弟", "在干嘛", "咋啦", "走不走", "上号", "笑死"), ("哈哈哈", "牛", "走啊", "等我", "离谱", "笑死"),
          ("不知道", "周末", "游戏", "吃饭"), ()),
    "家人": (("知道了", "好", "吃过了", "在忙", "放心"), ("吃饭了吗", "多穿点", "注意身体", "早点睡", "到家说一声"),
          ("晚安", "早点睡"), ()),
    "同事": (("收到", "好的", "稍等", "发你了", "在看"), ("辛苦了", "这个急", "明天要", "开会", "收到"),
          ("好的", "收到"), ()),
}
PAT_SUFFIX = {"情侣": ("并递了一杯奶茶", "并催我去早睡"), "朋友": ("并问在不在", "催我上号"),
              "家人": ("并说注意身体", "催我早点睡"), "同事": ("并说辛苦了", "催我回消息")}


def make_chat(days: int = 125, seed: int = 7, together_day: int = 55,
              start: str = "2026-03-01", tz: str = DEFAULT_TZ, relation: str = "情侣") -> Chat:
    """返回一段编出来的双人对话。情侣、朋友、家人会有一个「之后话变多」的日子（默认第 55 天），同事没有。"""
    profile = PROFILES.get(relation, PROFILES["情侣"])
    mine, theirs, both, love = WORDS.get(relation, WORDS["情侣"])
    rng = np.random.default_rng(seed)
    day0 = pd.Timestamp(start, tz=tz)
    clock_minutes = np.arange(profile["hours"][0] * 3600, profile["hours"][1] * 3600, 60)
    clock = rng.choice(clock_minutes, size=4000, p=_hour_weights(clock_minutes, profile)) / 86400
    records = []
    for d in range(days):
        after = d >= together_day and profile["bump"]
        weekend = (day0 + pd.Timedelta(days=d)).day_of_week >= 5
        mean = profile["mean"][1 if after else 0] * (profile["weekend"] if weekend else 1.0)
        n = int(rng.negative_binomial(3, 3 / (3 + mean)))
        times = np.sort(day0 + pd.to_timedelta(d + clock[:max(n, 1)], unit="D"))
        sender = rng.choice(["me", "them"])
        run = int(rng.geometric(0.45))
        goodnight = _goodnight_slot(rng, times, profile["goodnight"])
        for i, ts in enumerate(times):
            if i >= run:
                sender, run = "them" if sender == "me" else "me", i + int(rng.geometric(0.45))
            forced = _pick(rng, profile["first"] if i == 0 else profile["last"] if i == len(times) - 1 else 0.0)
            who = ("me" if forced else "them") if forced is not None else sender
            if i == goodnight:
                records.append((int(ts.timestamp()), who, "text", "晚安", 0))
                continue
            records.append((int(ts.timestamp()), who, *_message(rng, who, d, after, relation, mine, theirs, both, love)))
    for _ in range(int(days * profile["calls"])):          # 电话：隔三差五一通
        ts = day0 + pd.to_timedelta(rng.integers(0, days) + rng.uniform(0.6, 0.95), unit="D")
        sec = int(min(rng.lognormal(np.log(profile["call_len"] * 60), 0.7), 4 * 3600))
        records.append((int(ts.timestamp()), "me" if rng.random() < 0.6 else "them", "call",
                        f"通话时长 {sec // 60:02d}:{sec % 60:02d}", sec))
    by_me, by_them = PAT_SUFFIX.get(relation, PAT_SUFFIX["情侣"])
    for _ in range(int(days * 12 * (0.4 if relation != "情侣" else 1))):   # 拍一拍
        ts = day0 + pd.to_timedelta(rng.integers(0, days) + rng.uniform(0.3, 0.98), unit="D")
        is_me = rng.random() < 0.8
        records.append((int(ts.timestamp()), "me" if is_me else "them", "system",
                        f'我拍了拍 "对方" {by_me}' if is_me else f'"对方" 拍了拍我{by_them}', 0))
    return Chat.from_records(records, tz=tz, title="示例")


def _pick(rng, chance: float):
    """一句话固定由谁来说：chance 为正偏向我、为负偏向对方，绝对值是固定的概率；返回 None 就按随机的发送人。"""
    if not chance or rng.random() >= abs(chance):
        return None
    return chance > 0


def _hour_weights(minutes: np.ndarray, profile: dict) -> np.ndarray:
    hour = minutes / 3600
    weight = (np.exp(-((hour - profile["peak"][0]) ** 2) / profile["peak"][1])
              + profile["evening"][2] * np.exp(-((hour - profile["evening"][0]) ** 2) / profile["evening"][1]))
    return weight / weight.sum()


def _goodnight_slot(rng, times, chance: float) -> int:
    """这一夜在第几条消息道晚安：多半是最后两三条；三成的夜晚说完又聊了很久。没说的返回 -1。"""
    if len(times) < 20 or rng.random() > chance:
        return -1
    if rng.random() < 0.3:                     # 说完没去睡：这一句之后还要聊半小时、十条以上
        last = int(np.searchsorted(times, times[-1] - pd.Timedelta(minutes=30), side="right")) - 1
        first = max(int(len(times) * 0.4), 0)
        if first <= last and len(times) - 1 - last >= 10:
            return int(rng.integers(first, last))
    return len(times) - 1 - int(rng.integers(0, 3))


def _message(rng, who: str, day: int, after: bool, relation: str, mine, theirs, both, love) -> tuple:
    if who == "me" and rng.random() < (0.004 if relation != "家人" else 0.001):
        return "text", "对不起", 0
    roll = rng.random()
    profile = PROFILES.get(relation, PROFILES["情侣"])
    if roll < profile["sticker"]:
        return "sticker", "", 0
    if roll < profile["sticker"] + 0.03:
        return "image", "", 0
    pool = [*both, *(mine if who == "me" else theirs), *(love * (4 if after else 1))]
    for word, origin, adopt_day in CATCHPHRASES:
        if who == origin or day >= adopt_day:
            pool += [word] * 12
    return "text", str(rng.choice(pool)), 0
