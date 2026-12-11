"""双击启动时用的向导（Windows 的 .bat 会调用它；macOS 有等价的 .command）。

问清楚三件事——和谁的聊天、用哪份设定、要长图还是朋友圈六图——然后生成并打开。不想回答的直接回车用默认值。
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "chatviz" / "src"))

from chatviz import store  # noqa: E402
from chatviz.load import list_contacts, load_any  # noqa: E402
from chatviz.report import Story, build_context, public_context, render  # noqa: E402


def ask(prompt: str, default: str = "") -> str:
    try:
        answer = input(f"{prompt}").strip()
    except EOFError:
        answer = ""
    return answer or default


def show(path: Path) -> None:
    """生成完自动打开（Windows 用系统默认看图程序）。"""
    if sys.platform.startswith("win") and path.exists():
        os.startfile(path)  # noqa: S606


def safe_stem(name: str) -> str:
    return "".join(ch for ch in name if ch.isalnum() or "\u4e00" <= ch <= "\u9fff")[:24] or "chat"


def main() -> int:
    p = argparse.ArgumentParser(description="聊天报告向导")
    p.add_argument("contact", nargs="?", help="联系人的微信备注名；不填会问")
    p.add_argument("--config", help="叙事设定 JSON；不填就找 stories/<联系人>.json，没有就全自动")
    p.add_argument("--mode", choices=("report", "moments", "both"), help="做哪种；不填会问")
    p.add_argument("--list", action="store_true", help="只列出可以选的联系人")
    args = p.parse_args()

    latest = store.latest_account()
    if latest is None:
        print("还没有找到本地聊天数据。可以用 --input 指定 JSON/CSV 文件，或先用 chatviz sample 生成示例数据体验。")
        return 1
    if args.list:
        print(list_contacts(latest).to_string(index=False))
        return 0

    contact = args.contact or ask("和谁的聊天？输入这个人在微信里的备注名（直接回车看有哪些人可以选）：")
    if not contact:
        print(list_contacts(latest).to_string(index=False))
        return 0
    config = Path(args.config) if args.config else ROOT / "stories" / f"{safe_stem(contact)}.json"
    if not config.is_file():
        config = None
    mode = args.mode or ask("做哪种？1 = 竖版长图（自己看，不打码）   2 = 朋友圈六图（自动打码）   3 = 都做 [3]：",
                            "3")
    mode = {"1": "report", "2": "moments", "3": "both"}.get(mode, "both")

    story = Story.from_json(config) if config else Story()
    chat = load_any(latest, contact=contact)
    ctx = build_context(chat, story)
    print(f"\n数据：{latest}\n设定：{config or '（没有设定文件，全自动）'}\n")

    if mode in ("report", "both"):
        out = ROOT / "out" / f"{safe_stem(str(chat.title or chat.them))}.report.png"     # 文件名用联系人的名字
        render(ctx, out, cards_dir=ROOT / "out" / "cards")
        out.with_suffix(".context.json").write_text(
            json.dumps(public_context(ctx), ensure_ascii=False, indent=2), encoding="utf-8")
        for item in (out, out.with_suffix(".context.json"), *(ROOT / "out" / "cards").glob("*.png")):
            store.lock_down(item)
        print(f"长图：{out}\n每一节单独一张卡：{ROOT / 'out' / 'cards'}")
        show(out)
    if mode in ("moments", "both"):
        from chatviz.moments import contact_sheet, moments

        story.hide_dates = True                    # 发出去的版本只写到月，不写具体哪一天
        shared = build_context(chat, story, share=True)
        paths = moments(shared, ROOT / "out" / "moments", cta=story.cta)
        preview = contact_sheet(paths, ROOT / "out" / "moments" / "_preview.png")
        for item in (*paths, preview):
            store.lock_down(item)
        print(f"朋友圈六图：{ROOT / 'out' / 'moments'}（发单张；_preview.png 只是拼在一起看效果）")
        show(preview)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
