"""聊天数据放在哪、权限多严（store.py）的测试。全部在临时目录里做，不碰真实的数据目录。"""
from __future__ import annotations

import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from chatviz import store  # noqa: E402


def mode_of(path) -> int:
    return stat.S_IMODE(os.stat(path).st_mode)


@unittest.skipIf(os.name != "posix", "权限位只在 POSIX 系统上有意义")
class StoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="store-test-")).resolve()
        self._root = store.root
        self.before = mode_of(self.tmp)

    def tearDown(self):
        store.root = self._root
        import shutil
        shutil.rmtree(self.tmp, True)

    def test_dir_inside_the_data_root_locks_every_level_up_to_the_root(self):
        store.root = lambda: self.tmp / "chatviz"
        made = store.private_dir(store.root() / "decrypted" / "account" / "message")
        for folder in (made, made.parent, made.parent.parent, store.root()):
            self.assertEqual(mode_of(folder), 0o700, folder)
        self.assertEqual(mode_of(self.tmp), self.before)            # 根目录外面的一层不动

    def test_dir_outside_the_data_root_only_locks_itself(self):
        store.root = lambda: self.tmp / "chatviz"
        made = store.private_dir(self.tmp / "elsewhere" / "deep")
        self.assertEqual(mode_of(made), 0o700)
        self.assertNotEqual(mode_of(made.parent), 0o700)
        self.assertEqual(mode_of(self.tmp), self.before)             # 绝不能一路改到用户的主目录上去

    def test_write_private(self):
        store.root = lambda: self.tmp / "chatviz"
        path = store.exports_root() / "a.json"
        store.write_private(path, "第一版")
        self.assertEqual(path.read_text(encoding="utf-8"), "第一版")
        store.write_private(path, "第二版".encode("utf-8"))          # 覆盖
        self.assertEqual(path.read_text(encoding="utf-8"), "第二版")
        self.assertEqual(mode_of(path), 0o600)
        self.assertEqual([p.name for p in path.parent.iterdir()], ["a.json"])    # 没留下写了一半的临时文件

    def test_latest_account(self):
        store.root = lambda: self.tmp / "chatviz"
        self.assertIsNone(store.latest_account())
        old, new = store.decrypted_root() / "wxid_old", store.decrypted_root() / "wxid_new"
        store.private_dir(old / "contact")
        store.private_dir(new / "contact")
        (old / "contact" / "contact.db").write_bytes(b"x")
        (new / "contact" / "contact.db").write_bytes(b"x")
        os.utime(old / "contact" / "contact.db", (1_000_000_000, 1_000_000_000))
        self.assertEqual(store.latest_account(), new)               # 最近解密的排前面
        (new / "contact" / "contact.db").unlink()
        self.assertEqual(store.latest_account(), old)                # 没有联系人库的目录不算

    def test_lock_down_and_remove(self):
        folder = self.tmp / "tree"
        (folder / "sub").mkdir(parents=True)
        (folder / "sub" / "a.db").write_bytes(b"12345")
        (folder / "b.db").write_bytes(b"12")
        self.assertEqual(store.tree_bytes(folder), 7)
        self.assertEqual(store.lock_down(folder), 4)                # 目录本身、子目录、两个文件
        self.assertEqual((mode_of(folder), mode_of(folder / "sub" / "a.db")), (0o700, 0o600))
        self.assertTrue(store.remove_tree(folder / "sub"))
        self.assertFalse(store.remove_tree(folder / "sub"))          # 本来就没有：当删过了
        self.assertTrue(store.remove_tree(folder / "b.db"))
        self.assertTrue(store.remove_tree(folder))
        self.assertFalse(folder.exists())
        self.assertEqual(store.lock_down(self.tmp / "missing"), 0)


if __name__ == "__main__":
    unittest.main()
