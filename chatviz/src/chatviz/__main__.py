"""命令行入口：chatviz contacts / export / report / moments / html / gui / purge / sample

没指定数据在哪时，默认用本机私有目录中最近的数据（见 store）。
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from . import __version__, store
from .load import list_contacts, load_any, read_wechat
from .report import Story, build_context, public_context, render
from .sample import make_chat


def default_db() -> str:
    """最近解密过、里面有联系人库的那个账号目录。"""
    latest = store.latest_account()
    if latest is None:
        raise SystemExit("还没有找到本地聊天数据。请用 --input 指定 JSON/CSV 文件，或先用 chatviz sample 生成示例数据。")
    return str(latest)


def file_stem(name: str) -> str:
    """把联系人名字变成能当文件名用的样子（去掉斜杠、表情等）。"""
    stem = re.sub(r"[^\w\u4e00-\u9fff]+", "_", name, flags=re.UNICODE).strip("_")
    return stem[:24] or "chat"


def keep_private(paths) -> None:
    """生成出来的图片、导出的记录都是私人的：权限收成只有本人能读。"""
    for path in paths:
        if path and Path(path).exists():
            store.lock_down(path)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="chatviz",
                                     description="把一段聊天记录变成一份带叙事的纪念报告（情侣、朋友、家人、同事都行）")
    parser.add_argument("--version", action="version", version=__version__)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("contacts", help="列出最近有来往的私聊联系人（备注名和条数）")
    p.add_argument("--db", help="解密后的账号目录；不填就用最近解密的那个")

    p = sub.add_parser("export", help="把和某个联系人的聊天导出成 JSON（存到私有目录，权限 600）")
    p.add_argument("--db", help="解密后的账号目录；不填就用最近解密的那个")
    p.add_argument("--contact", required=True, help="联系人的备注名、昵称或 username")
    p.add_argument("--out", help="输出 JSON 的路径；不填就存到私有目录下的 exports/")

    p = sub.add_parser("report", help="生成长图")
    p.add_argument("--input", help="聊天记录：export 出的 JSON、CSV，或解密后的账号目录；不填就用最近解密的那个")
    p.add_argument("--contact", help="--input 是账号目录时，指定联系人")
    p.add_argument("--config", help="叙事设定 JSON（关系、纪念日、想标注的事…），见 report.Story")
    p.add_argument("--theme", help="配色主题：樱粉 / 青墨 / 暖茶 / 靛蓝（默认按关系自动选）")
    p.add_argument("--out", default="report.png")
    p.add_argument("--dpi", type=int, default=144, help="默认 144：长图正好 1080 像素宽")
    p.add_argument("--cards", help="把每一节再各存一张卡到这个目录")
    p.add_argument("--html", help="顺便生成一份单文件离线交互式 HTML 报告")
    p.add_argument("--context", help="把算出来的数字另存一份 JSON，方便检查")

    p = sub.add_parser("moments", help="朋友圈六图：封面 + 五节，一样大小，自动打码")
    p.add_argument("--input", help="聊天记录：export 出的 JSON、CSV，或本地账号目录；不填就用最近的那一份")
    p.add_argument("--contact", help="--input 是账号目录时，指定联系人")
    p.add_argument("--config", help="叙事设定 JSON")
    p.add_argument("--theme", help="配色主题：樱粉 / 青墨 / 暖茶 / 靛蓝（默认按关系自动选）")
    p.add_argument("--out-dir", default="moments", help="六张卡存到这个目录")
    p.add_argument("--cta", help="每张卡最下面那句话；默认「你们的也能做 · 私聊我」，传空字符串就不写")
    p.add_argument("--no-mask", action="store_true", help="不打码（只自己看的时候用）")
    p.add_argument("--exact-dates", action="store_true",
                   help="写出具体日子（9.28）。默认只写到月（9 月），发出去不暴露时间线")
    p.add_argument("--dpi", type=int, default=144)

    p = sub.add_parser("html", help="生成单文件离线交互式 HTML 报告（零外链，支持切换主题与悬停看明细）")
    p.add_argument("--input", help="聊天记录：JSON、CSV 或本地账号目录；不填就用最近的那一份")
    p.add_argument("--contact", help="--input 是账号目录时，指定联系人")
    p.add_argument("--config", help="叙事设定 JSON")
    p.add_argument("--theme", help="初始配色主题：樱粉 / 青墨 / 暖茶 / 靛蓝（默认按关系自动选）")
    p.add_argument("--share", action="store_true", help="脱敏分享版：源码内自动打码且日期只写到月")
    p.add_argument("--exact-dates", action="store_true", help="分享模式下也保留具体日期")
    p.add_argument("--out", default="report.html", help="输出 HTML 文件路径")

    p = sub.add_parser("gui", help="打开本地可视化工作台（100% 离线桌面界面，点选配置一键生成）")
    p.add_argument("--out-dir", default="out", help="默认输出目录")

    p = sub.add_parser("purge", help="删掉这台电脑上的聊天数据（解密出的库、导出的记录）")
    p.add_argument("--yes", action="store_true", help="真的删（不加只列出会删什么）")
    p.add_argument("--exports", action="store_true", help="连导出的聊天记录也删")
    p.add_argument("--exports-only", action="store_true", help="只删导出的记录，保留解密出的库")

    p = sub.add_parser("sample", help="生成一份示例聊天记录（假数据），没有真实数据时先看效果")
    p.add_argument("--out", default="sample.json")
    p.add_argument("--days", type=int, default=125)
    p.add_argument("--seed", type=int, default=7)
    p.add_argument("--relation", default="情侣", help="情侣 / 朋友 / 家人 / 同事")
    return parser


def purge(args: argparse.Namespace) -> int:
    """删数据。解密出的库随时能重新解；删之前先把有什么、多大列出来。"""
    base = store.root()
    groups = []
    if not args.exports_only:
        groups.append(("解密出的数据库", base / "decrypted"))
    if args.exports or args.exports_only:
        groups.append(("导出的聊天记录", base / "exports"))
    print("要删的：" if args.yes else "会删掉下面这些（确定的话加上 --yes 再运行一次）：")
    for label, path in groups:
        size = store.tree_bytes(path) if Path(path).exists() else 0
        print(f"  · {label}：{size / 1e6:.0f} MB   {path if Path(path).exists() else '（本来就没有）'}")
    if not args.yes:
        return 0
    for _, path in groups:
        store.remove_tree(path)
    print("删完了。本地缓存数据已清理，随时可重新导入。")
    return 0


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    try:
        return run(args)
    except ValueError as e:                      # 数据不对、联系人没找到……只打印说明，不打印一长串调用栈
        raise SystemExit(f"[错误] {e}")


def run(args) -> int:
    if args.command == "contacts":
        print(list_contacts(args.db or default_db()).to_string(index=False))
    elif args.command == "export":
        chat = read_wechat(args.db or default_db(), args.contact)
        out = Path(args.out) if args.out else store.exports_root() / f"{file_stem(chat.them)}.json"
        chat.to_json(out)
        keep_private([out])
        print(f"已导出 {len(chat.frame)} 条消息 → {out}（只有本人能读）")
    elif args.command == "report":
        chat = load_any(args.input or default_db(), contact=args.contact)
        story = Story.from_json(args.config) if args.config else Story()
        if args.theme:
            story.theme = args.theme
        ctx = build_context(chat, story)
        out = render(ctx, args.out, dpi=args.dpi, cards_dir=args.cards)
        if args.html:
            from .html_report import render_html
            html_out = render_html(ctx, args.html)
            keep_private([html_out])
            print(f"离线交互报告已生成 → {html_out}")
        if args.context:
            Path(args.context).write_text(json.dumps(public_context(ctx), ensure_ascii=False, indent=2),
                                          encoding="utf-8")
        keep_private([out, args.context])
        if args.cards:
            keep_private(Path(args.cards).glob("*.png"))
        print(f"报告已生成 → {out}")
    elif args.command == "moments":
        from .moments import contact_sheet, moments      # 用到 Pillow，等真要拼图时再导入

        story = Story.from_json(args.config) if args.config else Story()
        if args.theme:
            story.theme = args.theme
        story.hide_dates = not args.exact_dates       # 发出去的版本默认只写到月，不写具体哪一天
        ctx = build_context(load_any(args.input or default_db(), contact=args.contact), story,
                            share=not args.no_mask)
        cta = args.cta if args.cta is not None else story.cta
        paths = moments(ctx, args.out_dir, dpi=args.dpi, cta=cta)
        preview = contact_sheet(paths, Path(args.out_dir) / "_preview.png")
        keep_private([*paths, preview])
        for path in paths:
            print(f"  {path}")
        print(f"朋友圈 {len(paths)} 张卡已生成 → {args.out_dir}（拼在一起的预览：{preview}）")
    elif args.command == "html":
        from .html_report import render_html

        story = Story.from_json(args.config) if args.config else Story()
        if args.theme:
            story.theme = args.theme
        if args.share and not args.exact_dates:
            story.hide_dates = True
        ctx = build_context(load_any(args.input or default_db(), contact=args.contact), story, share=args.share)
        out = render_html(ctx, args.out)
        keep_private([out])
        print(f"离线交互报告已生成 → {out}")
    elif args.command == "gui":
        from .gui import launch_gui

        return launch_gui(default_out=args.out_dir)
    elif args.command == "purge":
        return purge(args)
    elif args.command == "sample":
        chat = make_chat(days=args.days, seed=args.seed, relation=args.relation)
        print(f"示例数据 {len(chat.frame)} 条消息 → {chat.to_json(args.out)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
