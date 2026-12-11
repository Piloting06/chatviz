"""只读的 SQLite 文件读取器：不执行任何 SQL，直接按文件格式读 B 树。

为什么不用 sqlite3 模块：微信给每个会话起的表名是 ``Msg_<username 的 MD5>``，
表名没法做参数绑定，而安全规范禁止用拼接的方式组装 SQL。这里改成按格式读文件，
只支持微信 4.x 用到的子集：rowid 表、叶子页 / 内部页、溢出页、变长整数与记录格式。
索引、WITHOUT ROWID 表、空闲页都不需要，遇到就跳过。

格式依据：https://www.sqlite.org/fileformat2.html
"""
from __future__ import annotations

import mmap
import re
import struct
from dataclasses import dataclass
from pathlib import Path

LEAF_TABLE, INTERIOR_TABLE = 13, 5
LEAF_INDEX, INTERIOR_INDEX = 10, 2
_TABLE_CONSTRAINTS = ("CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN")
_INT_SIZES = (0, 1, 2, 3, 4, 6, 8)
_STRIP_QUOTES = "\"'`[]"


def _varint(buf, i: int) -> tuple:
    """SQLite 变长整数：每字节低 7 位有效，第 9 字节用满 8 位。返回 (值, 新位置)。"""
    value = 0
    for _ in range(8):
        b = buf[i]
        i += 1
        value = (value << 7) | (b & 0x7F)
        if b < 0x80:
            return value, i
    return (value << 8) | buf[i], i + 1


def _record(payload: bytes) -> list:
    """把一条记录（行）解码成 Python 值的列表。"""
    header_len, i = _varint(payload, 0)
    serial_types = []
    while i < header_len:
        t, i = _varint(payload, i)
        serial_types.append(t)
    pos, values = header_len, []
    for t in serial_types:
        if t == 0:
            values.append(None)
        elif 1 <= t <= 6:
            n = _INT_SIZES[t]
            values.append(int.from_bytes(payload[pos:pos + n], "big", signed=True))
            pos += n
        elif t == 7:
            values.append(struct.unpack(">d", payload[pos:pos + 8])[0])
            pos += 8
        elif t == 8:
            values.append(0)
        elif t == 9:
            values.append(1)
        elif t >= 12 and t % 2 == 0:
            n = (t - 12) // 2
            values.append(bytes(payload[pos:pos + n]))
            pos += n
        elif t >= 13:
            n = (t - 13) // 2
            values.append(payload[pos:pos + n].decode("utf-8", "replace"))
            pos += n
        else:
            raise ValueError(f"不认识的序列类型 {t}")
    return values


def _split_top_level(text: str) -> list:
    """按最外层的逗号切开，忽略括号里和引号里的逗号。"""
    parts, depth, start, quote = [], 0, 0, ""
    for i, ch in enumerate(text):
        if quote:
            if ch == quote:
                quote = ""
        elif ch in "\"'`":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == "," and depth == 0:
            parts.append(text[start:i])
            start = i + 1
    parts.append(text[start:])
    return parts


def column_names(create_sql: str) -> list:
    """从 CREATE TABLE 语句里取出列名（按定义顺序）。"""
    body = create_sql[create_sql.index("(") + 1: create_sql.rindex(")")]
    names = []
    for definition in _split_top_level(body):
        definition = definition.strip()
        first = re.match(r"^(\"[^\"]+\"|\[[^\]]+\]|`[^`]+`|\S+)", definition)
        if not first:
            continue
        word = first.group(1).strip(_STRIP_QUOTES)
        if word.upper() in _TABLE_CONSTRAINTS:
            continue
        names.append(word)
    return names


@dataclass(frozen=True)
class Table:
    name: str
    rootpage: int
    sql: str
    columns: tuple


