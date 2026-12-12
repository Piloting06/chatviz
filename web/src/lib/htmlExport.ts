/**
 * 浏览器端直接生成两类零外链单文件 HTML 成品：
 *  1. 单文件离线交互式 HTML 报告（PRO 及以上 / ADD_HTML 解锁）：断网双击即开，可实时切 5 套主题、悬停看明细、防窥截屏。
 *  2. 2026 跨年纪念册印刷级 A5 PDF 排版页（GIFT / ADD_GIFT 解锁）：自带 @page A5 印刷分页、扉页与目录，可直接打印或另存 PDF 装订。
 */

import type { ReportModel } from './analytics';
import { THEMES } from './themes';

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function safeJson(obj: unknown): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export function buildStandaloneInteractiveHtml(report: ReportModel): string {
  const payload = {
    meta: {
      relation: report.meta.relation,
      theme: report.meta.themeKey,
      them: report.meta.them,
      me: report.meta.me,
      share: report.meta.shareMode,
      footer: report.meta.footer,
    },
    themes: THEMES,
    header: report.header,
    personas: report.personas,
    hooks: report.hooks,
    sections: report.sections,
    order: report.sectionOrder,
    calendar: report.calendar,
    clock: report.clock,
    calls: report.calls,
    goodnight: report.goodnight,
    nicknames: report.nicknames,
    shift: report.shift,
    catchphrases: report.catchphrases,
    latency: report.latency,
    tug: report.tug,
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(report.header.title)} · ChatViz 离线交互报告</title>
<style>
:root{--accent:#D9647C;--accent-mid:#E89AAE;--accent-light:#F3C9D3;--accent-pale:#FBE9ED;--me:#5B8FD9;--me-pale:#E9F1FC;--highlight:#E39B3D;--ink:#333;--muted:#8C8C8C;--rule:#E4E1DC;--paper:#FDFCFB;--blank:#F1EFEC;--card:#FFF;
  --serif:"Songti SC","Noto Serif CJK SC","Source Han Serif SC",Georgia,serif;
  --sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--paper);color:var(--ink);font-family:var(--sans);transition:background-color .25s ease,color .25s ease}
