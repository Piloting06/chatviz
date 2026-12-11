"""各种关系：情侣、朋友、家人、同事，也可以自己起名字。

关系只影响三件事：纪念日叫什么（「在一起」还是「认识」）、图里怎么称呼对方、默认去找哪些称呼词；
另外决定要不要那些只适合情侣的结论（比如「我爱你」是谁先说的）。
其余的结论——日历、谁先开口、回复速度、晚安之后、口头禅的传染、谁更多——对哪种关系都成立。
"""
from __future__ import annotations

from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Relation:
    key: str                     # 情侣 / 朋友 / 家人 / 同事 / 自定义
    them: str                    # 没填 them 时，图里怎么称呼对方
    event: str | None = None     # 纪念日在文案里叫什么；None 表示这种关系默认没有纪念日
    romance: bool = False        # 要不要「谁先说我爱你」这类只适合情侣的结论
    terms: tuple = ()            # 默认去找的称呼词


RELATIONS = {
    "情侣": Relation(
        "情侣", "你", "在一起", True,
        ("宝宝", "宝贝", "老婆", "老公", "亲爱的", "傻瓜", "笨蛋", "猪猪", "小狗", "小猫",
         "小宝", "大宝", "崽崽", "狗子", "小笨蛋", "大笨蛋", "小可爱", "小心肝", "小祖宗",
         "夫人", "先生", "师傅", "同学", "哥哥", "姐姐", "妹妹", "弟弟", "宝贝儿")),
    "朋友": Relation(
        "朋友", "你", "认识", False,
        ("兄弟", "姐妹", "老铁", "哥们", "死党", "大佬", "宝子", "集美", "老哥", "老姐", "姐妹们", "兄弟们")),
    "家人": Relation(
        "家人", "家人", None, False,
        ("老妈", "老爸", "妈妈", "爸爸", "母亲大人", "父亲大人", "老娘", "老爷子", "奶奶", "爷爷",
         "儿子", "闺女", "丫头", "臭小子", "小祖宗")),
    "同事": Relation(
        "同事", "同事", None, False,
        ("老师", "老板", "领导", "大佬", "大神", "老哥", "老姐", "小姐姐", "小哥哥", "老板娘")),
}

_ALIASES = {
    "情侣": "恋人 爱人 对象 男朋友 女朋友 男友 女友 夫妻 老公 老婆 情侣",
    "朋友": "朋友 好友 闺蜜 兄弟 哥们 同学 室友 搭子 死党 网友 友情 友谊",
    "家人": "家人 家庭 亲人 亲情 父母 爸妈 子女 长辈 亲戚",
    "同事": "同事 工作 领导 客户 老师 师生 上司 同行",
}
_FAMILY_WORDS = ("妈妈", "爸爸", "老爸", "老妈", "母亲", "父亲", "爷爷", "奶奶", "外公", "外婆", "姥姥", "姥爷",
                 "儿子", "女儿", "闺女", "叔叔", "阿姨", "舅舅", "姑姑")


def resolve(name: str | None) -> Relation:
    """按名字找关系。认识的名字（含常见说法，比如「闺蜜」「爸妈」）归到对应的那一类；
    不认识的当成自定义：图里就用这个名字称呼对方，比如「关系：搭子」。"""
    if not name:
        return RELATIONS["情侣"]
    key = str(name).strip()
    if key in RELATIONS:
        return RELATIONS[key]
    for match, aliases in _ALIASES.items():
        if key in aliases.split():
            return RELATIONS[match]
    if key in _FAMILY_WORDS:                           # 「关系：妈妈」→ 按家人处理，图里就叫「妈妈」
        return replace(RELATIONS["家人"], them=key)
    return Relation("自定义", key)
