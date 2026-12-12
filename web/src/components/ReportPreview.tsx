import React, { useState } from 'react';
import { fmtInt, fmtSec, type ReportModel } from '../lib/analytics';
import { lerpHeatmap } from '../lib/themes';

interface Props {
  report: ReportModel;
}

export const ReportPreview: React.FC<Props> = ({ report }) => {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const t = report.meta.palette;

  const show = (e: React.MouseEvent, text: string) =>
    setTip({ x: Math.min(e.clientX + 14, window.innerWidth - 250), y: Math.max(e.clientY - 46, 12), text });
  const hide = () => setTip(null);

  const renderCalendar = () => {
    const c = report.calendar;
    const weeks = Math.max(c.weeks, 1);
    const cell = Math.max(10, Math.min(24, Math.floor(650 / weeks)));
    const gap = 2;
    const padL = 28;
    const padT = 22;
    const w = Math.max(540, padL + weeks * (cell + gap) + 12);
    const h = padT + 7 * (cell + gap) + 28;
    const pos = c.days.map((d) => d.count).filter((n) => n > 0).sort((a, b) => a - b);
    const vmax = pos.length ? pos[Math.min(pos.length - 1, Math.floor(pos.length * 0.97))] : 1;

    let lastX = -999;
    const monthLabels: Array<{ x: number; text: string }> = [];
    for (const d of c.days) {
      const x = padL + d.weekIdx * (cell + gap);
      if (d.isMonthStart && x - lastX > 36) {
        lastX = x;
        monthLabels.push({ x, text: d.monthTag });
      }
    }

    return (
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${w} ${h}`}>
          {([[0, '一'], [3, '四'], [6, '日']] as const).map(([wd, lbl]) => (
            <text key={wd} x={padL - 8} y={padT + wd * (cell + gap) + cell * 0.72} textAnchor="end" fontSize="11" fill={t.muted}>
              {lbl}
            </text>
          ))}
          {monthLabels.map((ml, i) => (
            <text key={i} x={ml.x} y={14} fontSize="11" fill={t.muted}>{ml.text}</text>
          ))}
          {c.days.map((d) => {
            const x = padL + d.weekIdx * (cell + gap);
            const y = padT + d.weekday * (cell + gap);
            const fill = d.count > 0 ? lerpHeatmap(t.heatmap, Math.pow(Math.min(d.count / vmax, 1), 0.45)) : t.blank;
            return (
              <rect
                key={d.dateKey}
                x={x}
                y={y}
                width={cell}
                height={cell}
                rx={2.5}
                fill={fill}
                stroke={d.isMark ? t.ink : 'none'}
                strokeWidth={d.isMark ? 1.5 : 0}
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => show(e, `${d.label}：${fmtInt(d.count)} 条${d.note ? `\n${d.note}` : ''}`)}
                onMouseMove={(e) => show(e, `${d.label}：${fmtInt(d.count)} 条${d.note ? `\n${d.note}` : ''}`)}
                onMouseLeave={hide}
              />
            );
          })}
          <text x={w - 108} y={h - 8} fontSize="10" fill={t.muted} textAnchor="end">少</text>
          {t.heatmap.map((col, i) => (
            <rect key={i} x={w - 102 + i * 14} y={h - 17} width={11} height={11} rx={2} fill={col} />
          ))}
          <text x={w - 28} y={h - 8} fontSize="10" fill={t.muted}>多</text>
        </svg>
      </div>
    );
  };

  const renderClock = () => {
    const g = report.clock.grid;
    const tot = report.clock.total;
    const cw = 25;
    const ch = 22;
    const gap = 2;
    const padL = 28;
    const w = padL + 24 * (cw + gap) + 6;
    const h = 10 + 7 * (ch + gap) + 24;
    const maxV = Math.max(...g.flat(), 1);
    const wds = ['一', '二', '三', '四', '五', '六', '日'];
    return (
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${w} ${h}`}>
          {g.map((row, r) => (
            <g key={r}>
              <text x={padL - 8} y={10 + r * (ch + gap) + ch * 0.7} textAnchor="end" fontSize="11" fill={t.muted}>{wds[r]}</text>
              {row.map((v, c) => (
                <rect
                  key={c}
                  x={padL + c * (cw + gap)}
                  y={10 + r * (ch + gap)}
                  width={cw}
                  height={ch}
                  rx={2.5}
                  fill={v > 0 ? lerpHeatmap(t.heatmap, Math.pow(v / maxV, 0.5)) : t.blank}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={(e) => show(e, `星期${wds[r]} ${c}:00–${c + 1}:00\n${fmtInt(v)} 条（${((v / tot) * 100).toFixed(1)}%）`)}
                  onMouseMove={(e) => show(e, `星期${wds[r]} ${c}:00–${c + 1}:00\n${fmtInt(v)} 条（${((v / tot) * 100).toFixed(1)}%）`)}
                  onMouseLeave={hide}
                />
              ))}
            </g>
          ))}
          {[0, 3, 6, 9, 12, 15, 18, 21].map((hr) => (
            <text key={hr} x={padL + hr * (cw + gap) + cw / 2} y={h - 6} textAnchor="middle" fontSize="11" fill={t.muted}>{hr}点</text>
          ))}
        </svg>
      </div>
    );
  };

  const renderCalls = () => {
    const rows = report.calls.weekly;
    const w = 680;
    const h = 184;
    const padL = 36;
    const padB = 22;
    const padT = 22;
    const maxH = Math.max(...rows.map((r) => r.hours), 1);
    const step = (w - padL - 10) / Math.max(rows.length, 1);
    const bw = Math.max(6, step - 4);
    return (
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${w} ${h}`}>
          {[0, 0.5, 1].map((f) => {
            const gy = h - padB - f * (h - padT - padB);
            return (
              <g key={f}>
                <line x1={padL} y1={gy} x2={w - 8} y2={gy} stroke={t.rule} />
                <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill={t.muted}>{Math.round(maxH * f)}h</text>
              </g>
            );
          })}
          {rows.map((r, i) => {
            const bh = (r.hours / maxH) * (h - padT - padB);
            const x = padL + i * step;
            const y = h - padB - bh;
            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={bw}
                height={Math.max(bh, r.hours > 0 ? 2 : 0)}
                rx={3}
                fill={r.highlight ? t.highlight : t.accentLight}
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => show(e, `${r.label} 这一周：${r.hours.toFixed(1)} 小时${r.highlight ? `\n${r.highlight}` : ''}`)}
                onMouseLeave={hide}
              />
            );
          })}
        </svg>
      </div>
    );
  };

  const renderGoodnight = () => {
    const rows = report.goodnight.rows;
    const w = 680;
    const padL = 42;
    const padR = 14;
    const rh = Math.max(4.5, Math.min(10, 300 / Math.max(rows.length, 1)));
    const h = 10 + rows.length * rh + 24;
    const toX = (hr: number) => padL + ((Math.min(Math.max(hr, 20), 30) - 20) / 10) * (w - padL - padR);
    return (
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${w} ${h}`}>
          {[20, 22, 24, 26, 28, 30].map((hr) => {
            const x = toX(hr);
            return (
              <g key={hr}>
                <line x1={x} y1={8} x2={x} y2={h - 24} stroke={t.rule} />
                <text x={x} y={h - 6} textAnchor="middle" fontSize="10" fill={t.muted}>{hr % 24}点</text>
              </g>
            );
          })}
          {rows.map((r, i) => {
            const y = 10 + i * rh + rh / 2;
            const x1 = toX(r.startHour);
            const x2 = toX(r.endHour);
            const msg = `${r.label}：${r.who === 'me' ? '我' : report.meta.them}说晚安${r.extraMin > 0 ? `，之后又聊了 ${r.extraMin} 分钟` : '，说完就睡了'}`;
            return (
              <g key={r.dateKey} style={{ cursor: 'pointer' }} onMouseEnter={(e) => show(e, msg)} onMouseLeave={hide}>
                {r.extraMin > 0 && (
                  <line
                    x1={x1}
                    y1={y}
                    x2={x2}
                    y2={y}
                    stroke={r.longest ? t.highlight : r.lingered ? t.accentMid : t.faint}
                    strokeWidth={r.longest ? 2.8 : r.lingered ? 2 : 1.2}
                    strokeLinecap="round"
                  />
                )}
                <circle cx={x1} cy={y} r={r.longest ? 3.8 : 2.6} fill={r.who === 'me' ? t.me : t.accent} />
              </g>
            );
          })}
        </svg>
      </div>
    );
  };

  const renderNicknames = () => {
    const nd = report.nicknames;
    if (!nd) return null;
    const w = 680;
    const h = 200;
    const padL = 36;
    const padB = 22;
    const padT = 8;
    const n = nd.weeks.length;
    const toX = (i: number) => padL + (n <= 1 ? 0 : (i / (n - 1)) * (w - padL - 12));
    const toY = (v: number) => padT + (1 - v) * (h - padT - padB);
    const acc = new Array<number>(n).fill(0);

    return (
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 10, fontSize: 12, color: t.muted }}>
          {nd.series.map((s, idx) => (
            <span key={s.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <i style={{ width: 10, height: 10, borderRadius: 2, background: t.nickColors[idx % t.nickColors.length], display: 'inline-block' }} />
              {s.name}
            </span>
          ))}
        </div>
        <div className="svg-wrap">
          <svg viewBox={`0 0 ${w} ${h}`}>
            {nd.series.map((s, idx) => {
              const base = acc.slice();
              const top = base.map((b, i) => Math.min(1, b + (s.values[i] || 0)));
              for (let i = 0; i < n; i++) acc[i] = top[i];
              const path =
                'M ' +
                top.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' L ') +
                ' L ' +
                base.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).reverse().join(' L ') +
                ' Z';
              return (
                <path
                  key={s.name}
                  d={path}
                  fill={t.nickColors[idx % t.nickColors.length]}
                  opacity={0.92}
                  stroke={t.paper}
                  strokeWidth={0.8}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={(e) => show(e, `称呼「${s.name}」在每周中的占比演变`)}
                  onMouseLeave={hide}
                />
              );
            })}
            {[0, 0.5, 1].map((v) => (
              <text key={v} x={padL - 6} y={toY(v) + 4} textAnchor="end" fontSize="10" fill={t.muted}>{Math.round(v * 100)}%</text>
            ))}
          </svg>
        </div>
      </div>
    );
  };

  const renderShift = () => {
    const items = report.shift;
    const w = 680;
    const rowH = 42;
    const padL = 115;
    const padR = 72;
    const padT = 12;
    const h = padT + items.length * rowH + 22;
    const floor = 0.05;
    const maxV = Math.max(...items.flatMap((i) => [i.rateBefore, i.rateAfter]), 1) * 4;
    const lMin = Math.log10(floor / 2);
    const lMax = Math.log10(maxV);
    const toX = (v: number) => padL + ((Math.log10(Math.max(v, floor)) - lMin) / (lMax - lMin)) * (w - padL - padR);
    return (
      <div className="svg-wrap">
        <svg viewBox={`0 0 ${w} ${h}`}>
          {[0.1, 1, 10, 100, 1000].filter((tk) => tk > floor / 2 && tk < maxV).map((tk) => (
            <g key={tk}>
              <line x1={toX(tk)} y1={padT} x2={toX(tk)} y2={h - 22} stroke={t.rule} />
              <text x={toX(tk)} y={h - 6} textAnchor="middle" fontSize="10" fill={t.muted}>{tk}</text>
            </g>
          ))}
          {items.map((it, idx) => {
            const y = padT + idx * rowH + rowH / 2;
            const rising = it.ratio >= 1;
            const col = rising ? t.accent : t.me;
            const x1 = toX(it.rateBefore);
            const x2 = toX(it.rateAfter);
            const fold = rising ? it.ratio : 1 / it.ratio;
            const badge = (rising ? '×' : '÷') + (fold >= 10 ? Math.round(fold) : fold.toFixed(1));
            const txt = `「${it.word}」\n之前：${fmtInt(it.before)} 次\n之后：${fmtInt(it.after)} 次`;
            return (
              <g key={it.word} style={{ cursor: 'pointer' }} onMouseEnter={(e) => show(e, txt)} onMouseLeave={hide}>
                <text x={padL - 12} y={y - 2} textAnchor="end" fontSize="13.5" fill={t.ink}>「{it.word}」</text>
                <text x={padL - 12} y={y + 13} textAnchor="end" fontSize="10.5" fill={t.muted}>{fmtInt(it.before)} → {fmtInt(it.after)} 次</text>
                <line x1={x1} y1={y} x2={x2} y2={y} stroke={col} strokeWidth={2.2} strokeLinecap="round" />
                <circle cx={x1} cy={y} r={5} fill={t.paper} stroke={t.ink} strokeWidth={1.4} />
                <circle cx={x2} cy={y} r={6.5} fill={col} />
                <text x={Math.max(x1, x2) + 12} y={y + 4} fontSize="12.5" fontWeight="700" fill={col}>{badge}</text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  };

  const renderCatch = () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 14 }}>
      {report.catchphrases.map((it) => {
        const w = 300;
        const h = 104;
        const padL = 22;
        const padB = 16;
        const padT = 8;
        const n = Math.max(it.dates.length, 1);
        const maxY = Math.max(...it.me, ...it.them, 1);
        const toX = (i: number) => padL + (n <= 1 ? 0 : (i / (n - 1)) * (w - padL - 8));
        const toY = (v: number) => padT + (1 - v / maxY) * (h - padT - padB);
        const w0 = it.origin === 'me' ? '我' : report.meta.them;
        const w1 = it.adopter === 'me' ? '我' : report.meta.them;
        return (
          <div key={it.word} style={{ border: `1px solid ${t.rule}`, borderRadius: 12, padding: '12px 14px', background: '#fff' }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 16.5, fontWeight: 600 }}>「{it.word}」</div>
            <div style={{ fontSize: 11.5, color: t.muted, marginBottom: 6 }}>{w0}先说，{w1}从 {it.adoptLabel} 起跟着说</div>
            <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
              <polyline points={it.me.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ')} fill="none" stroke={t.me} strokeWidth={2} />
              <polyline points={it.them.map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={2} />
            </svg>
          </div>
        );
      })}
    </div>
  );

  const renderLatency = () => {
    const L = report.latency;
    if (!L) return null;
    const w = 680;
    const h = 220;
    const padL = 42;
    const padR = 16;
    const padT = 12;
    const padB = 28;
    const toX = (sec: number) => padL + (Math.log10(Math.max(sec, 1)) / Math.log10(21600)) * (w - padL - padR);
    const toY = (pct: number) => padT + (1 - pct / 100) * (h - padT - padB);
    return (
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12, color: t.muted, marginBottom: 8 }}>
          <span>● <b style={{ color: t.me }}>我回{report.meta.them}</b>：中位 {fmtSec(L.meMedian)}，平均 {fmtSec(L.meMean)}</span>
          <span>● <b style={{ color: t.accent }}>{report.meta.them}回我</b>：中位 {fmtSec(L.themMedian)}，平均 {fmtSec(L.themMean)}</span>
        </div>
        <div className="svg-wrap">
          <svg viewBox={`0 0 ${w} ${h}`}>
            {[0, 50, 100].map((p) => (
              <g key={p}>
                <line x1={padL} y1={toY(p)} x2={w - padR} y2={toY(p)} stroke={t.rule} strokeDasharray={p === 50 ? '4 4' : undefined} />
                <text x={padL - 8} y={toY(p) + 4} textAnchor="end" fontSize="10" fill={t.muted}>{p}%</text>
              </g>
            ))}
            {([[5, '5秒'], [30, '30秒'], [300, '5分钟'], [1800, '30分钟'], [21600, '6小时']] as const).map(([sec, lbl]) => (
              <text key={sec} x={toX(sec)} y={h - 6} textAnchor="middle" fontSize="10" fill={t.muted}>{lbl}</text>
            ))}
            <polyline points={L.points.map((p) => `${toX(p.sec).toFixed(1)},${toY(p.me).toFixed(1)}`).join(' ')} fill="none" stroke={t.me} strokeWidth={2.6} />
            <polyline points={L.points.map((p) => `${toX(p.sec).toFixed(1)},${toY(p.them).toFixed(1)}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={2.6} />
            {L.points.map((p) => (
              <circle
                key={p.sec}
                cx={toX(p.sec)}
                cy={toY((p.me + p.them) / 2)}
                r={10}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => show(e, `${fmtSec(p.sec)}内回复比例：\n我：${p.me}%\n${report.meta.them}：${p.them}%`)}
                onMouseLeave={hide}
              />
            ))}
          </svg>
        </div>
      </div>
    );
  };

  const renderTug = () => (
    <div>
      <div className="tug-head">
        <div />
        <div style={{ textAlign: 'center', color: t.me }}>我更多 ←</div>
        <div style={{ textAlign: 'center', color: t.accent }}>→ {report.meta.them}更多</div>
      </div>
      {report.tug.map((r) => {
        const mx = Math.max(r.me, r.them, 1);
        return (
          <div
            key={r.key}
            className="tug-row"
            onMouseEnter={(e) => show(e, `${r.label}：我 ${fmtInt(r.me)} ${r.unit} vs ${report.meta.them} ${fmtInt(r.them)} ${r.unit}`)}
            onMouseLeave={hide}
          >
            <div style={{ fontSize: 13.5 }}>{r.label} <small style={{ color: t.muted, fontSize: 11 }}>({r.unit})</small></div>
            <div className="tug-side tug-l">
              <span className="tug-val" style={{ color: t.me }}>{fmtInt(r.me)}</span>
              <div className="tug-bar" style={{ background: t.me, width: `${Math.max(4, (r.me / mx) * 76).toFixed(1)}%` }} />
            </div>
            <div className="tug-side tug-r">
              <div className="tug-bar" style={{ background: t.accent, width: `${Math.max(4, (r.them / mx) * 76).toFixed(1)}%` }} />
              <span className="tug-val" style={{ color: t.accent }}>{fmtInt(r.them)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );

  const chartRenderers: Record<string, () => React.ReactNode> = {
    calendar: renderCalendar,
    clock: renderClock,
    calls: renderCalls,
    goodnight: renderGoodnight,
    nicknames: renderNicknames,
    shift: renderShift,
    catch: renderCatch,
    latency: renderLatency,
    tug: renderTug,
  };

  const sheetVars = {
    '--accent': t.accent,
    '--accent-mid': t.accentMid,
    '--accent-light': t.accentLight,
    '--accent-pale': t.accentPale,
    '--me': t.me,
    '--me-pale': t.mePale,
    '--highlight': t.highlight,
    '--ink': t.ink,
    '--muted': t.muted,
    '--rule': t.rule,
    '--paper': t.paper,
    '--blank': t.blank,
  } as React.CSSProperties;

  return (
    <article className="paper-sheet" style={sheetVars}>
      <div className="r-dates">{report.header.dates}</div>
      <h1 className="r-title">{report.header.title}</h1>
      <div className="r-kpis">
        {report.header.numbers.map((item, i) => (
          <div key={i} className="r-kpi">
            <div className="r-kpi-num">{item.num}</div>
            <div className="r-kpi-lbl">{item.label}</div>
          </div>
        ))}
      </div>

      {/* 双人聊天人格签 */}
      <div className="persona-strip">
        <div className="persona-row">
          <span className="persona-who" style={{ color: t.me }}>我的人格签</span>
          <div className="persona-tags">
            {report.personas.me.map((tag) => (
              <span key={tag} className="persona-tag me">{tag}</span>
            ))}
          </div>
        </div>
        <div className="persona-row">
          <span className="persona-who" style={{ color: t.accent }}>{report.meta.them}的人格签</span>
          <div className="persona-tags">
            {report.personas.them.map((tag) => (
              <span key={tag} className="persona-tag them">{tag}</span>
            ))}
          </div>
        </div>
      </div>

      {report.hooks.length > 0 && (
        <div>
          <div className="r-hooks-title">先看 {report.hooks.length} 个反差</div>
          <ul className="r-hooks">
            {report.hooks.map((hk, i) => (
              <li key={i}>
                <span className="idx">{i + 1}</span>
                <span>{hk}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.sectionOrder.map((key, idx) => {
        const sec = report.sections[key];
        return (
          <section key={key} className="r-sec">
            <div className="r-kicker">
              <span className="r-num">{String(idx + 1).padStart(2, '0')}</span>
              <span>· {sec.kicker}</span>
            </div>
            <h2 className="r-head">{sec.headline}</h2>
            {chartRenderers[key]?.()}
            {sec.note && <p className="r-note">{sec.note}</p>}
          </section>
        );
      })}

      <footer className="r-footer">
        <span>{report.meta.footer}</span>
        <span>悬停图表可看精确明细</span>
      </footer>

      {tip && (
        <div className="tooltip-float" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </div>
      )}
    </article>
  );
};