.bar{position:sticky;top:0;z-index:40;backdrop-filter:blur(14px);background:color-mix(in srgb,var(--paper) 88%,transparent);border-bottom:1px solid var(--rule);padding:10px 18px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px}
.brand{font-size:13px;font-weight:700;color:var(--accent);display:flex;gap:8px;align-items:center}
.pill{font-size:11px;padding:2px 9px;border-radius:999px;background:var(--accent-pale);color:var(--accent)}
.ctrl{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.tg{display:inline-flex;background:var(--blank);padding:3px;border-radius:999px;gap:2px}
.tb{border:none;background:transparent;color:var(--muted);font-size:12px;padding:5px 10px;border-radius:999px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.tb.on{background:var(--card);color:var(--ink);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.sw{width:8px;height:8px;border-radius:50%;display:inline-block}
.btn{border:1px solid var(--rule);background:var(--card);color:var(--ink);font-size:12px;padding:5px 11px;border-radius:999px;cursor:pointer}
.btn.on{background:var(--accent);border-color:var(--accent);color:#fff}
.wrap{max-width:780px;margin:0 auto;padding:34px 22px 72px}
.cover{padding:10px 0 36px;border-bottom:1px solid var(--rule)}
.dates{font-size:13px;color:var(--muted);margin-bottom:10px}
h1{font-family:var(--serif);font-size:clamp(30px,6vw,48px);margin:0 0 28px;font-weight:600}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 18px;margin-bottom:32px}
.kn{font-family:var(--serif);font-size:clamp(34px,6vw,52px);line-height:1.05;font-variant-numeric:tabular-nums}
.kpi:first-child .kn{color:var(--accent)}
.kl{font-size:13px;color:var(--muted);margin-top:6px}
.ps{display:grid;gap:8px;margin-bottom:26px;padding:14px 16px;border-radius:14px;background:var(--blank)}
.pr{display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12.5px}
.pt{padding:3px 10px;border-radius:999px;font-weight:600;font-size:12px}
.ht{font-size:13px;font-weight:700;color:var(--accent);margin-bottom:12px}
.hooks{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.hooks li{display:grid;grid-template-columns:22px 1fr;gap:8px;font-size:16px;line-height:1.55}
.hooks .i{font-family:var(--serif);font-weight:700;color:var(--accent)}
section.sec{padding:40px 0;border-bottom:1px solid var(--rule)}
.sk{font-size:13px;color:var(--muted);display:flex;gap:8px;margin-bottom:10px}
.sn{color:var(--accent);font-weight:700}
.sh{font-family:var(--serif);font-size:clamp(22px,4vw,29px);font-weight:600;line-height:1.3;margin:0 0 20px;white-space:pre-line}
.st{font-family:var(--serif);font-size:14.5px;line-height:1.68;color:#6E6E6E;margin:16px 0 0;white-space:pre-line}
.box{width:100%;overflow-x:auto}
.box svg{width:100%;height:auto;display:block}
.tug-r{display:grid;grid-template-columns:96px 1fr 1fr;align-items:center;padding:4px 6px;border-radius:8px}
.tug-r:hover{background:var(--blank)}
.tug-s{display:flex;align-items:center;height:24px}
.tug-l{justify-content:flex-end;border-right:1px solid var(--rule);padding-right:3px}
.tug-ri{justify-content:flex-start;padding-left:3px}
.tbar{height:20px;border-radius:3px}
.tval{font-size:12px;font-weight:700;padding:0 6px;font-variant-numeric:tabular-nums}
.blur .sens{filter:blur(5px);user-select:none}
#tip{position:fixed;pointer-events:none;z-index:90;background:rgba(24,26,30,.94);color:#fff;font-size:12px;line-height:1.45;padding:7px 11px;border-radius:8px;opacity:0;transition:opacity .12s ease;white-space:pre-line}
#tip.on{opacity:1}
footer{padding-top:26px;font-size:12px;color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
@media print{.bar,#tip{display:none!important}section.sec{break-inside:avoid}}
</style>
</head>
<body>
<div class="bar">
  <div class="brand"><span>ChatViz · 离线交互报告</span><span class="pill" id="rb"></span></div>
  <div class="ctrl">
    <div class="tg" id="tg"></div>
    <button class="btn" id="bb">截屏防窥</button>
    <button class="btn" id="pb">打印 / PDF</button>
  </div>
</div>
<main class="wrap" id="app"></main>
<div id="tip"></div>
<script type="application/json" id="data">${safeJson(payload)}</script>
<script>
(function(){
  const R=JSON.parse(document.getElementById("data").textContent);
  let tk=R.meta.theme||"樱粉";
  const tip=document.getElementById("tip"),app=document.getElementById("app");
  document.getElementById("rb").textContent=R.meta.relation+(R.meta.share?" · 脱敏版":" · 私密版");
  const T=()=>R.themes[tk]||R.themes["樱粉"];
  const fmt=n=>Number(n).toLocaleString("en-US");
  const el=(t,a,tx)=>{const n=document.createElement(t);if(a)Object.entries(a).forEach(([k,v])=>k==="class"?n.className=v:n.setAttribute(k,v));if(tx!==undefined)n.textContent=tx;return n};
  const sv=(t,a,tx)=>{const n=document.createElementNS("http://www.w3.org/2000/svg",t);if(a)Object.entries(a).forEach(([k,v])=>n.setAttribute(k,v));if(tx!==undefined)n.textContent=tx;return n};
  const lerp=(st,r)=>{r=Math.max(0,Math.min(1,r));const i=r*(st.length-1),a=Math.floor(i),b=Math.min(a+1,st.length-1),f=i-a;const h=x=>[parseInt(x.slice(1,3),16),parseInt(x.slice(3,5),16),parseInt(x.slice(5,7),16)];const ca=h(st[a]),cb=h(st[b]);return"rgb("+[0,1,2].map(k=>Math.round(ca[k]+(cb[k]-ca[k])*f)).join(",")+")"};
  const bind=(n,s)=>{n.style.cursor="pointer";n.onmouseenter=e=>{tip.textContent=s;tip.classList.add("on");tip.style.left=Math.min(e.clientX+12,innerWidth-240)+"px";tip.style.top=Math.max(e.clientY-44,10)+"px"};n.onmousemove=e=>{tip.style.left=Math.min(e.clientX+12,innerWidth-240)+"px";tip.style.top=Math.max(e.clientY-44,10)+"px"};n.onmouseleave=()=>tip.classList.remove("on")};

  function chartCal(){
    const c=R.calendar,t=T(),box=el("div",{class:"box"}),wN=Math.max(c.weeks,1),cell=Math.max(10,Math.min(24,Math.floor(660/wN))),g=2,pL=28,pT=22,W=Math.max(540,pL+wN*(cell+g)+12),H=pT+7*(cell+g)+24;
    const svg=sv("svg",{viewBox:"0 0 "+W+" "+H});
    const pos=c.days.map(d=>d.count).filter(n=>n>0).sort((a,b)=>a-b),vmax=pos.length?pos[Math.floor(pos.length*0.97)]:1;
    [[0,"一"],[3,"四"],[6,"日"]].forEach(([wd,l])=>svg.appendChild(sv("text",{x:pL-8,y:pT+wd*(cell+g)+cell*0.72,"text-anchor":"end","font-size":"11",fill:t.muted},l)));
    let lx=-999;
    c.days.forEach(d=>{
      const x=pL+d.weekIdx*(cell+g),y=pT+d.weekday*(cell+g);
      if(d.isMonthStart&&x-lx>36){lx=x;svg.appendChild(sv("text",{x,y:14,"font-size":"11",fill:t.muted},d.monthTag))}
      const rc=sv("rect",{x,y,width:cell,height:cell,rx:2.5,fill:d.count>0?lerp(t.heatmap,Math.pow(Math.min(d.count/vmax,1),0.45)):t.blank,stroke:d.isMark?t.ink:"none","stroke-width":d.isMark?"1.5":"0"});
      bind(rc,d.label+"："+fmt(d.count)+" 条"+(d.note?"\\n"+d.note:""));
      svg.appendChild(rc);
    });
    box.appendChild(svg);return box;
  }
  function chartClock(){
    const g=R.clock.grid,tot=R.clock.total,t=T(),box=el("div",{class:"box"}),cw=25,ch=22,gap=2,pL=28,W=pL+24*(cw+gap)+6,H=10+7*(ch+gap)+24,svg=sv("svg",{viewBox:"0 0 "+W+" "+H}),mx=Math.max(...g.flat(),1),wds=["一","二","三","四","五","六","日"];
    g.forEach((row,r)=>{svg.appendChild(sv("text",{x:pL-8,y:10+r*(ch+gap)+ch*0.7,"text-anchor":"end","font-size":"11",fill:t.muted},wds[r]));row.forEach((v,c)=>{const rc=sv("rect",{x:pL+c*(cw+gap),y:10+r*(ch+gap),width:cw,height:ch,rx:2.5,fill:v>0?lerp(t.heatmap,Math.pow(v/mx,0.5)):t.blank});bind(rc,"星期"+wds[r]+" "+c+":00-"+(c+1)+":00\\n"+fmt(v)+" 条（"+(v/tot*100).toFixed(1)+"%）");svg.appendChild(rc)})});
    for(let h=0;h<24;h+=3)svg.appendChild(sv("text",{x:pL+h*(cw+gap)+cw/2,y:H-6,"text-anchor":"middle","font-size":"11",fill:t.muted},h+"点"));
    box.appendChild(svg);return box;
  }
  function chartCalls(){
    const rows=R.calls.weekly,t=T(),box=el("div",{class:"box"}),W=680,H=180,pL=34,pB=24,pT=20,mx=Math.max(...rows.map(r=>r.hours),1),svg=sv("svg",{viewBox:"0 0 "+W+" "+H}),bw=Math.max(6,(W-pL-10)/Math.max(rows.length,1)-4);
    rows.forEach((r,i)=>{const x=pL+i*((W-pL-10)/rows.length),bh=(r.hours/mx)*(H-pT-pB),y=H-pB-bh,rc=sv("rect",{x,y,width:bw,height:Math.max(bh,r.hours>0?2:0),rx:3,fill:r.highlight?t.highlight:t.accentLight});bind(rc,r.label+" 周："+r.hours+" 小时");svg.appendChild(rc)});
    box.appendChild(svg);return box;
  }
  function chartGn(){
    const rows=R.goodnight.rows,t=T(),box=el("div",{class:"box"}),W=680,pL=42,pR=14,rh=Math.max(4.5,Math.min(10,300/Math.max(rows.length,1))),H=10+rows.length*rh+24,svg=sv("svg",{viewBox:"0 0 "+W+" "+H});
    const toX=h=>pL+((Math.min(Math.max(h,20),30)-20)/10)*(W-pL-pR);
    [20,22,24,26,28,30].forEach(h=>{const x=toX(h);svg.appendChild(sv("line",{x1:x,y1:8,x2:x,y2:H-24,stroke:t.rule}));svg.appendChild(sv("text",{x,y:H-6,"text-anchor":"middle","font-size":"10",fill:t.muted},(h%24)+"点"))});
    rows.forEach((r,i)=>{const y=10+i*rh+rh/2,x1=toX(r.startHour),x2=toX(r.endHour);if(r.extraMin>0){const l=sv("line",{x1,y1:y,x2,y2:y,stroke:r.longest?t.highlight:(r.lingered?t.accentMid:t.rule),"stroke-width":r.longest?"2.6":"1.8"});bind(l,r.label+"：说完晚安又聊了 "+r.extraMin+" 分钟");svg.appendChild(l)}const c=sv("circle",{cx:x1,cy:y,r:r.longest?3.6:2.5,fill:r.who==="me"?t.me:t.accent});bind(c,r.label+"：晚安后 "+r.extraMin+" 分钟");svg.appendChild(c)});
    box.appendChild(svg);return box;
  }
  function chartLat(){
    const L=R.latency,t=T(),box=el("div",{class:"box"}),W=680,H=220,pL=42,pR=14,pT=12,pB=28,svg=sv("svg",{viewBox:"0 0 "+W+" "+H});
    const toX=s=>pL+(Math.log10(Math.max(s,1))/Math.log10(21600))*(W-pL-pR),toY=p=>pT+(1-p/100)*(H-pT-pB);
    [0,50,100].forEach(p=>{const y=toY(p);svg.appendChild(sv("line",{x1:pL,y1:y,x2:W-pR,y2:y,stroke:t.rule,"stroke-dasharray":p===50?"4 4":"none"}));svg.appendChild(sv("text",{x:pL-8,y:y+4,"text-anchor":"end","font-size":"10",fill:t.muted},p+"%"))});
    [[5,"5秒"],[30,"30秒"],[300,"5分钟"],[1800,"30分钟"],[21600,"6小时"]].forEach(([s,l])=>svg.appendChild(sv("text",{x:toX(s),y:H-6,"text-anchor":"middle","font-size":"10",fill:t.muted},l)));
    [["me",t.me],["them",t.accent]].forEach(([k,col])=>svg.appendChild(sv("polyline",{points:L.points.map(p=>toX(p.sec).toFixed(1)+","+toY(p[k]).toFixed(1)).join(" "),fill:"none",stroke:col,"stroke-width":"2.6"})));
    L.points.forEach(p=>{const hit=sv("circle",{cx:toX(p.sec),cy:toY((p.me+p.them)/2),r:10,fill:"transparent"});bind(hit,p.sec+" 秒内回复：\\n我 "+p.me+"% · "+R.meta.them+" "+p.them+"%");svg.appendChild(hit)});
    box.appendChild(svg);return box;
  }
  function chartTug(){
    const box=el("div"),t=T();
    R.tug.forEach(r=>{
      const mx=Math.max(r.me,r.them,1),row=el("div",{class:"tug-r"});
      row.appendChild(el("div",{style:"font-size:14px"},r.label));
      const l=el("div",{class:"tug-s tug-l"}),ri=el("div",{class:"tug-s tug-ri"});
      l.appendChild(el("span",{class:"tval",style:"color:"+t.me},fmt(r.me)));
      l.appendChild(el("div",{class:"tbar",style:"background:"+t.me+";width:"+Math.max(4,r.me/mx*76).toFixed(1)+"%"}));
      ri.appendChild(el("div",{class:"tbar",style:"background:"+t.accent+";width:"+Math.max(4,r.them/mx*76).toFixed(1)+"%"}));
      ri.appendChild(el("span",{class:"tval",style:"color:"+t.accent},fmt(r.them)));
      row.appendChild(l);row.appendChild(ri);box.appendChild(row);
    });
    return box;
  }
  const map={calendar:chartCal,clock:chartClock,calls:chartCalls,goodnight:chartGn,latency:chartLat,tug:chartTug};

  function draw(){
    app.innerHTML="";
    const cv=el("header",{class:"cover"});
    cv.appendChild(el("div",{class:"dates"},R.header.dates));
    cv.appendChild(el("h1",{class:"sens"},R.header.title));
    const kp=el("div",{class:"kpis"});
    R.header.numbers.forEach(n=>{const d=el("div",{class:"kpi"});d.appendChild(el("div",{class:"kn"},n.num));d.appendChild(el("div",{class:"kl"},n.label));kp.appendChild(d)});
    cv.appendChild(kp);
    if(R.personas){
      const t=T(),ps=el("div",{class:"ps"});
      [["我",R.personas.me,t.me,t.mePale],[R.meta.them,R.personas.them,t.accent,t.accentPale]].forEach(([who,tags,fg,bg])=>{
        const pr=el("div",{class:"pr"});pr.appendChild(el("strong",{style:"color:"+fg},who+"："));
        tags.forEach(tg=>pr.appendChild(el("span",{class:"pt",style:"color:"+fg+";background:"+bg},tg)));
        ps.appendChild(pr);
      });
      cv.appendChild(ps);
    }
    if(R.hooks.length){
      cv.appendChild(el("div",{class:"ht"},"先看 "+R.hooks.length+" 个反差"));
      const ul=el("ul",{class:"hooks"});
      R.hooks.forEach((h,i)=>{const li=el("li");li.appendChild(el("span",{class:"i"},String(i+1)));li.appendChild(el("span",{class:"sens"},h));ul.appendChild(li)});
      cv.appendChild(ul);
    }
    app.appendChild(cv);
    R.order.forEach((k,i)=>{
      const s=R.sections[k],sec=el("section",{class:"sec"});
      const sk=el("div",{class:"sk"});sk.appendChild(el("span",{class:"sn"},String(i+1).padStart(2,"0")));sk.appendChild(el("span",null,"· "+s.kicker));
      sec.appendChild(sk);sec.appendChild(el("h2",{class:"sh sens"},s.headline));
      if(map[k])sec.appendChild(map[k]());
      if(s.note)sec.appendChild(el("p",{class:"st sens"},s.note));
      app.appendChild(sec);
    });
    const ft=el("footer");ft.appendChild(el("span",null,R.meta.footer));ft.appendChild(el("span",null,"ChatViz 离线交互报告"));app.appendChild(ft);
  }
  function setTheme(name){
    tk=name;const t=T(),s=document.documentElement.style;
    [["--accent",t.accent],["--accent-mid",t.accentMid],["--accent-light",t.accentLight],["--accent-pale",t.accentPale],
     ["--me",t.me],["--me-pale",t.mePale],["--highlight",t.highlight],["--ink",t.ink],["--muted",t.muted],["--rule",t.rule],
     ["--paper",t.paper],["--blank",t.blank]].forEach(([k,v])=>s.setProperty(k,v));
    document.querySelectorAll(".tb").forEach(b=>b.classList.toggle("on",b.dataset.t===name));
    draw();
  }
  const tg=document.getElementById("tg");
  Object.keys(R.themes).forEach(n=>{
    const b=el("button",{class:"tb","data-t":n});
    b.appendChild(el("span",{class:"sw",style:"background:"+R.themes[n].accent}));
    b.appendChild(document.createTextNode(n));
    b.onclick=()=>setTheme(n);
    tg.appendChild(b);
  });
  const bb=document.getElementById("bb");
  if(R.meta.share)bb.style.display="none";
  else bb.onclick=()=>{const on=document.body.classList.toggle("blur");bb.classList.toggle("on",on);bb.textContent=on?"已防窥":"截屏防窥"};
  document.getElementById("pb").onclick=()=>window.print();
  setTheme(tk);
})();
</script>
</body>
</html>`;
}

export function buildKeepsakeBookletHtml(report: ReportModel, cardDataUrls: Array<{ title: string; dataUrl: string }>): string {
  const t = report.meta.palette;
  const pages = cardDataUrls
    .map(
      (c, i) => `
    <section class="sheet">
      <div class="sheet-inner">
        <img src="${c.dataUrl}" alt="${escHtml(c.title)}" />
      </div>
      <div class="folio">${String(i + 1).padStart(2, '0')} · ${escHtml(c.title)}</div>
    </section>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escHtml(report.header.title)} · 2026 印刷纪念册</title>
<style>
@page { size: A5 portrait; margin: 10mm; }
*{box-sizing:border-box}
body{margin:0;background:#EAE6DF;font-family:"Songti SC","Noto Serif CJK SC",Georgia,serif;color:${t.ink}}
.toolbar{position:sticky;top:0;z-index:20;background:#fff;border-bottom:1px solid #ddd;padding:12px 20px;display:flex;justify-content:space-between;align-items:center;font-family:-apple-system,"PingFang SC",sans-serif}
.toolbar button{background:${t.accent};color:#fff;border:none;padding:8px 18px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer}
.book{display:flex;flex-direction:column;align-items:center;gap:24px;padding:28px 16px 60px}
.sheet{width:148mm;min-height:200mm;background:${t.paper};padding:10mm 9mm 8mm;box-shadow:0 12px 34px rgba(0,0,0,.12);display:flex;flex-direction:column;justify-content:space-between;page-break-after:always}
.cover-sheet{justify-content:center;align-items:center;text-align:center;border:1.5px solid ${t.accentLight}}
.cover-kicker{font-size:11pt;letter-spacing:.18em;color:${t.accent};margin-bottom:14mm}
.cover-title{font-size:26pt;line-height:1.3;margin:0 0 8mm}
.cover-dates{font-size:10.5pt;color:${t.muted};margin-bottom:18mm}
.cover-foot{font-size:9pt;color:${t.muted};margin-top:20mm}
.sheet-inner{flex:1;display:flex;align-items:center;justify-content:center}
.sheet-inner img{max-width:100%;max-height:176mm;object-fit:contain;border-radius:4px}
.folio{text-align:center;font-size:9pt;color:${t.muted};padding-top:4mm}
@media print{body{background:#fff}.toolbar{display:none}.book{padding:0;gap:0}.sheet{box-shadow:none;width:100%;min-height:190mm;padding:0}}
</style>
</head>
<body>
<div class="toolbar">
  <div><strong>ChatViz · 2026 印刷级 A5 纪念册排版</strong>（按 Ctrl+P / ⌘+P → 目标选「另存为 PDF」→ 纸张 A5 / 勾选背景图形）</div>
  <button id="print-book-btn">打印 / 另存为印刷 PDF</button>
</div>
<script>document.getElementById("print-book-btn").addEventListener("click",function(){window.print()});</script>
<div class="book">
  <section class="sheet cover-sheet">
    <div class="cover-kicker">CHATVIZ ARCHIVE · ${escHtml(report.meta.relation)}典藏纪念册</div>
    <h1 class="cover-title">${escHtml(report.header.title)}</h1>
    <div class="cover-dates">${escHtml(report.header.dates)}</div>
    <div style="width:36mm;height:1px;background:${t.accent};margin:0 auto"></div>
    <div class="cover-foot">${escHtml(report.meta.footer)}</div>
  </section>
  ${pages}
</div>
</body>
</html>`;
}
