"""聊天数据放在哪、权限多严。

解密出来的数据库、导出的聊天记录都是明文，所以不放在项目目录里（项目目录容易被一起打包、同步、发给别人），
而是放在当前用户自己的数据目录下，而且只有本人能读：

  macOS     ~/Library/Application Support/chatviz/
  Windows   %LOCALAPPDATA%\\chatviz\\
  其它      ~/.local/share/chatviz/

下面分两样：decrypted/（解密出的库，一个账号一个目录）、exports/（导出的 JSON）。
生成好的图片还是放在项目的 out/ 里（要能找得到），但权限同样收成只有本人能读。

这个模块只用到标准库，导出工具在系统自带的 Python 3.9 下也要能导入它。
"""
from __future__ import annotations

import contextlib
import os
import shutil
import sys
import tempfile
from pathlib import Path

APP = "chatviz"


def root() -> Path:
    """数据根目录（不保证已经存在）。"""
    if sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    elif sys.platform.startswith("win"):
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    return base / APP


def private_dir(path) -> Path:
    """建一个目录（连同上级），并把它的权限收成只有本人能进。Windows 上靠用户目录本身的权限，不用另设。

    这个目录在数据根目录里面的话，从它往上一直到根目录也一起收（根目录本身默认是所有人可读的）。
    """
    path = Path(path)
    path.mkdir(parents=True, exist_ok=True)
    if os.name != "posix":
        return path
    top = root()
    inside_root = top == path or top in path.parents
    for item in [path, *path.parents]:
        os.chmod(item, 0o700)
        if item == top or (item == path and not inside_root):
            break                                   # 到根目录了；或者这个目录根本不在根目录里，只收它自己
    return path


def decrypted_root() -> Path:
    return private_dir(root() / "decrypted")


def exports_root() -> Path:
    return private_dir(root() / "exports")


def accounts() -> list:
    """解密过的账号目录，最近更新的排在前面。"""
    base = root() / "decrypted"
    try:
        found = [p for p in base.iterdir() if p.is_dir()]
    except OSError:
        return []
    return sorted(found, key=lambda p: p.stat().st_mtime, reverse=True)


def latest_account() -> "Path | None":
    """最近解密过、而且里面有联系人库的那个账号目录。"""
    for path in accounts():
        if (path / "contact" / "contact.db").is_file():
            return path
    return None


def write_private(path, data) -> Path:
    """写一个只有本人能读的文件。先写临时文件再改名，不会留下写了一半的文件。data 是 bytes 或 str。"""
    path = Path(path)
    private_dir(path.parent)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data if isinstance(data, bytes) else str(data).encode("utf-8"))
            f.flush()
            os.fsync(f.fileno())
        if os.name == "posix":
            os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise
    return path


def lock_down(path) -> int:
    """把一个已有的文件或整棵目录收成只有本人能读。返回一共处理了多少个文件。"""
    path = Path(path)
    if os.name != "posix" or not path.exists():
        return 0
    done = 0
    targets = [path, *path.rglob("*")] if path.is_dir() else [path]
    for item in targets:
        try:
            os.chmod(item, 0o700 if item.is_dir() else 0o600)
            done += 1
        except OSError:
            pass
    return done


def tree_bytes(path) -> int:
    """一个目录（或文件）一共占多少字节。"""
    path = Path(path)
    if path.is_file():
        return path.stat().st_size
    return sum(p.stat().st_size for p in path.rglob("*") if p.is_file())


def remove_tree(path) -> bool:
    """删掉一个文件或一整棵目录。本来就不存在就当删过了，返回 False。"""
    path = Path(path)
    if not path.exists():
        return False
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    else:
        path.unlink()
    return True
