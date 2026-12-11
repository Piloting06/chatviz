"""读取各种来源的聊天记录，统一成 Chat。

支持三种来源：
  * chatviz/v1 JSON（标准导出格式，适合跨平台与分享协作）
  * 通用 CSV（timestamp / sender / kind / text / duration）
  * 本机已导出的 SQLite 聊天库目录（只读本地文件）

微信库一律通过 sqlitefile 按文件格式读取：这个模块里没有 SQL，也不需要算哈希。
"""
from __future__ import annotations

import html
import re
from itertools import islice
from pathlib import Path

import pandas as pd

from .model import DEFAULT_TZ, Chat
from .sqlitefile import SqliteFile

ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"

# 微信 4.x 的消息类型：local_type 的低 32 位是类型，高 32 位是子类型
T_TEXT, T_IMAGE, T_VOICE, T_VIDEO, T_STICKER, T_LOCATION, T_APP, T_VOIP = 1, 3, 34, 43, 47, 48, 49, 50
T_SYSTEM, T_REVOKE = 10000, 10002
APP_KINDS = {5: "link", 6: "file", 33: "app", 36: "app", 51: "link", 57: "text",
             62: "system", 63: "link", 92: "link", 2000: "app", 2001: "app"}

_TITLE = re.compile(r"<title>(.*?)</title>", re.S)
_TAG = re.compile(r"<[^>]+>")
_CALL_DURATION = re.compile(r"通话时长[^\d]{0,6}(?:(\d{1,2}):)?(\d{1,2}):(\d{2})")

# 不是真人的会话，列联系人时直接跳过
_NON_PERSON = ("weixin", "filehelper", "fmessage", "medianote", "floatbottle", "newsapp",
               "weixinreminder", "mphelper", "qmessage", "tmessage", "qqmail", "qqsafe",
               "wxfilehelper", "brandsessionholder", "officialaccounts",
               "notification_messages", "profilephoto")


# ---------------------------------------------------------------
# 正文解码
# ---------------------------------------------------------------

def _decompress(raw: bytes) -> str:
    try:
        import zstandard
        # WCDB 写出的 zstd 帧不一定带原文长度，所以用流式接口
        return zstandard.ZstdDecompressor().decompressobj().decompress(raw).decode("utf-8", "replace")
    except Exception:
        return raw.decode("utf-8", "replace")


def decode_content(raw, ct=None) -> str:
    """WCDB 的列：WCDB_CT_ 标记为 4 表示 zstd；有的行没有标记但以 zstd 魔数开头。"""
    if raw is None:
        return ""
    if isinstance(raw, str):
        return raw
    if ct == 4 or raw[:4] == ZSTD_MAGIC:
        return _decompress(raw)
    return raw.decode("utf-8", "replace")


def xml_title(xml: str) -> str:
    """应用类消息把人能读的文字放在 <title> 里。"""
    m = _TITLE.search(xml)
    return html.unescape(m.group(1)).strip() if m else ""


# ---------------------------------------------------------------
# 消息分类
# ---------------------------------------------------------------

def call_seconds(text: str) -> int:
    """从「通话时长 03:24」这类文本里解析出秒数；未接通/取消返回 0。"""
    m = _CALL_DURATION.search(text)
    if not m:
        return 0
    hours, minutes, seconds = (int(g) if g else 0 for g in m.groups())
    return hours * 3600 + minutes * 60 + seconds


_VOIP_MSG = re.compile(r"<msg><!\[CDATA\[(.*?)\]\]></msg>", re.S)


def voip_text(xml: str) -> str:
    """微信 4.x 的通话记录：人能读的那一句在 <msg> 的 CDATA 里。"""
    m = _VOIP_MSG.search(xml)
    return html.unescape(m.group(1)).strip() if m else ""


