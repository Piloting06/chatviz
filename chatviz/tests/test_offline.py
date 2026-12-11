"""「数据不上传」不能只是一句话：代码里不许出现任何能联网的模块。

用 ast 把每个源文件解析一遍，看 import 了什么（注释里写了什么都不算）。
报告这一侧（chatviz/src）连 subprocess 都不使用，确保 100% 本地离线纯计算。
"""
from __future__ import annotations

import ast
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = ROOT / "chatviz" / "src" / "chatviz"
TOOLS = ROOT / "tools"

NETWORK = {"socket", "ssl", "urllib", "http", "ftplib", "smtplib", "telnetlib", "xmlrpc", "asyncio",
           "requests", "httpx", "aiohttp", "urllib3", "websocket", "websockets", "paramiko"}


def imports_of(path: Path) -> set:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.add(node.module.split(".")[0])
    return names


def py_files(folder: Path) -> list:
    return sorted(p for p in folder.rglob("*.py") if ".venv" not in p.parts)


class OfflineTests(unittest.TestCase):
    def test_report_side_cannot_reach_the_network(self):
        files = py_files(PACKAGE)
        self.assertGreater(len(files), 10)
        for path in files:
            names = imports_of(path)
            self.assertFalse(names & NETWORK, f"{path.name} 引入了能联网的模块：{sorted(names & NETWORK)}")
            self.assertFalse(names & {"subprocess"}, f"{path.name} 不该启动别的程序")

    def test_export_side_has_no_network_either(self):
        for path in py_files(TOOLS):
            names = imports_of(path)
            self.assertFalse(names & NETWORK, f"{path.name} 引入了能联网的模块：{sorted(names & NETWORK)}")

    def test_no_shell_true_anywhere(self):
        for path in py_files(PACKAGE) + py_files(TOOLS):
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"), filename=str(path))):
                if isinstance(node, ast.keyword) and node.arg == "shell":
                    self.assertIs(ast.literal_eval(node.value), False, f"{path.name} 里出现了 shell=True")


if __name__ == "__main__":
    unittest.main()
