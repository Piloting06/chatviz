"""零联网本地可视化工作台（Desktop Studio GUI）：基于标准库 tkinter，无需联网、无需手改 JSON。

双击「打开可视化界面.command」（macOS）或「打开可视化界面.bat」（Windows），或运行：
    python -m chatviz gui
即可点选数据源、联系人、关系、4 套配色主题、脱敏选项，一键生成：
  1. 竖版高清长图 + 每节单卡（PNG）
  2. 朋友圈六图（1080×1350 自动打码）
  3. 单文件离线交互式 HTML 报告（支持实时切主题与悬停明细）
"""
from __future__ import annotations

import json
import re
import threading
import webbrowser
from dataclasses import asdict
from pathlib import Path

from . import store
from . import theme as T
from .html_report import render_html
from .load import list_contacts, load_any
from .moments import contact_sheet, moments
from .report import Story, build_context, public_context, render
from .sample import make_chat

THEME_CHOICES = ("跟随关系", *tuple(T.THEMES.keys()))
RELATION_CHOICES = ("情侣", "朋友", "家人", "同事", "闺蜜", "搭子", "妈妈", "爸爸")


def parse_words(raw: str) -> list[str]:
    """把中英文逗号、顿号或换行分隔的词拆成去重列表。"""
    if not raw or not str(raw).strip():
        return []
    parts = [p.strip() for p in re.split(r"[,，、;\n]+", str(raw)) if p.strip()]
    seen, out = set(), []
    for p in parts:
        if p not in seen:
            seen.add(p)
            out.append(p)
    return out


def build_story_from_form(form: dict) -> Story:
    """把图形界面的表单字典整理成 Story 对象（纯逻辑函数，便于单测）。"""
    theme_raw = str(form.get("theme") or "").strip()
    theme_val = None if (not theme_raw or theme_raw == "跟随关系") else theme_raw
    hide_cta = bool(form.get("hide_cta"))
    cta_raw = str(form.get("cta") or "").strip()
    cta_val = "" if hide_cta else (cta_raw if cta_raw else None)
    return Story(
        relation=str(form.get("relation") or "情侣").strip() or "情侣",
        theme=theme_val,
        them=str(form.get("them") or "").strip() or None,
        title=str(form.get("title") or "").strip() or None,
        together=str(form.get("together") or "").strip() or None,
        nicknames=parse_words(form.get("nicknames", "")),
        catchphrases=parse_words(form.get("catchphrases", "")),
        shift_words=parse_words(form.get("shift_words", "")),
        mask=parse_words(form.get("mask", "")),
        hide_dates=bool(form.get("hide_dates")),
        cta=cta_val,
    )


def story_to_dict(story: Story) -> dict:
    """把 Story 转成干净的 JSON 字典（去掉 None/空列表，保留显式空字符串 cta）。"""
    raw = asdict(story)
    cleaned = {}
    for k, v in raw.items():
        if v is None:
            continue
        if isinstance(v, list) and not v:
            continue
        if k == "hide_dates" and not v:
            continue
        if k == "me" and v == "我":
            continue
        cleaned[k] = v
    return cleaned