def classify(msg_type: int, sub_type: int, text: str) -> tuple:
    """返回 (kind, text, call_sec)。通话记录的 text 保留原始标签（通话时长 / 已取消 / 无应答…）。"""
    if msg_type == T_TEXT:
        return "text", text, 0
    if msg_type == T_IMAGE:
        return "image", "", 0
    if msg_type == T_VOICE:
        return "voice", "", 0
    if msg_type == T_VIDEO:
        return "video", "", 0
    if msg_type == T_STICKER:
        return "sticker", "", 0
    if msg_type == T_LOCATION:
        return "app", "", 0
    if msg_type == T_VOIP:
        return "call", text, call_seconds(voip_text(text) or text)
    if msg_type == T_APP:
        title = xml_title(text)
        if sub_type == 50 or "voipmsg" in text[:600] or "通话时长" in voip_text(text):
            # text 保留整段原始内容：人话在 <msg> 里，方向/视频/时长等机器字段在 <title> 里
            return "call", text, call_seconds(voip_text(text) or text)
        if sub_type == 57:                       # 引用回复：自己说的话就是 title
            return "text", title, 0
        if sub_type == 62:                       # 拍一拍
            return "system", title, 0
        return APP_KINDS.get(sub_type, "app"), title, 0
    if msg_type in (T_SYSTEM, T_REVOKE):
        plain = html.unescape(_TAG.sub("", text)).strip() if text.startswith("<") else text
        return "system", plain, 0
    return "other", "", 0


# ---------------------------------------------------------------
# 解密后的微信库：找到表
# ---------------------------------------------------------------

def shards(db_dir: Path) -> list:
    """message_0.db、message_1.db … 按编号排序（10 排在 2 后面）。"""
    found = []
    for path in (Path(db_dir) / "message").glob("message_*.db"):
        m = re.search(r"(\d+)\.db$", path.name)
        if m:
            found.append((int(m.group(1)), path))
    return [path for _, path in sorted(found)]


def _pick(sf: SqliteFile, table: str, columns) -> list:
    """按列名取出一整张表，返回 [{列名: 值, …}, …]；表里没有的列取出 None。"""
    spec = sf.table(table)
    index = [spec.columns.index(c) if c in spec.columns else -1 for c in columns]
    return [{c: (values[i] if 0 <= i < len(values) else None) for c, i in zip(columns, index)}
            for _rowid, values in sf.rows(table)]


def _names(sf: SqliteFile) -> tuple:
    """Name2Id 里的 (行号 → 用户名, 用户名集合)。"""
    if "Name2Id" not in sf.tables:
        return {}, frozenset()
    at = sf.table("Name2Id").columns.index("user_name")
    by_id = {rowid: values[at] for rowid, values in sf.rows("Name2Id")}
    return by_id, frozenset(by_id.values())


def _sender_ids(sf: SqliteFile, username: str) -> list:
    """Name2Id 里 username 对应的行号（也就是消息表里 real_sender_id 的取值）。"""
    return [rowid for rowid, name in _names(sf)[0].items() if name == username]


def _sender_indexes(sf: SqliteFile) -> dict:
    """微信给每张消息表建的「按发送人」索引：{消息表名: 索引根页}。"""
    return {table: root for kind, name, table, root, _sql in sf.objects
            if kind == "index" and root and name == table + "_SENDERID"}


_GROUP_PREFIX = re.compile(r"^([^\s:]{1,120}):\n")


def _looks_like_group(sf: SqliteFile, table: str, names: frozenset) -> bool:
    """群聊的消息正文以「发送人用户名:」开头，私聊没有。只看这张表最前面的几十条。"""
    column = sf.table(table).columns
    at, ct = column.index("message_content"), column.index("WCDB_CT_message_content")
    hits = total = 0
    for _rowid, v in islice(sf.rows(table), 40):
        m = _GROUP_PREFIX.match(decode_content(v[at], v[ct]))
        total += 1
        hits += bool(m and m.group(1) in names)
    return total > 0 and hits / total >= 0.5


def find_chat_table(sf: SqliteFile, username: str) -> str:
    """在这个分片里找出和 username 私聊的那张消息表；没有就返回 ""。

    微信的表名是 username 的 MD5，但没必要去算它：每张消息表都有「按发送人」的索引，
    先在 Name2Id 里查到 username 的行号，再到各个索引里找这个号就行。
    索引里只有发送人号和行号；含这个人的表（私聊 + 共同所在的群）再看最前面几条，
    把正文带「发送人:」前缀的群聊排掉。
    """
    ids = _sender_ids(sf, username)
    if not ids:
        return ""
    by_id, names = _names(sf)
    candidates = [(sf.count(table), table)
                  for table, root in _sender_indexes(sf).items()
                  if any(sf.index_has(root, i) for i in ids)
                  and not _looks_like_group(sf, table, names)]
    return max(candidates)[1] if candidates else ""


