/**
 * 纯浏览器原生 HTML5 Canvas 高清出图引擎。
 * 直接按像素坐标绘制杂志编辑部排版，输出锐利不发糊的 PNG：
 *  - 高清竖版长图（免费 720px 带水印 / 付费 1080px 无水印）
 *  - 朋友圈 / 小红书 6 张脱敏卡片（1080 × 1350，4:5 免裁切）
 *  - 单独分节卡片（1080px 宽）
 *  - 9:16 小红书 / 抖音竖屏高清封面卡（1080 × 1920，礼盒版专属）
 */

import { fmtInt, fmtSec, type ReportModel } from './analytics';
import { lerpHeatmap } from './themes';

const SERIF = '"Songti SC","Noto Serif CJK SC","Source Han Serif SC",Georgia,serif';
const SANS = '-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) {
      out.push('');
      continue;
    }
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line) {
        out.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function drawWrapped(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
): number {
  const lines = wrapLines(ctx, text, maxW);
  lines.forEach((ln, idx) => ctx.fillText(ln, x, y + idx * lineH));
  return lines.length * lineH;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number, accent: string) {
  ctx.save();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.12;
  ctx.font = `700 ${Math.round(w * 0.044)}px ${SANS}`;
  ctx.textAlign = 'center';
  const stepY = Math.round(w * 0.42);
  for (let y = 140; y < h; y += stepY) {
    ctx.save();
    ctx.translate(w / 2, y);
    ctx.rotate(-0.28);
    ctx.fillText('ChatViz 免费预览 · 购卡密解锁 1080p 无水印', 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------
// 各图表绘制器（在给定的 (x, y, w, h) 区域内精准绘制）
// ---------------------------------------------------------------

function drawChart(
  ctx: CanvasRenderingContext2D,
  report: ReportModel,
  key: string,
  x: number,
  y: number,
  w: number,
  h: number,
  includeWeeklyBars = false,
) {
  const t = report.meta.palette;
  ctx.save();
  ctx.textBaseline = 'top';

  if (key === 'calendar') {
    const c = report.calendar;
    const weeks = Math.max(c.weeks, 1);
    const padL = 38;
    const gap = 4;
    const cell = Math.max(8, Math.min(40, Math.floor((w - padL) / weeks) - gap));
    const topPad = 34;
    const pos = c.days.map((d) => d.count).filter((n) => n > 0).sort((a, b) => a - b);
    const vmax = pos.length ? pos[Math.min(pos.length - 1, Math.floor(pos.length * 0.97))] : 1;

    ctx.fillStyle = t.muted;
    ctx.font = `400 22px ${SANS}`;
    ctx.textAlign = 'right';
    for (const [wd, lbl] of [[0, '一'], [3, '四'], [6, '日']] as const) {
      ctx.fillText(lbl, x + padL - 12, y + topPad + wd * (cell + gap) + cell * 0.16);
    }

    let lastX = -999;
    ctx.textAlign = 'left';
    for (const d of c.days) {
      const cx = x + padL + d.weekIdx * (cell + gap);
      const cy = y + topPad + d.weekday * (cell + gap);
      if (d.isMonthStart && cx - lastX > 66) {
        lastX = cx;
        ctx.fillStyle = t.muted;
        ctx.font = `400 21px ${SANS}`;
        ctx.fillText(d.monthTag, cx, y);
      }
      ctx.fillStyle = d.count > 0 ? lerpHeatmap(t.heatmap, Math.pow(Math.min(d.count / vmax, 1), 0.45)) : t.blank;
      roundRect(ctx, cx, cy, cell, cell, 4);
      ctx.fill();
      if (d.isMark) {
        ctx.strokeStyle = t.ink;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    const calBottom = y + topPad + 7 * (cell + gap) + 16;
    // 图例
    ctx.fillStyle = t.muted;
    ctx.font = `400 20px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText('多', x + w, calBottom);
    t.heatmap.forEach((col, i) => {
      ctx.fillStyle = col;
      roundRect(ctx, x + w - 34 - (5 - i) * 24, calBottom + 2, 18, 18, 3);
      ctx.fill();
    });
    ctx.fillStyle = t.muted;
    ctx.fillText('少', x + w - 166, calBottom);

    // 关键里程碑文字
    const marks = c.days.filter((d) => d.note).slice(0, 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = t.ink;
    ctx.font = `500 22px ${SANS}`;
    marks.forEach((m, idx) => {
      ctx.fillText(m.note, x + padL + idx * 240, calBottom);
    });

    if (includeWeeklyBars && c.weekly.length && h - (calBottom - y) > 190) {
      const by = calBottom + 62;
      const bhMax = Math.min(180, y + h - by - 24);
      ctx.fillStyle = t.muted;
      ctx.font = `400 21px ${SANS}`;
      ctx.fillText('每个星期一共说了多少', x, by - 36);
      const maxW = Math.max(...c.weekly.map((wk) => wk.count), 1);
      const step = (w - padL) / c.weekly.length;
      const bw = Math.max(6, step - 6);
      let maxIdx = 0;
      c.weekly.forEach((wk, i) => {
        if (wk.count > c.weekly[maxIdx].count) maxIdx = i;
      });
      c.weekly.forEach((wk, i) => {
        const barH = Math.max(4, (wk.count / maxW) * bhMax);
        const bx = x + padL + i * step;
        const topY = by + bhMax - barH;
        ctx.fillStyle = t.accent;
        roundRect(ctx, bx, topY, bw, barH, 3);
        ctx.fill();
        if (i === maxIdx) {
          ctx.fillStyle = t.ink;
          ctx.font = `700 20px ${SANS}`;
          ctx.textAlign = 'center';
          ctx.fillText(fmtInt(wk.count), bx + bw / 2, topY - 26);
          ctx.textAlign = 'left';
        }
      });
    }
  } else if (key === 'clock') {
    const g = report.clock.grid;
    const padL = 40;
    const padB = 42;
    const gap = 4;
    const cw = Math.floor((w - padL - 23 * gap) / 24);
    const ch = Math.min(64, Math.floor((h - padB - 6 * gap) / 7));
    const maxV = Math.max(...g.flat(), 1);
    const wds = ['一', '二', '三', '四', '五', '六', '日'];

    g.forEach((row, r) => {
      ctx.fillStyle = t.muted;
      ctx.font = `400 22px ${SANS}`;
      ctx.textAlign = 'right';
      ctx.fillText(wds[r], x + padL - 12, y + r * (ch + gap) + ch * 0.25);
      row.forEach((v, c) => {
        const cx = x + padL + c * (cw + gap);
        const cy = y + r * (ch + gap);
        ctx.fillStyle = v > 0 ? lerpHeatmap(t.heatmap, Math.pow(v / maxV, 0.5)) : t.blank;
        roundRect(ctx, cx, cy, cw, ch, 4);
        ctx.fill();
      });
    });
    ctx.fillStyle = t.muted;
    ctx.font = `400 21px ${SANS}`;
    ctx.textAlign = 'center';
    for (let hr = 0; hr < 24; hr += 3) {
      ctx.fillText(`${hr}点`, x + padL + hr * (cw + gap) + cw / 2, y + 7 * (ch + gap) + 10);
    }
  } else if (key === 'calls') {
    const rows = report.calls.weekly;
    const padL = 56;
    const padB = 34;
    const padT = 32;
    const maxH = Math.max(...rows.map((r) => r.hours), 1);
    const chartH = h - padT - padB;
    const step = (w - padL) / Math.max(rows.length, 1);
    const bw = Math.max(8, step - 8);

    ctx.strokeStyle = t.rule;
    ctx.lineWidth = 1.5;
    for (const frac of [0, 0.5, 1]) {
      const gy = y + padT + (1 - frac) * chartH;
      ctx.beginPath();
      ctx.moveTo(x + padL, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = `400 20px ${SANS}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(maxH * frac)}h`, x + padL - 10, gy - 11);
    }
    rows.forEach((r, i) => {
      const bh = (r.hours / maxH) * chartH;
      const bx = x + padL + i * step;
      const by = y + padT + chartH - bh;
      ctx.fillStyle = r.highlight ? t.highlight : t.accentLight;
      roundRect(ctx, bx, by, bw, Math.max(bh, r.hours > 0 ? 4 : 0), 4);
      ctx.fill();
      if (r.highlight) {
        ctx.fillStyle = t.ink;
        ctx.font = `700 21px ${SANS}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${r.hours.toFixed(1)} 小时`, bx + bw / 2, by - 28);
      }
    });
  } else if (key === 'goodnight') {
    const rows = report.goodnight.rows;
    const legH = 38;
    const padL = 54;
    const padR = 16;
    const padB = 34;
    const plotH = h - legH - padB;
    const rh = Math.max(4, Math.min(14, plotH / Math.max(rows.length, 1)));
    const toX = (hr: number) => x + padL + ((Math.min(Math.max(hr, 20), 30) - 20) / 10) * (w - padL - padR);

    // 图例
    ctx.font = `400 21px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = t.me;
    ctx.beginPath();
    ctx.arc(x + 12, y + 12, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.ink;
    ctx.fillText('我说的晚安', x + 28, y);

    ctx.fillStyle = t.accent;
    ctx.beginPath();
    ctx.arc(x + 186, y + 12, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.ink;
    ctx.fillText(`${report.meta.them}说的晚安`, x + 202, y);

    ctx.strokeStyle = t.accentMid;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 360, y + 12);
    ctx.lineTo(x + 392, y + 12);
    ctx.stroke();
    ctx.fillText('说完还在聊', x + 402, y);

    // 垂直网格
    for (const [hr, lbl] of [[20, '晚上8点'], [22, '10点'], [24, '半夜0点'], [26, '2点'], [28, '4点'], [30, '早上6点']] as const) {
      const gx = toX(hr);
      ctx.strokeStyle = t.rule;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(gx, y + legH);
      ctx.lineTo(gx, y + legH + plotH);
      ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = `400 20px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(lbl, gx, y + legH + plotH + 8);
    }

    rows.forEach((r, i) => {
      const ry = y + legH + i * rh + rh / 2;
      const x1 = toX(r.startHour);
      const x2 = toX(r.endHour);
      if (r.extraMin > 0) {
        ctx.strokeStyle = r.longest ? t.highlight : r.lingered ? t.accentMid : t.faint;
        ctx.lineWidth = r.longest ? 4.5 : r.lingered ? 3 : 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, ry);
        ctx.lineTo(x2, ry);
        ctx.stroke();
      }
      ctx.fillStyle = r.who === 'me' ? t.me : t.accent;
      ctx.beginPath();
      ctx.arc(x1, ry, r.longest ? 5.5 : 3.8, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (key === 'nicknames' && report.nicknames) {
    const nd = report.nicknames;
    const legH = 42;
    const padL = 56;
    const padB = 26;
    const plotH = h - legH - padB;
    const n = nd.weeks.length;
    const toX = (i: number) => x + padL + (n <= 1 ? 0 : (i / (n - 1)) * (w - padL - 10));
    const toY = (v: number) => y + legH + (1 - v) * plotH;

    let lx = x;
    ctx.font = `400 21px ${SANS}`;
    ctx.textAlign = 'left';
    nd.series.forEach((s, idx) => {
      const col = s.name === '其他' ? t.other : t.nickColors[idx % t.nickColors.length];
      ctx.fillStyle = col;
      roundRect(ctx, lx, y + 3, 18, 18, 3);
      ctx.fill();
      ctx.fillStyle = t.ink;
      ctx.fillText(s.name, lx + 26, y);
      lx += ctx.measureText(s.name).width + 52;
    });

    const acc = new Array<number>(n).fill(0);
    nd.series.forEach((s, idx) => {
      const col = s.name === '其他' ? t.other : t.nickColors[idx % t.nickColors.length];
      const base = acc.slice();
      const top = base.map((b, i) => Math.min(1, b + (s.values[i] || 0)));
      ctx.beginPath();
      top.forEach((v, i) => {
        if (i === 0) ctx.moveTo(toX(i), toY(v));
        else ctx.lineTo(toX(i), toY(v));
      });
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(toX(i), toY(base[i]));
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      for (let i = 0; i < n; i++) acc[i] = top[i];
    });

    ctx.fillStyle = t.muted;
    ctx.font = `400 20px ${SANS}`;
    ctx.textAlign = 'right';
    for (const v of [0, 0.5, 1]) {
      ctx.fillText(`${Math.round(v * 100)}%`, x + padL - 10, toY(v) - 10);
    }
  } else if (key === 'shift') {
    const items = report.shift;
    const padL = 210;
    const padR = 100;
    const padB = 34;
    const rowH = (h - padB) / Math.max(items.length, 1);
    const floor = 0.05;
    const maxV = Math.max(...items.flatMap((i) => [i.rateBefore, i.rateAfter]), 1) * 3.5;
    const lMin = Math.log10(floor / 2);
    const lMax = Math.log10(maxV);
    const toX = (v: number) => x + padL + ((Math.log10(Math.max(v, floor)) - lMin) / (lMax - lMin)) * (w - padL - padR);

    for (const tk of [0.1, 1, 10, 100, 1000].filter((v) => v > floor / 2 && v < maxV)) {
      const gx = toX(tk);
      ctx.strokeStyle = t.rule;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h - padB);
      ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = `400 20px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(tk), gx, y + h - padB + 8);
    }
    items.forEach((it, idx) => {
      const ry = y + idx * rowH + rowH / 2;
      const rising = it.ratio >= 1;
      const col = rising ? t.accent : t.me;
      const x1 = toX(it.rateBefore);
      const x2 = toX(it.rateAfter);
      ctx.textAlign = 'right';
      ctx.fillStyle = t.ink;
      ctx.font = `500 24px ${SANS}`;
      ctx.fillText(`「${it.word}」`, x + padL - 18, ry - 22);
      ctx.fillStyle = t.muted;
      ctx.font = `400 18px ${SANS}`;
      ctx.fillText(`${fmtInt(it.before)} → ${fmtInt(it.after)} 次`, x + padL - 18, ry + 6);

      ctx.strokeStyle = col;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(x1, ry);
      ctx.lineTo(x2, ry);
      ctx.stroke();

      ctx.fillStyle = t.paper;
      ctx.strokeStyle = t.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x1, ry, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x2, ry, 10, 0, Math.PI * 2);
      ctx.fill();

      const fold = rising ? it.ratio : 1 / it.ratio;
      const badge = (rising ? '×' : '÷') + (fold >= 10 ? Math.round(fold) : fold.toFixed(1));
      ctx.textAlign = 'left';
      ctx.font = `700 22px ${SANS}`;
      ctx.fillText(badge, Math.max(x1, x2) + 18, ry - 12);
    });
  } else if (key === 'catch') {
    const items = report.catchphrases.slice(0, 4);
    const cols = items.length > 1 ? 2 : 1;
    const rowsN = Math.ceil(items.length / cols);
    const gap = 28;
    const cw = (w - gap * (cols - 1)) / cols;
    const ch = (h - gap * (rowsN - 1)) / rowsN;
    items.forEach((it, idx) => {
      const bx = x + (idx % cols) * (cw + gap);
      const by = y + Math.floor(idx / cols) * (ch + gap);
      ctx.fillStyle = t.ink;
      ctx.font = `600 26px ${SERIF}`;
      ctx.textAlign = 'left';
      ctx.fillText(`「${it.word}」`, bx, by);
      const w0 = it.origin === 'me' ? '我' : report.meta.them;
      const w1 = it.adopter === 'me' ? '我' : report.meta.them;
      ctx.fillStyle = t.muted;
      ctx.font = `400 19px ${SANS}`;
      ctx.fillText(`${w0}先说，${w1}从 ${it.adoptLabel} 起跟着说`, bx, by + 34);

      const py = by + 68;
      const ph = ch - 90;
      const n = Math.max(it.dates.length, 1);
      const maxY = Math.max(...it.me, ...it.them, 1);
      const toX = (i: number) => bx + (n <= 1 ? 0 : (i / (n - 1)) * cw);
      const toY = (v: number) => py + (1 - v / maxY) * ph;

      ctx.strokeStyle = t.rule;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx, py + ph);
      ctx.lineTo(bx + cw, py + ph);
      ctx.stroke();

      for (const [arr, col] of [[it.me, t.me], [it.them, t.accent]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        arr.forEach((v, i) => {
          if (i === 0) ctx.moveTo(toX(i), toY(v));
          else ctx.lineTo(toX(i), toY(v));
        });
        ctx.stroke();
      }
    });
  } else if (key === 'latency' && report.latency) {
    const L = report.latency;
    const padL = 62;
    const padR = 24;
    const padT = 26;
    const padB = 40;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const toX = (sec: number) => x + padL + (Math.log10(Math.max(sec, 1)) / Math.log10(21600)) * plotW;
    const toY = (pct: number) => y + padT + (1 - pct / 100) * plotH;

    for (const p of [0, 50, 100]) {
      const gy = toY(p);
      ctx.strokeStyle = t.rule;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(p === 50 ? [8, 6] : []);
      ctx.beginPath();
      ctx.moveTo(x + padL, gy);
      ctx.lineTo(x + w - padR, gy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = t.muted;
      ctx.font = `400 20px ${SANS}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${p}%`, x + padL - 10, gy - 11);
    }

    for (const [sec, lbl] of [[5, '5秒'], [30, '30秒'], [300, '5分钟'], [1800, '30分钟'], [21600, '6小时']] as const) {
      ctx.fillStyle = t.muted;
      ctx.font = `400 20px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(lbl, toX(sec), y + padT + plotH + 10);
    }

    // 淡色填充 + 双线
    for (const [prop, col, fill] of [['me', t.me, t.mePale], ['them', t.accent, t.accentPale]] as const) {
      ctx.beginPath();
      ctx.moveTo(toX(L.points[0].sec), toY(0));
      L.points.forEach((pt) => ctx.lineTo(toX(pt.sec), toY(pt[prop])));
      ctx.lineTo(toX(L.points[L.points.length - 1].sec), toY(0));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.globalAlpha = 0.45;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      L.points.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(toX(pt.sec), toY(pt[prop]));
        else ctx.lineTo(toX(pt.sec), toY(pt[prop]));
      });
      ctx.stroke();
    }

    // 右侧均值标注
    ctx.textAlign = 'right';
    ctx.fillStyle = t.muted;
    ctx.font = `400 20px ${SANS}`;
    ctx.fillText('平均等待', x + w - padR - 14, y + padT + 46);
    ctx.fillStyle = t.me;
    ctx.font = `700 24px ${SANS}`;
    ctx.fillText(`我 ${fmtSec(L.meMean)}`, x + w - padR - 14, y + padT + 78);
    ctx.fillStyle = t.accent;
    ctx.fillText(`${report.meta.them} ${fmtSec(L.themMean)}`, x + w - padR - 14, y + padT + 112);
  } else if (key === 'tug') {
    const rows = report.tug.slice(0, 11);
    const labelW = 200;
    const center = x + labelW + (w - labelW) / 2;
    const halfW = (w - labelW) / 2 - 12;
    const topH = 44;
    const rowH = Math.min(54, (h - topH) / Math.max(rows.length, 1));

    ctx.font = `700 23px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = t.me;
    ctx.fillText('我更多 ←', center - halfW / 2, y);
    ctx.fillStyle = t.accent;
    ctx.fillText(`→ ${report.meta.them}更多`, center + halfW / 2, y);

    ctx.strokeStyle = t.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(center, y + topH - 6);
    ctx.lineTo(center, y + topH + rows.length * rowH);
    ctx.stroke();

    rows.forEach((r, idx) => {
      const ry = y + topH + idx * rowH;
      const barH = Math.min(34, rowH * 0.66);
      const by = ry + (rowH - barH) / 2;
      const mx = Math.max(r.me, r.them, 1);
      const wm = (r.me / mx) * (halfW - 8);
      const wt = (r.them / mx) * (halfW - 8);

      ctx.textAlign = 'left';
      ctx.fillStyle = t.ink;
      ctx.font = `500 24px ${SANS}`;
      ctx.fillText(r.label, x, by + 4);

      ctx.fillStyle = t.me;
      roundRect(ctx, center - wm - 2, by, Math.max(wm, 4), barH, 4);
      ctx.fill();
      ctx.fillStyle = t.accent;
      roundRect(ctx, center + 2, by, Math.max(wt, 4), barH, 4);
      ctx.fill();

      ctx.font = `700 21px ${SANS}`;
      const meStr = fmtInt(r.me);
      const themStr = fmtInt(r.them);
      const meInside = wm > ctx.measureText(meStr).width + 20;
      ctx.textAlign = 'right';
      ctx.fillStyle = meInside ? t.paper : t.me;
      ctx.fillText(meStr, meInside ? center - 12 : center - wm - 12, by + 6);

      const themInside = wt > ctx.measureText(themStr).width + 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = themInside ? t.paper : t.accent;
      ctx.fillText(themStr, themInside ? center + 12 : center + wt + 12, by + 6);
    });
  }

  ctx.restore();
}

function sectionChartHeight(report: ReportModel, key: string): number {
  if (key === 'calendar') return 360;
  if (key === 'clock') return 420;
  if (key === 'calls') return 330;
  if (key === 'goodnight') return 520;
  if (key === 'nicknames') return 380;
  if (key === 'shift') return Math.max(260, report.shift.length * 76 + 50);
  if (key === 'catch') return report.catchphrases.length > 2 ? 460 : 240;
  if (key === 'latency') return 390;
  if (key === 'tug') return Math.min(640, report.tug.length * 54 + 60);
  return 360;
}

// ---------------------------------------------------------------
// 1. 高清竖版长图（1080px 无水印 / 720px 带水印免费预览）
// ---------------------------------------------------------------

function drawPersonaBlock(
  ctx: CanvasRenderingContext2D,
  report: ReportModel,
  x: number,
  y: number,
  maxW: number,
  compact = false,
): number {
  const t = report.meta.palette;
  const rows: Array<{ who: string; tags: string[]; fg: string; bg: string }> = [
    { who: '我', tags: report.personas.me, fg: t.me, bg: t.mePale },
    { who: report.meta.them, tags: report.personas.them, fg: t.accent, bg: t.accentPale },
  ];
  const fontSize = compact ? 21 : 23;
  const pillH = compact ? 38 : 42;
  const rowGap = compact ? 12 : 14;
  let cy = y;
  ctx.save();
  ctx.textBaseline = 'middle';
  for (const row of rows) {
    ctx.font = `700 ${fontSize}px ${SANS}`;
    ctx.fillStyle = row.fg;
    ctx.textAlign = 'left';
    const label = `${row.who}：`;
    ctx.fillText(label, x, cy + pillH / 2);
    let cx = x + ctx.measureText(label).width + 8;
    ctx.font = `600 ${fontSize - 1}px ${SANS}`;
    for (const tag of row.tags) {
      const tw = ctx.measureText(tag).width + 26;
      if (cx + tw > x + maxW) break;
      ctx.fillStyle = row.bg;
      roundRect(ctx, cx, cy, tw, pillH, pillH / 2);
      ctx.fill();
      ctx.fillStyle = row.fg;
      ctx.fillText(tag, cx + 13, cy + pillH / 2);
      cx += tw + 10;
    }
    cy += pillH + rowGap;
  }
  ctx.restore();
  return cy - y;
}

export function renderLongPosterCanvas(
  report: ReportModel,
  opts: { width?: number; watermark?: boolean } = {},
): HTMLCanvasElement {
  const targetW = opts.width ?? 1080;
  const scale = targetW / 1080;
  const W = 1080;
  const M = 56;
  const CW = W - M * 2;
  const t = report.meta.palette;

  // 先测高度
  const probe = document.createElement('canvas');
  const pctx = probe.getContext('2d')!;
  let totalH = 76;
  totalH += 44 + 86 + 320 + 134; // dates + title + 4 KPIs + persona block
  if (report.hooks.length) {
    pctx.font = `400 30px ${SANS}`;
    totalH += 56;
    for (const hk of report.hooks) {
      totalH += wrapLines(pctx, hk, CW - 54).length * 44 + 14;
    }
  }
  totalH += 72;
  for (const key of report.sectionOrder) {
    const sec = report.sections[key];
    totalH += 64;
    pctx.font = `600 42px ${SERIF}`;
    totalH += wrapLines(pctx, sec.headline, CW).length * 56 + 32;
    totalH += sectionChartHeight(report, key) + 34;
    if (sec.note) {
      pctx.font = `400 26px ${SERIF}`;
      totalH += wrapLines(pctx, sec.note, CW).length * 38 + 20;
    }
    totalH += 64;
  }
  totalH += 110;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(totalH * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.fillStyle = t.paper;
  ctx.fillRect(0, 0, W, totalH);
  ctx.textBaseline = 'top';

  let y = 76;
  // 封面
  ctx.fillStyle = t.muted;
  ctx.font = `400 24px ${SANS}`;
  ctx.fillText(report.header.dates, M, y);
  y += 44;

  ctx.fillStyle = t.ink;
  ctx.font = `600 66px ${SERIF}`;
  y += drawWrapped(ctx, report.header.title, M, y, CW, 78) + 34;

  report.header.numbers.forEach((item, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const nx = M + col * (CW / 2);
    const ny = y + row * 146;
    ctx.fillStyle = i === 0 ? t.accent : t.ink;
    ctx.font = `600 76px ${SERIF}`;
    ctx.fillText(item.num, nx, ny);
    ctx.fillStyle = t.muted;
    ctx.font = `400 24px ${SANS}`;
    ctx.fillText(item.label, nx, ny + 86);
  });
  y += 312;

  // 双人聊天人格签
  y += drawPersonaBlock(ctx, report, M, y, CW, false) + 22;

  if (report.hooks.length) {
    ctx.fillStyle = t.accent;
    ctx.font = `700 24px ${SANS}`;
    ctx.fillText(`先看 ${report.hooks.length} 个反差`, M, y);
    y += 48;
    report.hooks.forEach((hk, i) => {
      ctx.fillStyle = t.accent;
      ctx.font = `700 30px ${SERIF}`;
      ctx.fillText(String(i + 1), M, y);
      ctx.fillStyle = t.ink;
      ctx.font = `400 30px ${SANS}`;
      y += drawWrapped(ctx, hk, M + 52, y, CW - 52, 44) + 14;
    });
  }

  y += 42;
  ctx.strokeStyle = t.rule;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(M, y);
  ctx.lineTo(W - M, y);
  ctx.stroke();

  // 各节
  report.sectionOrder.forEach((key, idx) => {
    const sec = report.sections[key];
    y += 58;
    ctx.fillStyle = t.accent;
    ctx.font = `700 24px ${SANS}`;
    ctx.fillText(String(idx + 1).padStart(2, '0'), M, y);
    ctx.fillStyle = t.muted;
    ctx.font = `400 24px ${SANS}`;
    ctx.fillText(`· ${sec.kicker}`, M + 52, y);
    y += 42;

    ctx.fillStyle = t.ink;
    ctx.font = `600 42px ${SERIF}`;
    y += drawWrapped(ctx, sec.headline, M, y, CW, 56) + 28;

    const ch = sectionChartHeight(report, key);
    drawChart(ctx, report, key, M, y, CW, ch, false);
    y += ch + 32;

    if (sec.note) {
      ctx.fillStyle = '#6E6E6E';
      ctx.font = `400 26px ${SERIF}`;
      y += drawWrapped(ctx, sec.note, M, y, CW, 38) + 16;
    }
    y += 42;
    ctx.strokeStyle = t.rule;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(M, y);
    ctx.lineTo(W - M, y);
    ctx.stroke();
  });

  // 页脚
  y += 38;
  ctx.fillStyle = t.muted;
  ctx.font = `400 20px ${SANS}`;
  ctx.fillText(report.meta.footer, M, y);

  if (opts.watermark) {
    drawWatermark(ctx, W, totalH, t.accent);
  }
  return canvas;
}

// ---------------------------------------------------------------
// 2. 朋友圈 / 小红书 6 张脱敏卡片（1080 × 1350，4:5 免裁切）
// ---------------------------------------------------------------

export function renderMomentsCardCanvas(
  report: ReportModel,
  cardIndex: number, // 0 = cover, 1..5 = momentsOrder[cardIndex-1]
): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const M = 64;
  const CW = W - M * 2;
  const t = report.meta.palette;
  const total = report.momentsOrder.length + 1;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = t.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'top';

  // 外框线
  ctx.strokeStyle = t.rule;
  ctx.lineWidth = 2;
  roundRect(ctx, 18, 18, W - 36, H - 36, 28);
  ctx.stroke();

  // 顶栏
  const secKey = cardIndex === 0 ? 'cover' : report.momentsOrder[cardIndex - 1];
  const kicker = cardIndex === 0 ? '我们的聊天报告' : `· ${report.sections[secKey].kicker}`;
  ctx.fillStyle = t.accent;
  ctx.font = `700 24px ${SANS}`;
  ctx.fillText(kicker, M, 66);
  ctx.fillStyle = t.muted;
  ctx.font = `400 24px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${cardIndex + 1} / ${total}`, W - M, 66);
  ctx.textAlign = 'left';

  if (cardIndex === 0) {
    let y = 124;
    ctx.fillStyle = t.ink;
    ctx.font = `600 68px ${SERIF}`;
    y += drawWrapped(ctx, report.header.title, M, y, CW, 80) + 46;

    report.header.numbers.forEach((item, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const nx = M + col * (CW / 2);
      const ny = y + row * 144;
      ctx.fillStyle = i === 0 ? t.accent : t.ink;
      ctx.font = `600 74px ${SERIF}`;
      ctx.fillText(item.num, nx, ny);
      ctx.fillStyle = t.muted;
      ctx.font = `400 23px ${SANS}`;
      ctx.fillText(item.label, nx, ny + 84);
    });
    y += 308;

    // 封面双人人格签（朋友圈第 1/6 张高传播标签）
    y += drawPersonaBlock(ctx, report, M, y, CW, true) + 18;

    const shown = report.hooks.slice(0, 5);
    if (shown.length) {
      ctx.fillStyle = t.accent;
      ctx.font = `700 24px ${SANS}`;
      ctx.fillText(`先看 ${shown.length} 个反差`, M, y);
      y += 44;
      shown.forEach((hk, i) => {
        if (y > H - 150) return;
        ctx.fillStyle = t.accent;
        ctx.font = `700 27px ${SERIF}`;
        ctx.fillText(String(i + 1), M, y);
        ctx.fillStyle = t.ink;
        ctx.font = `400 27px ${SANS}`;
        y += drawWrapped(ctx, hk, M + 46, y, CW - 46, 40) + 12;
      });
    }
  } else {
    const sec = report.sections[secKey];
    let y = 120;
    ctx.fillStyle = t.ink;
    ctx.font = `600 46px ${SERIF}`;
    y += drawWrapped(ctx, sec.headline, M, y, CW, 62) + 32;

    const noteLines = sec.note ? wrapLines(ctx, sec.note, CW) : [];
    const noteH = noteLines.length * 36;
    const noteTop = H - 134 - noteH;
    const chartH = Math.max(320, noteTop - y - 40);
    drawChart(ctx, report, secKey, M, y, CW, chartH, secKey === 'calendar');

    if (sec.note) {
      ctx.fillStyle = '#6E6E6E';
      ctx.font = `400 25px ${SERIF}`;
      drawWrapped(ctx, sec.note, M, noteTop, CW, 36);
    }
  }

  // 底栏 CTA + 隐私承诺
  if (report.meta.cta) {
    ctx.fillStyle = t.accent;
    ctx.font = `700 24px ${SANS}`;
    ctx.fillText(report.meta.cta, M, H - 84);
  }
  ctx.fillStyle = t.muted;
  ctx.font = `400 21px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText('数据只在这台电脑上生成', W - M, H - 82);

  return canvas;
}

// ---------------------------------------------------------------
// 3. 9:16 小红书 / 抖音竖屏高清封面卡（1080 × 1920，礼盒版专属）
// ---------------------------------------------------------------

export function renderVerticalCoverCanvas(report: ReportModel): HTMLCanvasElement {
  const W = 1080;
  const H = 1920;
  const M = 78;
  const CW = W - M * 2;
  const t = report.meta.palette;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = t.paper;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'top';

  // 精致双细框（典藏杂志封皮感）
  ctx.strokeStyle = t.rule;
  ctx.lineWidth = 2;
  roundRect(ctx, 28, 28, W - 56, H - 56, 36);
  ctx.stroke();
  ctx.strokeStyle = t.accentLight;
  ctx.lineWidth = 1.5;
  roundRect(ctx, 44, 44, W - 88, H - 88, 28);
  ctx.stroke();

  let y = 128;
  ctx.fillStyle = t.accent;
  ctx.font = `700 26px ${SANS}`;
  ctx.fillText(`${report.meta.relation}聊天年鉴 · ${report.meta.themeKey}`, M, y);
  y += 46;
  ctx.fillStyle = t.muted;
  ctx.font = `400 24px ${SANS}`;
  ctx.fillText(report.header.dates, M, y);
  y += 66;

  ctx.fillStyle = t.ink;
  ctx.font = `600 80px ${SERIF}`;
  y += drawWrapped(ctx, report.header.title, M, y, CW, 96) + 64;

  // 4 个大数字
  report.header.numbers.forEach((item, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const nx = M + col * (CW / 2);
    const ny = y + row * 176;
    ctx.fillStyle = i === 0 ? t.accent : t.ink;
    ctx.font = `600 84px ${SERIF}`;
    ctx.fillText(item.num, nx, ny);
    ctx.fillStyle = t.muted;
    ctx.font = `400 26px ${SANS}`;
    ctx.fillText(item.label, nx, ny + 96);
  });
  y += 374;

  // 双人聊天人格签
  y += drawPersonaBlock(ctx, report, M, y, CW, false) + 20;

  // 迷你日历热力图镶嵌在封面中间
  drawChart(ctx, report, 'calendar', M, y, CW, 290, false);
  y += 326;

  // 反差金句
  const shown = report.hooks.slice(0, 5);
  if (shown.length) {
    ctx.fillStyle = t.accent;
    ctx.font = `700 26px ${SANS}`;
    ctx.fillText(`最扎心的 ${shown.length} 个反差`, M, y);
    y += 54;
    shown.forEach((hk, i) => {
      if (y > H - 180) return;
      ctx.fillStyle = t.accent;
      ctx.font = `700 32px ${SERIF}`;
      ctx.fillText(String(i + 1), M, y);
      ctx.fillStyle = t.ink;
      ctx.font = `400 32px ${SANS}`;
      y += drawWrapped(ctx, hk, M + 54, y, CW - 54, 48) + 20;
    });
  }

  if (report.meta.cta) {
    ctx.fillStyle = t.accent;
    ctx.font = `700 26px ${SANS}`;
    ctx.fillText(report.meta.cta, M, H - 110);
  }
  ctx.fillStyle = t.muted;
  ctx.font = `400 22px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText('100% 本地离线生成 · 零上传', W - M, H - 108);

  return canvas;
}

export async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas 导出 PNG 失败'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buf], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