def launch_gui(default_out: str | Path = "out") -> int:
    """启动本地桌面可视化工作台。"""
    import tkinter as tk
    from tkinter import filedialog, messagebox, ttk

    root = tk.Tk()
    root.title("ChatViz · 聊天纪念日报告工作室（100% 本地离线）")
    root.geometry("820x740")
    root.minsize(740, 660)
    root.configure(bg="#F8F7F4")

    style = ttk.Style(root)
    try:
        style.theme_use("aqua" if root.tk.call("tk", "windowingsystem") == "aqua" else "clam")
    except tk.TclError:
        pass

    # 表单状态变量
    v_input = tk.StringVar(value=str(store.latest_account() or ""))
    v_contact = tk.StringVar(value="")
    v_relation = tk.StringVar(value="情侣")
    v_theme = tk.StringVar(value="跟随关系")
    v_them = tk.StringVar(value="")
    v_together = tk.StringVar(value="")
    v_title = tk.StringVar(value="")
    v_nicknames = tk.StringVar(value="")
    v_catchphrases = tk.StringVar(value="")
    v_shift = tk.StringVar(value="")
    v_mask = tk.StringVar(value="")
    v_cta = tk.StringVar(value="")
    v_hide_cta = tk.BooleanVar(value=False)
    v_share_html = tk.BooleanVar(value=False)
    v_hide_dates = tk.BooleanVar(value=False)
    v_out_dir = tk.StringVar(value=str(Path(default_out).resolve()))
    v_status = tk.StringVar(value="就绪：全部计算均在本机完成，零网络请求。")
    last_output = {"path": None}

    # ---------- 顶部栏 ----------
    top = tk.Frame(root, bg="#FDFCFB", bd=0, highlightthickness=1, highlightbackground="#E4E1DC")
    top.pack(fill="x")
    tk.Label(top, text="ChatViz · 聊天纪念日报告工作室", font=("PingFang SC", 16, "bold"),
             bg="#FDFCFB", fg="#333333").pack(side="left", padx=18, pady=12)
    tk.Label(top, text="100% 本地离线 · 数据不上传", font=("PingFang SC", 11),
             bg="#E8F3F0", fg="#2E7063", padx=10, pady=4).pack(side="right", padx=18, pady=12)

    body = tk.Frame(root, bg="#F8F7F4")
    body.pack(fill="both", expand=True, padx=18, pady=12)

    # ---------- 1. 数据源与联系人 ----------
    f_src = ttk.LabelFrame(body, text=" 1. 数据来源与联系人 ", padding=10)
    f_src.pack(fill="x", pady=(0, 10))
    f_src.columnconfigure(1, weight=1)

    ttk.Label(f_src, text="数据路径：").grid(row=0, column=0, sticky="w", pady=4)
    ttk.Entry(f_src, textvariable=v_input).grid(row=0, column=1, sticky="ew", padx=6, pady=4)
    btn_row = tk.Frame(f_src)
    btn_row.grid(row=0, column=2, sticky="e")

    contact_box = ttk.Combobox(f_src, textvariable=v_contact, state="normal")
    ttk.Label(f_src, text="联系人：").grid(row=1, column=0, sticky="w", pady=4)
    contact_box.grid(row=1, column=1, sticky="ew", padx=6, pady=4)
    lbl_contact_hint = ttk.Label(f_src, text="（选择 JSON/CSV 文件时无需填写）", foreground="#777777")
    lbl_contact_hint.grid(row=1, column=2, sticky="w", padx=4)

    def refresh_contacts():
        src = Path(v_input.get().strip())
        if not src.exists() or not src.is_dir():
            contact_box["values"] = ()
            return
        try:
            df = list_contacts(src)
            names = [str(n) for n in df["name"].tolist()[:60]] if "name" in df.columns else []
            contact_box["values"] = names
            if names and not v_contact.get().strip():
                v_contact.set(names[0])
            v_status.set(f"已加载本地目录中的 {len(names)} 位私聊联系人。")
        except Exception as e:
            v_status.set(f"读取联系人列表失败：{e}")

    def pick_file():
        p = filedialog.askopenfilename(
            title="选择导出的聊天记录（JSON 或 CSV）",
            filetypes=[("聊天记录", "*.json *.csv"), ("所有文件", "*.*")],
        )
        if p:
            v_input.set(p)
            v_contact.set("")
            contact_box["values"] = ()
            v_status.set(f"已选文件：{p}")

    def pick_dir():
        p = filedialog.askdirectory(title="选择本地解密后的聊天库目录")
        if p:
            v_input.set(p)
            refresh_contacts()

    def make_demo():
        out_dir = Path(v_out_dir.get().strip() or "out")
        out_dir.mkdir(parents=True, exist_ok=True)
        demo_path = out_dir / "sample-demo.json"
        rel = v_relation.get().strip() or "情侣"
        make_chat(days=125, seed=7, together_day=55, start="2026-03-01",
                  relation=rel if rel in ("情侣", "朋友", "家人", "同事") else "情侣").to_json(demo_path)
        v_input.set(str(demo_path))
        v_contact.set("")
        if not v_together.get().strip():
            v_together.set("2026-04-25")
        v_status.set(f"已生成合成示例数据：{demo_path}（可直接点击下方按钮体验出图）")

    ttk.Button(btn_row, text="选文件", command=pick_file).pack(side="left", padx=2)
    ttk.Button(btn_row, text="选目录", command=pick_dir).pack(side="left", padx=2)
    ttk.Button(btn_row, text="刷新联系人", command=refresh_contacts).pack(side="left", padx=2)
    ttk.Button(btn_row, text="生成示例数据", command=make_demo).pack(side="left", padx=2)

    # ---------- 2. 关系与视觉主题 ----------
    f_rel = ttk.LabelFrame(body, text=" 2. 关系、配色主题与基础信息 ", padding=10)
    f_rel.pack(fill="x", pady=(0, 10))
    for col in (1, 3):
        f_rel.columnconfigure(col, weight=1)

    ttk.Label(f_rel, text="关系类型：").grid(row=0, column=0, sticky="w", pady=4)
    ttk.Combobox(f_rel, textvariable=v_relation, values=RELATION_CHOICES).grid(row=0, column=1, sticky="ew", padx=6, pady=4)
    ttk.Label(f_rel, text="配色主题：").grid(row=0, column=2, sticky="w", padx=(12, 0), pady=4)
    ttk.Combobox(f_rel, textvariable=v_theme, values=THEME_CHOICES, state="readonly").grid(row=0, column=3, sticky="ew", padx=6, pady=4)

    ttk.Label(f_rel, text="称呼对方：").grid(row=1, column=0, sticky="w", pady=4)
    ttk.Entry(f_rel, textvariable=v_them).grid(row=1, column=1, sticky="ew", padx=6, pady=4)
    ttk.Label(f_rel, text="纪念日：").grid(row=1, column=2, sticky="w", padx=(12, 0), pady=4)
    ttk.Entry(f_rel, textvariable=v_together).grid(row=1, column=3, sticky="ew", padx=6, pady=4)

    ttk.Label(f_rel, text="自定义标题：").grid(row=2, column=0, sticky="w", pady=4)
    ttk.Entry(f_rel, textvariable=v_title).grid(row=2, column=1, columnspan=3, sticky="ew", padx=6, pady=4)

    # ---------- 3. 个性化叙事与脱敏 ----------
    f_story = ttk.LabelFrame(body, text=" 3. 叙事词与隐私脱敏（均可留空，全自动识别） ", padding=10)
    f_story.pack(fill="x", pady=(0, 10))
    for col in (1, 3):
        f_story.columnconfigure(col, weight=1)

    ttk.Label(f_story, text="想看的称呼：").grid(row=0, column=0, sticky="w", pady=4)
    ttk.Entry(f_story, textvariable=v_nicknames).grid(row=0, column=1, sticky="ew", padx=6, pady=4)
    ttk.Label(f_story, text="想看的口头禅：").grid(row=0, column=2, sticky="w", padx=(12, 0), pady=4)
    ttk.Entry(f_story, textvariable=v_catchphrases).grid(row=0, column=3, sticky="ew", padx=6, pady=4)

    ttk.Label(f_story, text="前后变化词：").grid(row=1, column=0, sticky="w", pady=4)
    ttk.Entry(f_story, textvariable=v_shift).grid(row=1, column=1, sticky="ew", padx=6, pady=4)
    ttk.Label(f_story, text="额外打码词：").grid(row=1, column=2, sticky="w", padx=(12, 0), pady=4)
    ttk.Entry(f_story, textvariable=v_mask).grid(row=1, column=3, sticky="ew", padx=6, pady=4)

    ttk.Label(f_story, text="朋友圈页脚：").grid(row=2, column=0, sticky="w", pady=4)
    ttk.Entry(f_story, textvariable=v_cta).grid(row=2, column=1, sticky="ew", padx=6, pady=4)
    opts_frame = tk.Frame(f_story)
    opts_frame.grid(row=2, column=2, columnspan=2, sticky="w", padx=10)
    ttk.Checkbutton(opts_frame, text="隐藏页脚", variable=v_hide_cta).pack(side="left", padx=(0, 10))
    ttk.Checkbutton(opts_frame, text="HTML 启用脱敏", variable=v_share_html).pack(side="left", padx=(0, 10))
    ttk.Checkbutton(opts_frame, text="只写到月", variable=v_hide_dates).pack(side="left")

    cfg_btns = tk.Frame(f_story)
    cfg_btns.grid(row=3, column=0, columnspan=4, sticky="e", pady=(6, 0))

    def collect_form() -> dict:
        return {
            "relation": v_relation.get(),
            "theme": v_theme.get(),
            "them": v_them.get(),
            "together": v_together.get(),
            "title": v_title.get(),
            "nicknames": v_nicknames.get(),
            "catchphrases": v_catchphrases.get(),
            "shift_words": v_shift.get(),
            "mask": v_mask.get(),
            "cta": v_cta.get(),
            "hide_cta": v_hide_cta.get(),
            "hide_dates": v_hide_dates.get(),
        }

    def load_config_json():
        p = filedialog.askopenfilename(title="载入设定 JSON", filetypes=[("JSON", "*.json")])
        if not p:
            return
        try:
            st = Story.from_json(p)
            v_relation.set(st.relation or "情侣")
            v_theme.set(st.theme or "跟随关系")
            v_them.set(st.them or "")
            v_together.set(st.together or "")
            v_title.set(st.title or "")
            v_nicknames.set("，".join(st.nicknames))
            v_catchphrases.set("，".join(st.catchphrases))
            v_shift.set("，".join(st.shift_words))
            v_mask.set("，".join(st.mask))
            v_hide_dates.set(bool(st.hide_dates))
            if st.cta == "":
                v_hide_cta.set(True)
                v_cta.set("")
            else:
                v_hide_cta.set(False)
                v_cta.set(st.cta or "")
            v_status.set(f"已载入设定：{p}")
        except Exception as e:
            messagebox.showerror("载入失败", str(e))

    def save_config_json():
        p = filedialog.asksaveasfilename(title="保存设定 JSON", defaultextension=".json",
                                         filetypes=[("JSON", "*.json")])
        if not p:
            return
        try:
            st = build_story_from_form(collect_form())
            Path(p).write_text(json.dumps(story_to_dict(st), ensure_ascii=False, indent=2), encoding="utf-8")
            v_status.set(f"设定已保存：{p}")
        except Exception as e:
            messagebox.showerror("保存失败", str(e))

    ttk.Button(cfg_btns, text="载入设定 JSON", command=load_config_json).pack(side="left", padx=4)
    ttk.Button(cfg_btns, text="保存设定 JSON", command=save_config_json).pack(side="left", padx=4)

    # ---------- 4. 输出与生成 ----------
    f_out = ttk.LabelFrame(body, text=" 4. 一键生成 ", padding=10)
    f_out.pack(fill="x", pady=(0, 8))
    f_out.columnconfigure(1, weight=1)

    ttk.Label(f_out, text="输出目录：").grid(row=0, column=0, sticky="w", pady=4)
    ttk.Entry(f_out, textvariable=v_out_dir).grid(row=0, column=1, sticky="ew", padx=6, pady=4)
    ttk.Button(f_out, text="更改目录",
               command=lambda: (p := filedialog.askdirectory(title="选择输出目录")) and v_out_dir.set(p)
               ).grid(row=0, column=2, sticky="e")

    act_row = tk.Frame(f_out)
    act_row.grid(row=1, column=0, columnspan=3, sticky="ew", pady=(10, 2))
    action_buttons = []

    def set_busy(busy: bool, msg: str):
        v_status.set(msg)
        for b in action_buttons:
            b.configure(state="disabled" if busy else "normal")

    def run_task(mode: str):
        src = v_input.get().strip()
        if not src or not Path(src).exists():
            messagebox.showwarning("缺少数据", "请先选择聊天记录文件/目录，或点「生成示例数据」体验。")
            return
        story = build_story_from_form(collect_form())
        out_dir = Path(v_out_dir.get().strip() or "out")
        contact = v_contact.get().strip() or None
        share_html = bool(v_share_html.get())

        def worker():
            try:
                chat = load_any(src, contact=contact)
                if mode == "report":
                    ctx = build_context(chat, story)
                    out_png = out_dir / "report.png"
                    cards = out_dir / "cards"
                    render(ctx, out_png, cards_dir=cards)
                    ctx_json = out_dir / "report.context.json"
                    ctx_json.write_text(json.dumps(public_context(ctx), ensure_ascii=False, indent=2), encoding="utf-8")
                    for item in (out_png, ctx_json, *cards.glob("*.png")):
                        store.lock_down(item)
                    target = out_png
                    msg = f"完成！高清长图已生成：{out_png}（同时生成分节单卡 {cards}）"
                elif mode == "moments":
                    story.hide_dates = True
                    ctx = build_context(chat, story, share=True)
                    m_dir = out_dir / "moments"
                    paths = moments(ctx, m_dir, cta=story.cta)
                    preview = contact_sheet(paths, m_dir / "_preview.png")
                    for item in (*paths, preview):
                        store.lock_down(item)
                    target = preview
                    msg = f"完成！朋友圈 {len(paths)} 张脱敏卡片已生成：{m_dir}"
                else:
                    if share_html:
                        story.hide_dates = True
                    ctx = build_context(chat, story, share=share_html)
                    out_html = out_dir / ("report-share.html" if share_html else "report.html")
                    render_html(ctx, out_html)
                    store.lock_down(out_html)
                    target = out_html
                    msg = f"完成！单文件离线交互报告已生成：{out_html}"

                last_output["path"] = target
                root.after(0, lambda: (set_busy(False, msg), webbrowser.open(target.resolve().as_uri())))
            except Exception as exc:
                root.after(0, lambda: (set_busy(False, f"生成失败：{exc}"), messagebox.showerror("生成失败", str(exc))))

        set_busy(True, "正在本机分析并渲染，请稍候…")
        threading.Thread(target=worker, daemon=True).start()

    b1 = ttk.Button(act_row, text="生成高清长图 + 单卡", command=lambda: run_task("report"))
    b2 = ttk.Button(act_row, text="生成朋友圈 6 图（自动打码）", command=lambda: run_task("moments"))
    b3 = ttk.Button(act_row, text="生成离线交互 HTML", command=lambda: run_task("html"))
    b4 = ttk.Button(act_row, text="打开输出目录",
                    command=lambda: Path(v_out_dir.get().strip() or "out").exists()
                    and webbrowser.open(Path(v_out_dir.get().strip() or "out").resolve().as_uri()))
    for b in (b1, b2, b3, b4):
        b.pack(side="left", expand=True, fill="x", padx=4)
        action_buttons.append(b)

    # ---------- 底部状态栏 ----------
    bar = tk.Frame(root, bg="#EFECE6", highlightthickness=1, highlightbackground="#E4E1DC")
    bar.pack(fill="x", side="bottom")
    tk.Label(bar, textvariable=v_status, bg="#EFECE6", fg="#444444", anchor="w",
             font=("PingFang SC", 11)).pack(side="left", fill="x", expand=True, padx=14, pady=8)

    def copy_last():
        if last_output["path"]:
            root.clipboard_clear()
            root.clipboard_append(str(last_output["path"]))
            v_status.set(f"已复制路径：{last_output['path']}")

    ttk.Button(bar, text="复制最新路径", command=copy_last).pack(side="right", padx=12, pady=5)

    if v_input.get():
        root.after(150, refresh_contacts)
    root.mainloop()
    return 0
