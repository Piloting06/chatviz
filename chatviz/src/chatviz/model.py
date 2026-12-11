"""聊天记录的统一表示：不管数据来自微信数据库、JSON 还是 CSV，进入分析前都变成一张表。"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

SENDERS = ("me", "them")
COLS = ["ts", "sender", "kind", "text", "call_sec"]
DEFAULT_TZ = "Asia/Shanghai"


@dataclass
class Chat:
    """一段双人对话。`frame` 的每一行是一条消息：

    ts        带时区的时间戳
    sender    "me"（报告的主人公）或 "them"（对方）
    kind      text / sticker / image / voice / video / file / link / app / system / call / other
    text      解码后的文字；媒体类消息为占位符，通话为原始标签
    call_sec  通话时长（秒），非通话为 0
    """

    frame: pd.DataFrame
    me: str = "我"
    them: str = "你"
    tz: str = DEFAULT_TZ
    title: str = ""

    @classmethod
    def from_records(cls, records, *, me: str = "我", them: str = "你",
                     tz: str = DEFAULT_TZ, title: str = "") -> "Chat":
        df = pd.DataFrame(records, columns=COLS)
        df["ts"] = pd.to_datetime(df["ts"], unit="s", utc=True, errors="coerce").dt.tz_convert(tz)
        df["call_sec"] = pd.to_numeric(df["call_sec"], errors="coerce").fillna(0).astype("int64")
        df["text"] = df["text"].fillna("").astype(str)
        df["kind"] = df["kind"].fillna("other")
        df["sender"] = df["sender"].where(df["sender"].isin(SENDERS), "other")
        df = df[df["ts"].notna() & df["sender"].isin(SENDERS)]
        return cls(df.sort_values("ts", kind="stable").reset_index(drop=True),
                   me=me, them=them, tz=tz, title=title)

    # ---------- 读写 ----------
    def to_json(self, path: str | Path) -> Path:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        rows = [
            [int(ts.timestamp()), s, k, t, int(c)]
            for ts, s, k, t, c in zip(self.frame["ts"], self.frame["sender"], self.frame["kind"],
                                      self.frame["text"], self.frame["call_sec"])
        ]
        payload = {"format": "chatviz/v1", "tz": self.tz, "me": self.me, "them": self.them,
                   "title": self.title, "columns": COLS, "rows": rows}
        tmp = path.with_name(path.name + ".part")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(path)
        return path

    @classmethod
    def from_json(cls, path: str | Path) -> "Chat":
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
        if payload.get("format") != "chatviz/v1":
            raise ValueError(f"{path} 不是 chatviz/v1 格式")
        records = [dict(zip(payload["columns"], r)) for r in payload["rows"]]
        return cls.from_records(records, me=payload.get("me", "我"), them=payload.get("them", "你"),
                                tz=payload.get("tz", DEFAULT_TZ), title=payload.get("title", ""))

    # ---------- 常用视图 ----------
    @property
    def dates(self) -> pd.Series:
        """每条消息所在的日子（去掉时分秒）。"""
        return self.frame["ts"].dt.normalize()

    def slice(self, start=None, end=None) -> pd.DataFrame:
        """取 [start, end] 两个日期之间的消息（含两端）。"""
        df = self.frame
        if start is not None:
            df = df[df["ts"] >= pd.Timestamp(start, tz=self.tz)]
        if end is not None:
            df = df[df["ts"] < pd.Timestamp(end, tz=self.tz) + pd.Timedelta(days=1)]
        return df

    def count(self, start=None, end=None) -> int:
        return len(self.slice(start, end))