# ---------------------------------------------------------------
# 解密后的微信库：联系人与消息
# ---------------------------------------------------------------

def _contacts(db_dir: Path) -> list:
    """contact.db 里的 (username, 备注, 昵称)。"""
    path = Path(db_dir) / "contact" / "contact.db"
    if not path.exists():
        return []
    with SqliteFile(path) as sf:
        if "contact" not in sf.tables:
            return []
        return [(r["username"], r["remark"] or "", r["nick_name"] or "")
                for r in _pick(sf, "contact", ("username", "remark", "nick_name"))]


def resolve_contact(db_dir: Path, contact: str) -> tuple:
    """按 username / 备注 / 昵称 找到联系人，返回 (username, 显示名)。"""
    rows = _contacts(db_dir)
    by_username = {r[0]: r for r in rows}
    if contact in by_username:
        return contact, by_username[contact][1] or by_username[contact][2] or contact
    for key in (1, 2):                              # 先精确匹配备注，再精确匹配昵称
        hit = [r for r in rows if r[key] == contact]
        if len(hit) == 1:
            return hit[0][0], hit[0][1] or hit[0][2] or hit[0][0]
    hit = [r for r in rows if contact in (r[1] or "") + (r[2] or "")]
    if len(hit) == 1:
        return hit[0][0], hit[0][1] or hit[0][2] or hit[0][0]
    names = sorted({(r[1] or r[2] or r[0]) for r in hit})[:12] if hit else []
    raise ValueError(f"没找到唯一的联系人「{contact}」。" + (f"相近的有：{names}" if names else "") +
                     "\n先用 `chatviz contacts` 看看备注名。")


def list_contacts(db_dir: Path, limit: int = 80) -> pd.DataFrame:
    """列出最近有来往的私聊联系人：显示名、最后聊天时间、消息条数。"""
    db_dir = Path(db_dir)
    display = {r[0]: (r[1] or r[2] or r[0]) for r in _contacts(db_dir)}
    session_db = db_dir / "session" / "session.db"
    if not session_db.exists():
        raise FileNotFoundError(f"没找到 {session_db}")
    with SqliteFile(session_db) as sf:
        sessions = sorted(((r["username"], int(r["last_timestamp"]))
                           for r in _pick(sf, "SessionTable", ("username", "last_timestamp"))
                           if r["username"] and r["last_timestamp"]), key=lambda s: -s[1])
    wanted = [u for u, _t in sessions if not (u.endswith("@chatroom") or u.startswith("gh_")
                                              or "@" in u or u in _NON_PERSON)][:limit]

    counts = dict.fromkeys(wanted, 0)
    for shard in shards(db_dir):
        with SqliteFile(shard) as sf:
            for username in wanted:
                table = find_chat_table(sf, username)
                if table:
                    counts[username] += sf.count(table)

    return pd.DataFrame([{
        "name": display.get(u, u),
        "last": pd.Timestamp(t, unit="s", tz="UTC").tz_convert(DEFAULT_TZ).strftime("%Y-%m-%d %H:%M"),
        "messages": counts[u],
    } for u, t in sessions if u in counts])