class SqliteFile:
    """打开一个 SQLite 数据库文件做只读访问。用 ``with`` 包起来，或者结束后调用 close()。"""

    def __init__(self, path: str | Path):
        self._file = open(path, "rb")
        self._map = mmap.mmap(self._file.fileno(), 0, access=mmap.ACCESS_READ)
        header = self._map[:100]
        if header[:16] != b"SQLite format 3\x00":
            self.close()
            raise ValueError(f"{path} 不是 SQLite 数据库文件")
        page_size = struct.unpack(">H", header[16:18])[0]
        self.page_size = 65536 if page_size == 1 else page_size
        self.usable = self.page_size - header[20]
        # sqlite_master 的全部条目：(type, name, tbl_name, rootpage, sql)
        self.objects: list = [tuple(v[:5]) for _rowid, v in self._walk(1) if len(v) >= 5]
        self.tables: dict = {t.name: t for t in self._schema()}

    def __enter__(self) -> "SqliteFile":
        return self

    def __exit__(self, *_exc) -> None:
        self.close()

    def close(self) -> None:
        self._map.close()
        self._file.close()

    # ---------- 页面 ----------
    def _page(self, pgno: int) -> bytes:
        if pgno < 1:
            raise ValueError(f"非法页号 {pgno}")
        start = (pgno - 1) * self.page_size
        return self._map[start:start + self.page_size]

    def _schema(self) -> list:
        tables = []
        for kind, name, _tbl_name, rootpage, sql in self.objects:
            if kind == "table" and isinstance(sql, str):
                tables.append(Table(name, rootpage, sql, tuple(column_names(sql))))
        return tables

    # ---------- 遍历 ----------
    def rows(self, name: str):
        """按 rowid 顺序产出某张表的所有行：(rowid, [列值…])。"""
        return self._walk(self.table(name).rootpage)

    def count(self, name: str) -> int:
        """数一张表有多少行：只读每页的页头，不解码行。"""
        return self._count(self.table(name).rootpage)

    def table(self, name: str) -> Table:
        if name not in self.tables:
            raise KeyError(f"没有这张表：{name}")
        return self.tables[name]

    def _walk(self, pgno: int):
        page = self._page(pgno)
        base = 100 if pgno == 1 else 0
        kind = page[base]
        ncells = struct.unpack(">H", page[base + 3:base + 5])[0]
        if kind == INTERIOR_TABLE:
            pointers = struct.unpack(f">{ncells}H", page[base + 12:base + 12 + 2 * ncells])
            for offset in pointers:
                yield from self._walk(struct.unpack(">I", page[offset:offset + 4])[0])
            yield from self._walk(struct.unpack(">I", page[base + 8:base + 12])[0])   # 最右边的子树
        elif kind == LEAF_TABLE:
            pointers = struct.unpack(f">{ncells}H", page[base + 8:base + 8 + 2 * ncells])
            for offset in pointers:
                yield self._leaf_cell(page, offset)
        elif kind in (2, 10):
            return                                   # 索引页，用不到
        else:
            raise ValueError(f"第 {pgno} 页的类型非法（{kind}），文件可能损坏")

    def _count(self, pgno: int) -> int:
        page = self._page(pgno)
        base = 100 if pgno == 1 else 0
        kind = page[base]
        ncells = struct.unpack(">H", page[base + 3:base + 5])[0]
        if kind == INTERIOR_TABLE:
            pointers = struct.unpack(f">{ncells}H", page[base + 12:base + 12 + 2 * ncells])
            children = [struct.unpack(">I", page[o:o + 4])[0] for o in pointers]
            children.append(struct.unpack(">I", page[base + 8:base + 12])[0])
            return sum(self._count(child) for child in children)
        if kind == LEAF_TABLE:
            return ncells
        return 0

    # ---------- 索引 B 树 ----------
    # 只用到「第一列是整数」的索引（微信的发送人索引）。索引页里除了键和行号没有别的内容。
    # 内部索引页（类型 10）的单元本身就是一条索引项，所以查找和遍历都要把它算上。

    def _index_cell(self, page: bytes, offset: int, interior: bool) -> tuple:
        """返回 (左边子页号或 None, 记录起始位置)。"""
        if interior:
            return struct.unpack(">I", page[offset:offset + 4])[0], _varint(page, offset + 4)[1]
        return None, _varint(page, offset)[1]

    def _first_int(self, page: bytes, record_at: int):
        """只解码记录的第一个字段（整数），其余字段跳过。值从「记录头长度」之后开始。"""
        header_len, i = _varint(page, record_at)
        serial_type, _ = _varint(page, i)
        if 1 <= serial_type <= 6:
            n = _INT_SIZES[serial_type]
            at = record_at + header_len
            return int.from_bytes(page[at:at + n], "big", signed=True)
        return 0 if serial_type == 8 else 1 if serial_type == 9 else None

    def index_has(self, root: int, key: int) -> bool:
        """索引里是否存在第一列等于 key 的条目。只沿着一条路径往下走，不遍历整棵树。"""
        pgno = root
        while pgno:
            page = self._page(pgno)
            kind = page[0]
            ncells = struct.unpack(">H", page[3:5])[0]
            if kind == INTERIOR_INDEX:
                pointers = struct.unpack(f">{ncells}H", page[12:12 + 2 * ncells])
                nxt = struct.unpack(">I", page[8:12])[0]
                for offset in pointers:
                    child, at = self._index_cell(page, offset, True)
                    value = self._first_int(page, at)
                    if value == key:
                        return True
                    if value is not None and value > key:
                        nxt = child
                        break
                pgno = nxt
            elif kind == LEAF_INDEX:
                pointers = struct.unpack(f">{ncells}H", page[8:8 + 2 * ncells])
                return any(self._first_int(page, self._index_cell(page, o, False)[1]) == key for o in pointers)
            else:
                return False
        return False

    def index_keys(self, root: int):
        """按顺序产出索引第一列的全部取值（含重复）。"""
        yield from self._index_keys(root)

    def _index_keys(self, pgno: int):
        page = self._page(pgno)
        kind = page[0]
        ncells = struct.unpack(">H", page[3:5])[0]
        if kind == INTERIOR_INDEX:
            pointers = struct.unpack(f">{ncells}H", page[12:12 + 2 * ncells])
            for offset in pointers:
                child, at = self._index_cell(page, offset, True)
                yield from self._index_keys(child)
                yield self._first_int(page, at)
            yield from self._index_keys(struct.unpack(">I", page[8:12])[0])
        elif kind == LEAF_INDEX:
            pointers = struct.unpack(f">{ncells}H", page[8:8 + 2 * ncells])
            for offset in pointers:
                yield self._first_int(page, self._index_cell(page, offset, False)[1])

    def _leaf_cell(self, page: bytes, offset: int) -> tuple:
        payload_len, i = _varint(page, offset)
        rowid, i = _varint(page, i)
        usable = self.usable
        max_local = usable - 35
        if payload_len <= max_local:
            return rowid, _record(page[i:i + payload_len])
        # 超长记录：本页只放一部分，其余在溢出页链上
        min_local = ((usable - 12) * 32 // 255) - 23
        local = min_local + ((payload_len - min_local) % (usable - 4))
        if local > max_local:
            local = min_local
        payload = bytearray(page[i:i + local])
        nxt = struct.unpack(">I", page[i + local:i + local + 4])[0]
        while nxt and len(payload) < payload_len:
            chunk = self._page(nxt)
            nxt = struct.unpack(">I", chunk[:4])[0]
            payload += chunk[4:4 + min(usable - 4, payload_len - len(payload))]
        return rowid, _record(bytes(payload))
