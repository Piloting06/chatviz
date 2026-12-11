"""单文件离线交互式 HTML 报告：零外部网络依赖、零原始聊天正文，双击直接在浏览器打开。

支持实时切换 4 套配色主题（樱粉 / 青墨 / 暖茶 / 靛蓝）、悬停查看每一天/每小时/每一夜的明细、
以及一键打印/导出 PDF。若在 share=True（脱敏分享）模式下生成，写入 HTML 源码的文本已提前打码，
查看源代码也不会泄露隐私词或具体日期。
"""
from __future__ import annotations

import html
import json
from pathlib import Path

import numpy as np
import pandas as pd

from . import report as Rp
from . import story as S
from . import theme as T


def _clean(text, redact) -> str:
    s = "" if text is None else str(text)
    return redact(s) if redact else s


def _safe_json_for_script(obj: dict) -> str:
    """安全序列化到 <script type="application/json">，防止 </script> 注入。"""
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace(">", "\\u003e")


def build_html_payload(ctx: dict) -> dict:
    """从分析上下文提炼供离线交互页面渲染的结构化聚合数据（绝不含原始消息正文）。"""
    redact = ctx.get("redact")
    hide_dates = bool(ctx.get("hide_dates"))
    them = _clean(ctx["them"], redact)
    me = _clean(ctx.get("me", "我"), redact)
    head = S.header(ctx)
    hooks = [_clean(h, redact) for h in S.hooks(ctx, n=8)]

    charts_available = {k for k, _ in Rp._charts(ctx)}
    sections = {}
    for key in charts_available:
        sec = S.section(key, ctx)
        sections[key] = {
            "kicker": _clean(sec["kicker"], redact),
            "headline": _clean(sec["headline"], redact),
            "note": _clean(sec["note"], redact),
            "slug": sec["slug"],
        }

    # 1. 日历热力图 + 每周汇总
    days = ctx["_days"]
    per_day = ctx["_per_day"]
    week0 = days[0] - pd.Timedelta(days=days[0].weekday())
    mark_set = {pd.Timestamp(m) for m in ctx.get("_marks", [])}
    note_map = {pd.Timestamp(n["date"]): _clean(n["label"], redact) for n in ctx.get("_notes", [])}
    cal_days = []
    for day, cnt in per_day.items():
        w_idx = int((day - week0).days // 7)
        cal_days.append({
            "w": w_idx,
            "wd": int(day.weekday()),
            "n": int(cnt),
            "label": S.day_label(ctx, day),
            "month": int(day.month),
            "is_first": day == days[0] or day.day == 1,
            "month_tag": f"{day.year % 100}.{day.month}" if day == days[0] else f"{day.month}月",
            "mark": day in mark_set,
            "note": note_map.get(day, ""),
        })
    n_weeks = int((days[-1] - week0).days // 7 + 1)
    week_totals = per_day.groupby(per_day.index.to_period("W-SUN").start_time).sum()
    weekly = []
    for k in range(n_weeks):
        ws = week0 + pd.Timedelta(days=7 * k)
        weekly.append({
            "label": S.day_label(ctx, ws),
            "n": int(week_totals.get(ws, 0)),
        })

    # 2. 7×24 时段热力图
    clock_grid = ctx["_clock_grid"].tolist() if ctx.get("_clock_grid") is not None else []
    clock_total = max(int(ctx["_clock_grid"].sum()), 1) if ctx.get("_clock_grid") is not None else 1

    # 3. 每周通话
    calls_data = []
    if "calls" in sections and ctx.get("_call_min") is not None:
        hl_map = {int(i): _clean(lbl, redact) for i, lbl in ctx.get("call_highlights", [])}
        for i, (ws, mins) in enumerate(ctx["_call_min"].items()):
            calls_data.append({
                "label": S.day_label(ctx, ws),
                "hours": round(float(mins) / 60.0, 2),
                "highlight": hl_map.get(i, ""),
            })

    # 4. 晚安之后
    goodnight_rows = []
    if "goodnight" in sections and ctx.get("_goodnights") is not None and len(ctx["_goodnights"]):
        gn_df = ctx["_goodnights"].tail(Rp.GOODNIGHT_ROWS).reset_index(drop=True)
        longest_idx = int(gn_df["min"].idxmax()) if (gn_df["min"] > 0).any() else -1
        for i, r in gn_df.iterrows():
            ts_at = r["at"]
            start_h = 20.0 + ((ts_at.hour - 20) % 24) + ts_at.minute / 60.0
            end_h = start_h + float(r["min"]) / 60.0
            goodnight_rows.append({
                "label": S.day_label(ctx, r["day"]),
                "start": round(start_h, 2),
                "end": round(end_h, 2),
                "min": int(round(float(r["min"]))),
                "who": str(r["who"]),
                "lingered": bool(r["lingered"]),
                "longest": i == longest_idx and float(r["min"]) >= 30,
            })

    # 5. 称呼演变
    nick_data = None
    if "nicknames" in sections and ctx.get("_nick_weekly") is not None:
        nw = ctx["_nick_weekly"]
        totals = nw.sum(axis=1).replace(0, np.nan)
        pct = nw.div(totals, axis=0).fillna(0.0)
        nick_data = {
            "weeks": [S.day_label(ctx, w) for w in nw.index],
            "series": [
                {"name": _clean(col, redact), "values": [round(float(v), 4) for v in pct[col].tolist()]}
                for col in pct.columns
            ],
        }

    # 6. 说法的变化
    shift_data = []
    if "shift" in sections:
        for it in ctx.get("shift", []):
            shift_data.append({
                "word": _clean(it["word"], redact),
                "before": int(it["before"]),
                "after": int(it["after"]),
                "rate_before": round(float(it["rate_before"]), 3),
                "rate_after": round(float(it["rate_after"]), 3),
                "ratio": round(float(it["ratio"]), 2),
            })

    # 7. 口头禅的传染
    catch_data = []
    if "catch" in sections and ctx.get("_catch_daily"):
        for it, daily in list(zip(ctx.get("catch", []), ctx["_catch_daily"]))[:4]:
            w = it["word"]
            if daily is None or len(daily) == 0:
                continue
            roll = daily.rolling(7, min_periods=1).mean()
            # 抽稀到最多 45 个点，保持单文件轻量流畅
            step = max(len(roll) // 45, 1)
            sub = roll.iloc[::step]
            catch_data.append({
                "word": _clean(w, redact),
                "origin": str(it["origin"]),
                "adopter": str(it["adopter"]),
                "lag_days": int(it["lag_days"]),
                "adopt_label": S.day_label(ctx, it["adopted_at"]),
                "dates": [S.day_label(ctx, d) for d in sub.index],
                "me": [round(float(v), 2) for v in sub["me"].tolist()],
                "them": [round(float(v), 2) for v in sub["them"].tolist()],
            })

    # 8. 回复速度 CDF
    latency_data = None
    if "latency" in sections and ctx.get("_lat"):
        grid_sec = [1, 2, 3, 5, 8, 12, 20, 30, 60, 120, 300, 600, 1800, 3600, 7200, 21600]
        me_arr = np.sort(np.asarray(ctx["_lat"]["me"], dtype=float))
        them_arr = np.sort(np.asarray(ctx["_lat"]["them"], dtype=float))
        pts = []
        for s in grid_sec:
            mp = float(np.searchsorted(me_arr, s, side="right") / max(len(me_arr), 1) * 100.0)
            tp = float(np.searchsorted(them_arr, s, side="right") / max(len(them_arr), 1) * 100.0)
            pts.append({"sec": s, "me": round(mp, 1), "them": round(tp, 1)})
        latency_data = {
            "points": pts,
            "me_med": round(float(ctx["lat_me"]["median"]), 1),
            "them_med": round(float(ctx["lat_them"]["median"]), 1),
            "me_avg": round(float(ctx["lat_me"]["mean"]), 1),
            "them_avg": round(float(ctx["lat_them"]["mean"]), 1),
        }

    # 9. 谁更多
    tug_data = [
        {"label": _clean(r["label"], redact), "me": int(r["me"]), "them": int(r["them"]), "unit": str(r["unit"])}
        for r in ctx.get("tug", [])
    ]

    themes_out = {
        k: {
            "accent": v["PINK"],
            "accentMid": v["PINK_MID"],
            "accentLight": v["PINK_LIGHT"],
            "accentPale": v["PINK_PALE"],
            "me": v["BLUE"],
            "meLight": v["BLUE_LIGHT"],
            "mePale": v["BLUE_PALE"],
            "highlight": v["ORANGE"],
            "ink": v["INK"],
            "muted": v["MUTED"],
            "rule": v["RULE"],
            "paper": v["PAPER"],
            "blank": v["BLANK"],
            "heatmap": list(v["HEATMAP"]),
            "nickColors": list(v["NICK_COLORS"]),
            "other": v["OTHER"],
            "names": dict(v["names"]),
        }
        for k, v in T.THEMES.items()
    }

    return {
        "meta": {
            "relation": ctx["relation"],
            "theme": ctx.get("theme", "樱粉"),
            "me": me,
            "them": them,
            "share": bool(ctx.get("share")),
            "hide_dates": hide_dates,
            "footer": _clean(S.footer(ctx), redact) + f" · {pd.Timestamp.now():%Y.%m.%d}",
        },
        "themes": themes_out,
        "header": {
            "dates": _clean(head["dates"], redact),
            "title": _clean(head["title"], redact),
            "numbers": [[_clean(num, redact), _clean(lbl, redact)] for num, lbl in head["numbers"]],
        },
        "hooks": hooks,
        "sections": sections,
        "order": [k for k in ("calendar", "clock", "calls", "goodnight", "nicknames", "shift", "catch", "latency", "tug")
                  if k in sections],
        "data": {
            "calendar": {"days": cal_days, "weeks": n_weeks, "weekly": weekly},
            "clock": {"grid": clock_grid, "total": clock_total},
            "calls": calls_data,
            "goodnight": goodnight_rows,
            "nicknames": nick_data,
            "shift": shift_data,
            "catch": catch_data,
            "latency": latency_data,
            "tug": tug_data,
        },
    }


_HTML_TEMPLATE = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>__TITLE__</title>
<style>
:root{
  --accent:#D9647C;--accent-mid:#E89AAE;--accent-light:#F3C9D3;--accent-pale:#FBE9ED;
  --me:#5B8FD9;--me-light:#C7DBF5;--me-pale:#E9F1FC;--highlight:#E39B3D;
  --ink:#333333;--muted:#8C8C8C;--rule:#E4E1DC;--paper:#FDFCFB;--blank:#F1EFEC;--card:#FFFFFF;
  --serif:"Songti SC","Noto Serif CJK SC","Source Han Serif SC",Georgia,serif;
  --sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--paper);color:var(--ink);font-family:var(--sans);
  -webkit-font-smoothing:antialiased;transition:background-color .28s ease,color .28s ease}
.topbar{position:sticky;top:0;z-index:40;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  background:color-mix(in srgb,var(--paper) 86%,transparent);border-bottom:1px solid var(--rule);
  padding:10px 18px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.brand{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--accent)}
.badge{font-size:11px;font-weight:500;padding:2px 8px;border-radius:999px;background:var(--accent-pale);color:var(--accent)}
.controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.theme-group{display:inline-flex;background:var(--blank);padding:3px;border-radius:999px;gap:2px}
.theme-btn{border:none;background:transparent;color:var(--muted);font-size:12px;padding:5px 11px;border-radius:999px;
  cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:all .2s ease;font-family:var(--sans)}
.theme-btn.active{background:var(--card);color:var(--ink);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.swatch{width:8px;height:8px;border-radius:50%;display:inline-block}
.btn{border:1px solid var(--rule);background:var(--card);color:var(--ink);font-size:12px;padding:6px 12px;
  border-radius:999px;cursor:pointer;font-family:var(--sans);transition:border-color .2s ease,transform .15s ease}
.btn:hover{border-color:var(--accent)}
.btn:active{transform:scale(.97)}
.btn.active{background:var(--accent);border-color:var(--accent);color:#fff}

.wrap{max-width:780px;margin:0 auto;padding:36px 24px 72px}
.cover{padding:12px 0 36px;border-bottom:1px solid var(--rule)}
.dates{font-size:13px;letter-spacing:.04em;color:var(--muted);margin-bottom:10px}
h1.title{font-family:var(--serif);font-size:clamp(32px,6vw,48px);font-weight:600;line-height:1.15;margin:0 0 32px;letter-spacing:-.01em}
.kpi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 20px;margin-bottom:36px}
.kpi-num{font-family:var(--serif);font-size:clamp(34px,6.5vw,52px);line-height:1.05;font-variant-numeric:tabular-nums;color:var(--ink)}
.kpi-card:first-child .kpi-num{color:var(--accent)}
.kpi-lbl{font-size:13px;color:var(--muted);margin-top:6px}

.hooks-title{font-size:13px;font-weight:700;color:var(--accent);letter-spacing:.05em;margin-bottom:14px}
.hooks{list-style:none;padding:0;margin:0;display:grid;gap:11px}
.hooks li{display:grid;grid-template-columns:24px 1fr;gap:8px;font-size:16px;line-height:1.55;align-items:baseline}
.hooks .idx{font-family:var(--serif);font-weight:700;color:var(--accent);font-size:16px}

section.card{padding:42px 0;border-bottom:1px solid var(--rule);opacity:0;transform:translateY(14px);
  transition:opacity .48s ease,transform .48s ease}
section.card.in{opacity:1;transform:translateY(0)}
.sec-kicker{font-size:13px;color:var(--muted);display:flex;align-items:center;gap:8px;margin-bottom:10px}
.sec-num{color:var(--accent);font-weight:700;font-variant-numeric:tabular-nums}
.sec-head{font-family:var(--serif);font-size:clamp(22px,4vw,29px);font-weight:600;line-height:1.28;margin:0 0 22px;white-space:pre-line}
.sec-note{font-family:var(--serif);font-size:14.5px;line-height:1.68;color:#6E6E6E;margin:18px 0 0;white-space:pre-line}
.chart-box{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
.chart-box svg{display:block;width:100%;height:auto}
.legend-row{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:var(--muted);margin:0 0 10px;align-items:center}
.legend-item{display:inline-flex;align-items:center;gap:5px}
.dot{width:9px;height:9px;border-radius:50%;display:inline-block}
.sq{width:10px;height:10px;border-radius:2px;display:inline-block}

.tug-list{display:grid;gap:11px}
.tug-row{display:grid;grid-template-columns:96px 1fr 1fr;gap:0;align-items:center;padding:4px 6px;border-radius:8px;
  transition:background-color .15s ease}
.tug-row:hover{background:var(--blank)}
.tug-label{font-size:14px;color:var(--ink);padding-right:10px;white-space:nowrap}
.tug-label small{color:var(--muted);font-size:11px;margin-left:3px}
.tug-side{display:flex;align-items:center;height:24px;position:relative}
.tug-left{justify-content:flex-end;border-right:1px solid var(--rule);padding-right:2px}
.tug-right{justify-content:flex-start;padding-left:2px}
.tug-bar{height:20px;border-radius:3px;transition:width .35s ease,background-color .25s ease}
.tug-bar.me{background:var(--me)}
.tug-bar.them{background:var(--accent)}
.tug-val{font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;padding:0 6px;white-space:nowrap}
.tug-head{display:grid;grid-template-columns:96px 1fr 1fr;font-size:12px;font-weight:700;margin-bottom:8px}
.tug-head .l{text-align:center;color:var(--me)}
.tug-head .r{text-align:center;color:var(--accent)}

.catch-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px}
.catch-item{background:var(--card);border:1px solid var(--rule);border-radius:12px;padding:14px 16px}
.catch-word{font-family:var(--serif);font-size:17px;font-weight:600;margin-bottom:3px}
.catch-sub{font-size:12px;color:var(--muted);margin-bottom:8px}

.privacy-blur .sensitive{filter:blur(5px);user-select:none}
footer{padding-top:28px;font-size:12px;color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}

#tip{position:fixed;pointer-events:none;z-index:80;background:rgba(28,30,34,.94);color:#fff;font-size:12px;
  line-height:1.45;padding:7px 11px;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);opacity:0;
  transform:translateY(4px);transition:opacity .12s ease,transform .12s ease;max-width:240px;white-space:pre-line}
#tip.show{opacity:1;transform:translateY(0)}

@media print{
  .topbar,#tip{display:none!important}
  section.card{opacity:1!important;transform:none!important;break-inside:avoid}
  .wrap{padding:0 12px}
}
</style>
</head>
<body>
<div class="topbar">
  <div class="brand">
    <span>ChatViz · 离线交互报告</span>
    <span class="badge" id="rel-badge"></span>
  </div>
  <div class="controls">
    <div class="theme-group" id="theme-group"></div>
    <button class="btn" id="blur-btn" title="临时模糊敏感标题与称呼，方便截屏分享">截屏防窥</button>
    <button class="btn" id="print-btn">打印 / PDF</button>
  </div>
</div>

<main class="wrap" id="app"></main>
<div id="tip"></div>

<script type="application/json" id="report-data">__DATA_JSON__</script>
<script>
(function(){
  const R = JSON.parse(document.getElementById("report-data").textContent);
  let activeTheme = R.meta.theme || "樱粉";
  const tip = document.getElementById("tip");
  const app = document.getElementById("app");
  const relBadge = document.getElementById("rel-badge");
  relBadge.textContent = R.meta.relation + (R.meta.share ? " · 脱敏分享版" : " · 本地私密版");

  function T(){ return R.themes[activeTheme] || R.themes["樱粉"]; }

  function applyTheme(name){
    activeTheme = name;
    const t = T();
    const s = document.documentElement.style;
    s.setProperty("--accent", t.accent);
    s.setProperty("--accent-mid", t.accentMid);
    s.setProperty("--accent-light", t.accentLight);
    s.setProperty("--accent-pale", t.accentPale);
    s.setProperty("--me", t.me);
    s.setProperty("--me-light", t.meLight);
    s.setProperty("--me-pale", t.mePale);
    s.setProperty("--highlight", t.highlight);
    s.setProperty("--ink", t.ink);
    s.setProperty("--muted", t.muted);
    s.setProperty("--rule", t.rule);
    s.setProperty("--paper", t.paper);
    s.setProperty("--blank", t.blank);
    document.querySelectorAll(".theme-btn").forEach(b=>{
      b.classList.toggle("active", b.dataset.theme === name);
    });
    renderAll();
  }

  function showTip(ev, text){
    if(!text) return;
    tip.textContent = text;
    tip.classList.add("show");
    moveTip(ev);
  }
  function moveTip(ev){
    const x = Math.min(ev.clientX + 14, window.innerWidth - 250);
    const y = Math.max(ev.clientY - 46, 12);
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  function hideTip(){ tip.classList.remove("show"); }

  function lerpColor(stops, ratio){
    const r = Math.max(0, Math.min(1, ratio));
    const idx = r * (stops.length - 1);
    const i0 = Math.floor(idx), i1 = Math.min(i0 + 1, stops.length - 1), f = idx - i0;
    const hex = h => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
    const a = hex(stops[i0]), b = hex(stops[i1]);
    return "rgb(" + [0,1,2].map(k=>Math.round(a[k]+(b[k]-a[k])*f)).join(",") + ")";
  }

  function el(tag, attrs, text){
    const node = document.createElement(tag);
    if(attrs) Object.entries(attrs).forEach(([k,v])=>{
      if(k === "class") node.className = v;
      else if(k === "html") node.innerHTML = v;
      else node.setAttribute(k, v);
    });
    if(text !== undefined) node.textContent = text;
    return node;
  }
  function svgEl(tag, attrs, text){
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if(attrs) Object.entries(attrs).forEach(([k,v])=>node.setAttribute(k, v));
    if(text !== undefined) node.textContent = text;
    return node;
  }
  function bindTip(node, text){
    node.style.cursor = "pointer";
    node.addEventListener("mouseenter", e=>showTip(e, text));
    node.addEventListener("mousemove", moveTip);
    node.addEventListener("mouseleave", hideTip);
  }
  function fmtInt(n){ return Number(n).toLocaleString("zh-CN"); }
  function fmtSec(s){
    if(s < 60) return Math.round(s) + " 秒";
    if(s < 3600) return Math.round(s/60) + " 分钟";
    return (s/3600).toFixed(1) + " 小时";
  }
  function fmtHour(h){
    const hh = ((Math.round(h) % 24) + 24) % 24;
    if(hh === 0) return "0点";
    return hh + "点";
  }

  function buildCalendar(){
    const c = R.data.calendar, t = T();
    const wrap = el("div", {class:"chart-box"});
    const weeks = Math.max(c.weeks, 1);
    const cell = Math.max(10, Math.min(24, Math.floor(660 / weeks)));
    const gap = 2, padL = 28, padT = 22, w = padL + weeks * (cell + gap) + 12, h = padT + 7 * (cell + gap) + 28;
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const pos = c.days.map(d=>d.n).filter(n=>n>0).sort((a,b)=>a-b);
    const vmax = pos.length ? pos[Math.min(pos.length-1, Math.floor(pos.length * 0.97))] : 1;

    [[0,"一"],[3,"四"],[6,"日"]].forEach(([wd,lbl])=>{
      svg.appendChild(svgEl("text", {x:padL-8, y:padT + wd*(cell+gap) + cell*0.72, "text-anchor":"end",
        "font-size":"11", fill:t.muted}, lbl));
    });
    let lastX = -999;
    c.days.forEach(d=>{
      const x = padL + d.w * (cell + gap);
      const y = padT + d.wd * (cell + gap);
      if(d.is_first && x - lastX > 36){
        lastX = x;
        svg.appendChild(svgEl("text", {x:x, y:14, "font-size":"11", fill:t.muted}, d.month_tag));
      }
      const fill = d.n > 0 ? lerpColor(t.heatmap, Math.pow(Math.min(d.n / vmax, 1), 0.45)) : t.blank;
      const rect = svgEl("rect", {x, y, width:cell, height:cell, rx:2.5, fill,
        stroke:d.mark ? t.ink : "none", "stroke-width":d.mark ? "1.6" : "0"});
      const tipTxt = d.label + "：" + fmtInt(d.n) + " 条" + (d.note ? "\n" + d.note : "");
      bindTip(rect, tipTxt);
      svg.appendChild(rect);
    });
    // 图例
    const ly = h - 10;
    svg.appendChild(svgEl("text", {x:w-108, y:ly, "font-size":"10", fill:t.muted, "text-anchor":"end"}, "少"));
    t.heatmap.forEach((col,i)=>{
      svg.appendChild(svgEl("rect", {x:w-102+i*14, y:ly-9, width:11, height:11, rx:2, fill:col}));
    });
    svg.appendChild(svgEl("text", {x:w-28, y:ly, "font-size":"10", fill:t.muted}, "多"));
    wrap.appendChild(svg);

    // 附带每周总量小柱图
    if(c.weekly && c.weekly.length){
      const bw = 680, bh = 98, maxW = Math.max(...c.weekly.map(x=>x.n), 1);
      const wsvg = svgEl("svg", {viewBox:`0 0 ${bw} ${bh}`, style:"margin-top:14px"});
      wsvg.appendChild(svgEl("text", {x:0, y:12, "font-size":"11", fill:t.muted}, "每周消息总量（悬停看具体条数）"));
      const barW = Math.max(4, (bw - 8) / c.weekly.length - 3);
      c.weekly.forEach((wk, i)=>{
        const bhVal = Math.max(2, (wk.n / maxW) * 64);
        const x = i * ((bw - 8) / c.weekly.length);
        const y = bh - 12 - bhVal;
        const rect = svgEl("rect", {x, y, width:barW, height:bhVal, rx:2, fill:t.accent});
        bindTip(rect, wk.label + " 这一周：" + fmtInt(wk.n) + " 条");
        wsvg.appendChild(rect);
      });
      wrap.appendChild(wsvg);
    }
    return wrap;
  }

  function buildClock(){
    const g = R.data.clock.grid, total = R.data.clock.total, t = T();
    const wrap = el("div", {class:"chart-box"});
    const cw = 25, ch = 22, gap = 2, padL = 28, padT = 10, w = padL + 24*(cw+gap)+6, h = padT + 7*(ch+gap) + 24;
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const maxV = Math.max(...g.flat(), 1);
    const wds = ["一","二","三","四","五","六","日"];
    g.forEach((row, r)=>{
      svg.appendChild(svgEl("text", {x:padL-8, y:padT+r*(ch+gap)+ch*0.7, "text-anchor":"end", "font-size":"11", fill:t.muted}, wds[r]));
      row.forEach((v, c)=>{
        const x = padL + c*(cw+gap), y = padT + r*(ch+gap);
        const fill = v > 0 ? lerpColor(t.heatmap, Math.pow(v / maxV, 0.5)) : t.blank;
        const rect = svgEl("rect", {x, y, width:cw, height:ch, rx:2.5, fill});
        bindTip(rect, `星期${wds[r]} ${c}:00–${c+1}:00\n${fmtInt(v)} 条（占 ${(v/total*100).toFixed(1)}%）`);
        svg.appendChild(rect);
      });
    });
    for(let hr=0; hr<24; hr+=3){
      svg.appendChild(svgEl("text", {x:padL + hr*(cw+gap) + cw/2, y:h-6, "text-anchor":"middle", "font-size":"11", fill:t.muted}, hr+"点"));
    }
    wrap.appendChild(svg);
    return wrap;
  }

  function buildCalls(){
    const rows = R.data.calls, t = T();
    const wrap = el("div", {class:"chart-box"});
    const w = 680, h = 190, padL = 34, padB = 26, padT = 20;
    const maxH = Math.max(...rows.map(r=>r.hours), 1);
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const bw = Math.max(6, (w - padL - 10) / Math.max(rows.length,1) - 4);
    rows.forEach((r, i)=>{
      const x = padL + i * ((w - padL - 10) / rows.length);
      const bh = (r.hours / maxH) * (h - padT - padB);
      const y = h - padB - bh;
      const rect = svgEl("rect", {x, y, width:bw, height:Math.max(bh, r.hours>0?2:0), rx:3,
        fill:r.highlight ? t.highlight : t.accentLight});
      bindTip(rect, `${r.label} 这一周：${r.hours.toFixed(1)} 小时` + (r.highlight ? `\n${r.highlight}` : ""));
      svg.appendChild(rect);
      if(r.highlight){
        svg.appendChild(svgEl("text", {x:x+bw/2, y:y-6, "text-anchor":"middle", "font-size":"11",
          "font-weight":"600", fill:t.ink}, r.hours.toFixed(1)+"h"));
      }
    });
    [0, maxH/2, maxH].forEach(v=>{
      const y = h - padB - (v/maxH)*(h - padT - padB);
      svg.appendChild(svgEl("text", {x:padL-6, y:y+4, "text-anchor":"end", "font-size":"10", fill:t.muted}, Math.round(v)+"h"));
    });
    wrap.appendChild(svg);
    return wrap;
  }

  function buildGoodnight(){
    const rows = R.data.goodnight, t = T();
    const wrap = el("div", {class:"chart-box"});
    const leg = el("div", {class:"legend-row"});
    leg.appendChild(el("span",{class:"legend-item",html:`<i class="dot" style="background:${t.me}"></i>我说的晚安`}));
    leg.appendChild(el("span",{class:"legend-item",html:`<i class="dot" style="background:${t.accent}"></i>${R.meta.them}说的晚安`}));
    leg.appendChild(el("span",{class:"legend-item",html:`<i class="sq" style="background:${t.accentMid}"></i>说完又聊了半小时以上`}));
    wrap.appendChild(leg);

    const w = 680, padL = 46, padR = 16, padT = 8, padB = 24;
    const rh = Math.max(4.5, Math.min(10, 320 / Math.max(rows.length, 1)));
    const h = padT + rows.length * rh + padB;
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const toX = hr => padL + ((Math.min(Math.max(hr, 20), 30) - 20) / 10) * (w - padL - padR);
    [20,22,24,26,28,30].forEach(hr=>{
      const x = toX(hr);
      svg.appendChild(svgEl("line", {x1:x, y1:padT, x2:x, y2:h-padB, stroke:t.rule, "stroke-width":"1"}));
      svg.appendChild(svgEl("text", {x, y:h-6, "text-anchor":"middle", "font-size":"10.5", fill:t.muted}, fmtHour(hr)));
    });
    rows.forEach((r, i)=>{
      const y = padT + i * rh + rh/2;
      const x1 = toX(r.start), x2 = toX(r.end);
      if(r.min > 0){
        const line = svgEl("line", {x1, y1:y, x2, y2:y,
          stroke:r.longest ? t.highlight : (r.lingered ? t.accentMid : t.rule),
          "stroke-width":r.longest ? "2.8" : (r.lingered ? "2" : "1.2"), "stroke-linecap":"round"});
        bindTip(line, `${r.label}：${r.who==="me"?"我":R.meta.them}道晚安后又聊了 ${r.min} 分钟`);
        svg.appendChild(line);
      }
      const dot = svgEl("circle", {cx:x1, cy:y, r:r.longest?3.8:2.6, fill:r.who==="me"?t.me:t.accent});
      bindTip(dot, `${r.label}：${r.who==="me"?"我":R.meta.them}说晚安` + (r.min>0 ? `，之后又聊了 ${r.min} 分钟` : "，说完就去睡了"));
      svg.appendChild(dot);
    });
    wrap.appendChild(svg);
    return wrap;
  }

  function buildNicknames(){
    const nd = R.data.nicknames, t = T();
    const wrap = el("div", {class:"chart-box"});
    const leg = el("div", {class:"legend-row"});
    nd.series.forEach((s, idx)=>{
      const col = s.name === "其他" ? t.other : t.nickColors[idx % t.nickColors.length];
      leg.appendChild(el("span",{class:"legend-item",html:`<i class="sq" style="background:${col}"></i>${s.name}`}));
    });
    wrap.appendChild(leg);

    const w = 680, h = 210, padL = 36, padB = 22, padT = 8, n = nd.weeks.length;
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const toX = i => padL + (n <= 1 ? 0 : i / (n - 1) * (w - padL - 12));
    const toY = v => padT + (1 - v) * (h - padT - padB);
    const acc = new Array(n).fill(0);
    nd.series.forEach((s, idx)=>{
      const col = s.name === "其他" ? t.other : t.nickColors[idx % t.nickColors.length];
      const base = acc.slice();
      const top = base.map((b, i)=>Math.min(1, b + (s.values[i]||0)));
      let d = "M " + top.map((v,i)=>`${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(" L ");
      d += " L " + base.map((v,i)=>`${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).reverse().join(" L ") + " Z";
      const path = svgEl("path", {d, fill:col, opacity:"0.92", stroke:t.paper, "stroke-width":"0.8"});
      bindTip(path, `称呼「${s.name}」在每周中的占比变化`);
      svg.appendChild(path);
      for(let i=0;i<n;i++) acc[i] = top[i];
    });
    [0, 0.5, 1].forEach(v=>{
      svg.appendChild(svgEl("text", {x:padL-6, y:toY(v)+4, "text-anchor":"end", "font-size":"10", fill:t.muted}, Math.round(v*100)+"%"));
    });
    wrap.appendChild(svg);
    return wrap;
  }

  function buildShift(){
    const items = R.data.shift, t = T();
    const wrap = el("div", {class:"chart-box"});
    const w = 680, rowH = 42, padL = 115, padR = 72, padT = 14, h = padT + items.length * rowH + 22;
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const floor = 0.05;
    const maxV = Math.max(...items.flatMap(i=>[i.rate_before, i.rate_after]), 1) * 4;
    const logMin = Math.log10(floor / 2), logMax = Math.log10(maxV);
    const toX = v => padL + (Math.log10(Math.max(v, floor)) - logMin) / (logMax - logMin) * (w - padL - padR);

    [0.1, 1, 10, 100, 1000].filter(tk=>tk > floor/2 && tk < maxV).forEach(tk=>{
      const x = toX(tk);
      svg.appendChild(svgEl("line", {x1:x, y1:padT, x2:x, y2:h-22, stroke:t.rule, "stroke-width":"1"}));
      svg.appendChild(svgEl("text", {x, y:h-6, "text-anchor":"middle", "font-size":"10", fill:t.muted}, String(tk)));
    });
    items.forEach((it, idx)=>{
      const y = padT + idx * rowH + rowH/2;
      const rising = it.ratio >= 1;
      const col = rising ? t.accent : t.me;
      const x1 = toX(it.rate_before), x2 = toX(it.rate_after);
      svg.appendChild(svgEl("text", {x:padL-12, y:y-2, "text-anchor":"end", "font-size":"13.5", fill:t.ink, "font-weight":"500"}, `「${it.word}」`));
      svg.appendChild(svgEl("text", {x:padL-12, y:y+13, "text-anchor":"end", "font-size":"10.5", fill:t.muted}, `${fmtInt(it.before)} → ${fmtInt(it.after)} 次`));
      svg.appendChild(svgEl("line", {x1, y1:y, x2, y2:y, stroke:col, "stroke-width":"2.2", "stroke-linecap":"round"}));
      const c1 = svgEl("circle", {cx:x1, cy:y, r:5, fill:t.paper, stroke:t.ink, "stroke-width":"1.4"});
      const c2 = svgEl("circle", {cx:x2, cy:y, r:6.5, fill:col});
      const fold = rising ? it.ratio : 1 / it.ratio;
      const badge = (rising ? "×" : "÷") + (fold >= 10 ? Math.round(fold) : fold.toFixed(1));
      const tipTxt = `「${it.word}」\n之前：${fmtInt(it.before)} 次（每千条 ${it.rate_before} 次）\n之后：${fmtInt(it.after)} 次（每千条 ${it.rate_after} 次）`;
      bindTip(c1, tipTxt); bindTip(c2, tipTxt);
      svg.appendChild(c1); svg.appendChild(c2);
      svg.appendChild(svgEl("text", {x:Math.max(x1,x2)+12, y:y+4, "font-size":"12.5", "font-weight":"700", fill:col}, badge));
    });
    wrap.appendChild(svg);
    return wrap;
  }

  function buildCatch(){
    const items = R.data.catch, t = T();
    const grid = el("div", {class:"catch-grid"});
    items.forEach(it=>{
      const card = el("div", {class:"catch-item"});
      card.appendChild(el("div", {class:"catch-word"}, `「${it.word}」`));
      const who0 = it.origin === "me" ? "我" : R.meta.them;
      const who1 = it.adopter === "me" ? "我" : R.meta.them;
      card.appendChild(el("div", {class:"catch-sub"}, `${who0}先说，${who1}从 ${it.adopt_label} 起跟着说`));
      const w = 300, h = 110, padL = 24, padB = 18, padT = 8, n = it.dates.length;
      const maxY = Math.max(...it.me, ...it.them, 1);
      const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
      const toX = i => padL + (n <= 1 ? 0 : i / (n - 1) * (w - padL - 8));
      const toY = v => padT + (1 - v / maxY) * (h - padT - padB);
      [["me", t.me], ["them", t.accent]].forEach(([k, col])=>{
        const pts = it[k].map((v,i)=>`${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
        svg.appendChild(svgEl("polyline", {points:pts, fill:"none", stroke:col, "stroke-width":"2", "stroke-linecap":"round"}));
      });
      svg.appendChild(svgEl("text", {x:padL-4, y:padT+8, "text-anchor":"end", "font-size":"9.5", fill:t.muted}, Math.ceil(maxY)));
      svg.appendChild(svgEl("text", {x:padL, y:h-4, "font-size":"9.5", fill:t.muted}, it.dates[0]||""));
      svg.appendChild(svgEl("text", {x:w-6, y:h-4, "text-anchor":"end", "font-size":"9.5", fill:t.muted}, it.dates[n-1]||""));
      card.appendChild(svg);
      grid.appendChild(card);
    });
    return grid;
  }

  function buildLatency(){
    const L = R.data.latency, t = T();
    const wrap = el("div", {class:"chart-box"});
    const leg = el("div", {class:"legend-row"});
    leg.appendChild(el("span",{class:"legend-item",html:`<i class="dot" style="background:${t.me}"></i>我回${R.meta.them}（中位 ${fmtSec(L.me_med)}，平均 ${fmtSec(L.me_avg)}）`}));
    leg.appendChild(el("span",{class:"legend-item",html:`<i class="dot" style="background:${t.accent}"></i>${R.meta.them}回我（中位 ${fmtSec(L.them_med)}，平均 ${fmtSec(L.them_avg)}）`}));
    wrap.appendChild(leg);

    const w = 680, h = 230, padL = 42, padR = 16, padT = 12, padB = 28;
    const svg = svgEl("svg", {viewBox:`0 0 ${w} ${h}`});
    const toX = sec => padL + (Math.log10(sec) / Math.log10(21600)) * (w - padL - padR);
    const toY = pct => padT + (1 - pct / 100) * (h - padT - padB);

    [0, 50, 100].forEach(p=>{
      const y = toY(p);
      svg.appendChild(svgEl("line", {x1:padL, y1:y, x2:w-padR, y2:y, stroke:t.rule, "stroke-dasharray":p===50?"4 4":"none"}));
      svg.appendChild(svgEl("text", {x:padL-8, y:y+4, "text-anchor":"end", "font-size":"10.5", fill:t.muted}, p+"%"));
    });
    [[5,"5秒"],[30,"30秒"],[300,"5分钟"],[1800,"30分钟"],[21600,"6小时"]].forEach(([sec,lbl])=>{
      const x = toX(sec);
      svg.appendChild(svgEl("text", {x, y:h-6, "text-anchor":"middle", "font-size":"10.5", fill:t.muted}, lbl));
    });
    [["me", t.me], ["them", t.accent]].forEach(([k, col])=>{
      const pts = L.points.map(p=>`${toX(p.sec).toFixed(1)},${toY(p[k]).toFixed(1)}`).join(" ");
      svg.appendChild(svgEl("polyline", {points:pts, fill:"none", stroke:col, "stroke-width":"2.6", "stroke-linecap":"round"}));
    });
    L.points.forEach(p=>{
      const cx = toX(p.sec);
      const hit = svgEl("circle", {cx, cy:toY((p.me+p.them)/2), r:10, fill:"transparent"});
      bindTip(hit, `${fmtSec(p.sec)}内回复比例：\n我：${p.me}%\n${R.meta.them}：${p.them}%`);
      svg.appendChild(hit);
    });
    wrap.appendChild(svg);
    return wrap;
  }

  function buildTug(){
    const rows = R.data.tug;
    const box = el("div");
    const hd = el("div", {class:"tug-head"});
    hd.appendChild(el("div"));
    hd.appendChild(el("div", {class:"l"}, "我更多 ←"));
    hd.appendChild(el("div", {class:"r"}, `→ ${R.meta.them}更多`));
    box.appendChild(hd);

    const list = el("div", {class:"tug-list"});
    rows.forEach(r=>{
      const mx = Math.max(r.me, r.them, 1);
      const row = el("div", {class:"tug-row"});
      const lbl = el("div", {class:"tug-label"});
      lbl.textContent = r.label;
      if(r.unit) lbl.appendChild(el("small", null, `(${r.unit})`));
      const left = el("div", {class:"tug-side tug-left"});
      const right = el("div", {class:"tug-side tug-right"});
      left.appendChild(el("span", {class:"tug-val", style:"color:var(--me)"}, fmtInt(r.me)));
      left.appendChild(el("div", {class:"tug-bar me", style:`width:${Math.max(4, r.me/mx*76).toFixed(1)}%`}));
      right.appendChild(el("div", {class:"tug-bar them", style:`width:${Math.max(4, r.them/mx*76).toFixed(1)}%`}));
      right.appendChild(el("span", {class:"tug-val", style:"color:var(--accent)"}, fmtInt(r.them)));
      row.appendChild(lbl); row.appendChild(left); row.appendChild(right);
      const ratio = r.me >= r.them ? (r.me / Math.max(r.them, 1)).toFixed(1) : (r.them / Math.max(r.me, 1)).toFixed(1);
      const win = r.me >= r.them ? "我" : R.meta.them;
      bindTip(row, `${r.label}：我 ${fmtInt(r.me)} vs ${R.meta.them} ${fmtInt(r.them)}（${win}是另一方的 ${ratio} 倍）`);
      list.appendChild(row);
    });
    box.appendChild(list);
    return box;
  }

  const builders = {
    calendar: buildCalendar, clock: buildClock, calls: buildCalls, goodnight: buildGoodnight,
    nicknames: buildNicknames, shift: buildShift, catch: buildCatch, latency: buildLatency, tug: buildTug,
  };

  function renderAll(){
    app.innerHTML = "";
    const cover = el("header", {class:"cover"});
    cover.appendChild(el("div", {class:"dates"}, R.header.dates));
    cover.appendChild(el("h1", {class:"title sensitive"}, R.header.title));
    const kpis = el("div", {class:"kpi-grid"});
    R.header.numbers.forEach(([num, lbl])=>{
      const c = el("div", {class:"kpi-card"});
      c.appendChild(el("div", {class:"kpi-num"}, num));
      c.appendChild(el("div", {class:"kpi-lbl"}, lbl));
      kpis.appendChild(c);
    });
    cover.appendChild(kpis);
    if(R.hooks && R.hooks.length){
      cover.appendChild(el("div", {class:"hooks-title"}, `先看 ${R.hooks.length} 个反差`));
      const ul = el("ul", {class:"hooks"});
      R.hooks.forEach((hk, i)=>{
        const li = el("li");
        li.appendChild(el("span", {class:"idx"}, String(i+1)));
        li.appendChild(el("span", {class:"sensitive"}, hk));
        ul.appendChild(li);
      });
      cover.appendChild(ul);
    }
    app.appendChild(cover);

    R.order.forEach((key, idx)=>{
      const sec = R.sections[key];
      const card = el("section", {class:"card in"});
      const k = el("div", {class:"sec-kicker"});
      k.appendChild(el("span", {class:"sec-num"}, String(idx+1).padStart(2,"0")));
      k.appendChild(el("span", null, "· " + sec.kicker));
      card.appendChild(k);
      card.appendChild(el("h2", {class:"sec-head sensitive"}, sec.headline));
      if(builders[key]) card.appendChild(builders[key]());
      if(sec.note) card.appendChild(el("p", {class:"sec-note sensitive"}, sec.note));
      app.appendChild(card);
    });

    const ft = el("footer");
    ft.appendChild(el("span", null, R.meta.footer));
    ft.appendChild(el("span", null, "100% 本地离线交互视图 · 零网络请求"));
    app.appendChild(ft);
  }

  // 初始化主题切换按钮
  const tg = document.getElementById("theme-group");
  Object.keys(R.themes).forEach(name=>{
    const b = el("button", {class:"theme-btn", "data-theme":name});
    b.appendChild(el("span", {class:"swatch", style:"background:" + R.themes[name].accent}));
    b.appendChild(document.createTextNode(name));
    b.addEventListener("click", ()=>applyTheme(name));
    tg.appendChild(b);
  });
  const blurBtn = document.getElementById("blur-btn");
  if(R.meta.share){
    blurBtn.style.display = "none";
  }else{
    blurBtn.addEventListener("click", ()=>{
      const on = document.body.classList.toggle("privacy-blur");
      blurBtn.classList.toggle("active", on);
      blurBtn.textContent = on ? "已开启防窥" : "截屏防窥";
    });
  }
  document.getElementById("print-btn").addEventListener("click", ()=>window.print());
  applyTheme(activeTheme);
})();
</script>
</body>
</html>
"""


def render_html(ctx: dict, out_path: str | Path) -> Path:
    """生成单文件离线交互式 HTML 报告，返回输出路径。"""
    payload = build_html_payload(ctx)
    title = html.escape(payload["header"]["title"] + " · ChatViz")
    content = (_HTML_TEMPLATE
               .replace("__TITLE__", title)
               .replace("__DATA_JSON__", _safe_json_for_script(payload)))
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(content, encoding="utf-8")
    return out