def read_wechat(db_dir: Path, contact: str, *, tz: str = DEFAULT_TZ,
                me: str = "我", them: str = "你") -> Chat:
    """把和某个联系人的全部消息读成 Chat。只读，不改任何文件，也不读别人的会话。"""
    db_dir = Path(db_dir)
    username, display = resolve_contact(db_dir, contact)

    rows = []          # (create_time, server_id, sender_id, 发送人名, local_type, content, ct, compress)
    found = []
    for shard in shards(db_dir):
        with SqliteFile(shard) as sf:
            table = find_chat_table(sf, username)
            if not table:
                continue
            found.append(shard.name + ":" + table)
            at = sf.table("Name2Id").columns.index("user_name") if "Name2Id" in sf.tables else -1
            name_of = ({rowid: values[at] for rowid, values in sf.rows("Name2Id")} if at >= 0 else {})
            column = {c: i for i, c in enumerate(sf.table(table).columns)}
            ct_at, cc_at = column.get("WCDB_CT_message_content"), column.get("compress_content")
            for _rowid, v in sf.rows(table):
                sender_id = v[column["real_sender_id"]]
                rows.append((v[column["create_time"]], v[column["server_id"]], sender_id,
                             name_of.get(sender_id), v[column["local_type"]], v[column["message_content"]],
                             v[ct_at] if ct_at is not None else None,
                             v[cc_at] if cc_at is not None else None))
    if not rows:
        raise ValueError(f"这台 Mac 的微信里没有和「{display}」的聊天记录。"
                         "手机上的记录要先「迁移到电脑」，再重新导出。")

    # Name2Id 里查不到名字的行，用同一张表里已经认出来的「对方 id」兜底
    their_ids = {row[2] for row in rows if row[3] == username}
    seen, records = set(), []
    for create_time, server_id, sender_id, name, local_type, content, ct, compress in rows:
        key = (server_id, create_time, sender_id)
        if server_id and key in seen:
            continue
        seen.add(key)
        is_them = name == username or (name is None and sender_id in their_ids)
        msg_type = local_type & 0xFFFFFFFF
        sub_type = (local_type >> 32) & 0xFFFFFFFF
        kind, text, call_sec = classify(msg_type, sub_type, decode_content(content, ct))
        if compress is not None:     # 应用消息的完整 XML 有时在 compress_content 里
            alt = classify(msg_type, sub_type, decode_content(compress))
            if alt[2] > call_sec or (not text and alt[1]):
                kind, text, call_sec = alt
        records.append((int(create_time), "them" if is_them else "me", kind, text, int(call_sec)))
    records.sort(key=lambda r: r[0])
    return Chat.from_records(records, me=me, them=them, tz=tz, title=display)


# ---------------------------------------------------------------
# JSON / CSV
# ---------------------------------------------------------------

def load_any(path: str | Path, **kw) -> Chat:
    path = Path(path)
    if path.is_dir():
        contact = kw.pop("contact", None)
        if not contact:
            raise ValueError("数据是一个账号目录时，要用 --contact 指定是和谁的聊天"
                             "（有哪些人可以选，用 chatviz contacts --db <目录> 看）。")
        return read_wechat(path, contact, **kw)
    kw.pop("contact", None)
    if path.suffix.lower() == ".json":
        return Chat.from_json(path)
    if path.suffix.lower() == ".csv":
        return load_csv(path, **kw)
    raise ValueError(f"不认识的输入：{path}（支持目录、.json、.csv）")


_TIME_COLS = ("ts", "time", "create_time", "timestamp", "时间", "日期时间", "消息时间")
_SENDER_COLS = ("sender", "is_sender", "from", "发送人", "发送者", "方向")
_TEXT_COLS = ("text", "content", "消息", "内容", "消息内容")

_ME_VALUES = {"1", "true", "me", "我", "is_me", "self", "out", "发送", "我方"}


def load_csv(path: str | Path, *, me_name: str | None = None, tz: str = DEFAULT_TZ) -> Chat:
    """通用 CSV。自动认时间 / 发送方 / 内容三列；发送方列可以是 0/1，也可以是名字。"""
    df = pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    lower = {c.lower(): c for c in df.columns}

    def pick(candidates):
        return next((lower[c] for c in candidates if c in lower), None)

    t_col, s_col, x_col = pick(_TIME_COLS), pick(_SENDER_COLS), pick(_TEXT_COLS)
    if not (t_col and s_col and x_col):
        raise ValueError(f"CSV 里认不清需要的列。现有列：{list(df.columns)}\n"
                         "需要：时间（ts/time/时间…）、发送方（sender/is_sender/…）、内容（text/content/…）")
    times = pd.to_datetime(df[t_col], errors="coerce", utc=True)
    if times.isna().mean() > 0.5:                   # 去掉了时区信息的本地时间，按 tz 补上
        times = pd.to_datetime(df[t_col], errors="coerce").dt.tz_localize(tz).dt.tz_convert("UTC")
    ts = (times.view("int64") // 10**9).where(times.notna(), 0)

    def who(value: str) -> str:
        v = value.strip()
        if v.lower() in _ME_VALUES:
            return "me"
        if v == "" or v in ("0", "them", "你"):
            return "them"
        return "them" if (me_name and v != me_name) else "me"

    records = [(int(t), who(s), "text", x, 0)
               for t, s, x in zip(ts, df[s_col], df[x_col]) if t]
    return Chat.from_records(records, tz=tz)
