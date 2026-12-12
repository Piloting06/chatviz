/**
 * ChatViz 纯浏览器本地分析与叙事引擎（TypeScript 完整实现，零网络请求）。
 * 统计口径与 Python 核心引擎完全对齐：
 *  - 一天从早上 6 点算起（凌晨 2 点算前一天夜里），日历按自然日
 *  - 晚安：20:00 后首次说「晚安」，之后又聊 >= 30 分钟且 >= 10 条算「说完没去睡」
 *  - 回复等待：仅统计 6 小时内且未跨越 1:00–7:00 睡眠时段的回复
 *  - 脱敏分享模式：除常见通用词外自动打码（■），且日期默认只写到月
 */

import type { ChatMessage, ParsedChat, Sender } from './parser';
import { defaultThemeForRelation, THEMES, type ThemeKey, type ThemePalette } from './themes';

export interface RelationProfile {
  key: '情侣' | '朋友' | '家人' | '同事' | '自定义';
  them: string;
  event: string | null;
  romance: boolean;
  terms: string[];
}

export const RELATIONS: Record<'情侣' | '朋友' | '家人' | '同事', RelationProfile> = {
  情侣: {
    key: '情侣',
    them: '你',
    event: '在一起',
    romance: true,
    terms: [
      '宝宝', '宝贝', '老婆', '老公', '亲爱的', '傻瓜', '笨蛋', '猪猪', '小狗', '小猫',
      '小宝', '大宝', '崽崽', '狗子', '小笨蛋', '大笨蛋', '小可爱', '小心肝', '小祖宗',
      '哥哥', '姐姐', '妹妹', '弟弟', '宝贝儿', '小土豆',
    ],
  },
  朋友: {
    key: '朋友',
    them: '你',
    event: '认识',
    romance: false,
    terms: ['兄弟', '姐妹', '老铁', '哥们', '死党', '大佬', '宝子', '集美', '老哥', '老姐'],
  },
  家人: {
    key: '家人',
    them: '家人',
    event: null,
    romance: false,
    terms: ['老妈', '老爸', '妈妈', '爸爸', '奶奶', '爷爷', '儿子', '闺女', '丫头', '臭小子'],
  },
  同事: {
    key: '同事',
    them: '同事',
    event: null,
    romance: false,
    terms: ['老师', '老板', '领导', '大佬', '大神', '老哥', '老姐', '搭档'],
  },
};

const RELATION_ALIASES: Record<'情侣' | '朋友' | '家人' | '同事', string[]> = {
  情侣: ['恋人', '爱人', '对象', '男朋友', '女朋友', '男友', '女友', '夫妻', '老公', '老婆', '情侣'],
  朋友: ['朋友', '好友', '闺蜜', '兄弟', '哥们', '同学', '室友', '搭子', '死党', '网友', '友情'],
  家人: ['家人', '家庭', '亲人', '亲情', '父母', '爸妈', '子女', '长辈', '亲戚'],
  同事: ['同事', '工作', '领导', '客户', '老师', '师生', '上司', '同行', '搭档'],
};

const FAMILY_WORDS = new Set(['妈妈', '爸爸', '老爸', '老妈', '母亲', '父亲', '爷爷', '奶奶', '外公', '外婆', '儿子', '女儿', '闺女']);

export function resolveRelation(raw?: string | null): RelationProfile {
  const key = (raw || '').trim();
  if (!key) return RELATIONS['情侣'];
  if (key in RELATIONS) return RELATIONS[key as keyof typeof RELATIONS];
  for (const [k, aliases] of Object.entries(RELATION_ALIASES) as Array<[keyof typeof RELATIONS, string[]]>) {
    if (aliases.includes(key)) return RELATIONS[k];
  }
  if (FAMILY_WORDS.has(key)) return { ...RELATIONS['家人'], them: key };
  return { key: '自定义', them: key, event: null, romance: false, terms: [] };
}

export const GENERIC_WORDS = new Set<string>([
  '我爱你', '爱你', '喜欢你', '好想你', '晚安', '早安', '抱抱', '亲亲', '哈哈哈', '哈哈', '嘿嘿', '呜呜呜',
  '宝宝', '宝贝', '亲爱的', '老公', '老婆', '笨蛋', '傻瓜', '哥哥', '姐姐', '妹妹', '弟弟',
  '兄弟', '姐妹', '老铁', '哥们', '死党', '大佬', '妈妈', '爸爸', '老妈', '老爸', '奶奶', '爷爷',
  '老师', '老板', '领导', '嗯呢',
]);

export interface StoryConfig {
  relation: string;
  theme: ThemeKey | '';
  them: string;
  title: string;
  together: string; // YYYY-MM-DD
  eventLabel: string;
  nicknames: string[];
  catchphrases: string[];
  shiftWords: string[];
  mask: string[];
  customHooks: string[];
  customEvents: Array<{ date: string; label: string }>;
  cta: string;
  hideCta: boolean;
  shareMode: boolean;
  hideDates: boolean;
  annual2026: boolean;
}

export interface DayCell {
  dateKey: string; // YYYY-MM-DD
  year: number;
  month: number;
  day: number;
  weekday: number; // 0=Mon..6=Sun
  weekIdx: number;
  count: number;
  label: string;
  isMonthStart: boolean;
  monthTag: string;
  isMark: boolean;
  note: string;
}

export interface GoodnightRow {
  dateKey: string;
  label: string;
  startHour: number; // 20..30
  endHour: number;
  extraMin: number;
  who: Sender;
  lingered: boolean;
  longest: boolean;
}

export interface TugRow {
  key: string;
  label: string;
  unit: string;
  me: number;
  them: number;
}

export interface ShiftItem {
  word: string;
  before: number;
  after: number;
  rateBefore: number;
  rateAfter: number;
  ratio: number;
}

export interface CatchItem {
  word: string;
  origin: Sender;
  adopter: Sender;
  lagDays: number;
  adoptLabel: string;
  dates: string[];
  me: number[];
  them: number[];
}

export interface ReportSection {
  key: string;
  kicker: string;
  headline: string;
  note: string;
  slug: string;
}

export interface PersonaProfile {
  me: string[];
  them: string[];
}

export interface ReportModel {
  meta: {
    relation: RelationProfile['key'];
    them: string;
    me: string;
    event: string;
    themeKey: ThemeKey;
    palette: ThemePalette;
    shareMode: boolean;
    hideDates: boolean;
    cta: string;
    footer: string;
    generatedDate: string;
  };
  header: {
    dates: string;
    title: string;
    numbers: Array<{ num: string; label: string }>;
  };
  personas: PersonaProfile;
  hooks: string[];
  sections: Record<string, ReportSection>;
  sectionOrder: string[];
  momentsOrder: string[];
  calendar: {
    days: DayCell[];
    weeks: number;
    weekly: Array<{ label: string; count: number }>;
    busiest: { label: string; count: number };
    quietest: { label: string; count: number };
  };
  clock: {
    grid: number[][]; // 7 x 24
    total: number;
    peakHour: number;
    topHours: number[];
    top3Share: number;
    afterHoursShare: number;
    offHoursShare: number;
  };
  calls: {
    total: number;
    hours: number;
    longestMin: number;
    weekly: Array<{ label: string; hours: number; highlight: string }>;
  };
  goodnight: {
    nights: number;
    again: number;
    rows: GoodnightRow[];
  };
  nicknames: {
    weeks: string[];
    series: Array<{ name: string; values: number[] }>;
    topTerm: string;
    topCount: number;
  } | null;
  shift: ShiftItem[];
  catchphrases: CatchItem[];
  latency: {
    points: Array<{ sec: number; me: number; them: number }>;
    meMedian: number;
    themMedian: number;
    meMean: number;
    themMean: number;
    meP90: number;
    themP90: number;
  } | null;
  tug: TugRow[];
}

// ---------------------------------------------------------------
// 日期与格式化工具
// ---------------------------------------------------------------

const CN_DIGITS = '零一二三四五六七八九';

export function cnNumber(n: number): string {
  const v = Math.max(0, Math.floor(n));
  if (v < 10) return CN_DIGITS[v];
  if (v < 100) {
    const tens = Math.floor(v / 10);
    const rest = v % 10;
    return (tens === 1 ? '' : CN_DIGITS[tens]) + '十' + (rest ? CN_DIGITS[rest] : '');
  }
  const unit = v < 1000 ? 100 : 1000;
  const name = v < 1000 ? '百' : '千';
  const head = Math.floor(v / unit);
  const rest = v % unit;
  const prefix = CN_DIGITS[head] + name;
  if (rest === 0) return prefix;
  return prefix + (rest < 10 ? '零' + CN_DIGITS[rest] : cnNumber(rest));
}

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function fmtSec(sec: number): string {
  if (sec < 1) return '不到 1 秒';
  if (sec < 60) return `${Math.round(sec)} 秒`;
  if (sec < 3600) return `${Math.round(sec / 60)} 分钟`;
  return `${(sec / 3600).toFixed(1)} 小时`;
}

export function hourWord(h: number): string {
  const hr = ((Math.round(h) % 24) + 24) % 24;
  if (hr === 0) return '半夜 0 点';
  if (hr < 6) return `凌晨 ${hr} 点`;
  if (hr < 9) return `早上 ${hr} 点`;
  if (hr === 12) return '中午 12 点';
  if (hr < 12) return `上午 ${hr} 点`;
  if (hr < 18) return `下午 ${hr - 12} 点`;
  return `晚上 ${hr - 12} 点`;
}

function toLocalParts(tsSec: number) {
  const d = new Date(tsSec * 1000);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const h = d.getHours();
  const min = d.getMinutes();
  const wd = (d.getDay() + 6) % 7; // 0=Mon..6=Sun
  const dateKey = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  // 对话日从早上 6 点开始
  const shifted = new Date((tsSec - 6 * 3600) * 1000);
  const chatDayKey = `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}-${String(shifted.getDate()).padStart(2, '0')}`;
  return { y, m, day, h, min, wd, dateKey, chatDayKey };
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayLabelFromKey(key: string, hideDates: boolean): string {
  const [, m, d] = key.split('-').map(Number);
  return hideDates ? `${m} 月` : `${m}.${d}`;
}

function stampLabelFromKey(key: string, hideDates: boolean): string {
  const [y, m, d] = key.split('-').map(Number);
  return hideDates ? `${y} 年 ${m} 月` : `${y}.${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')}`;
}

export function makeRedactor(words: readonly string[]): ((text: string) => string) | null {
  const uniq = Array.from(new Set(words.map((w) => w.trim()).filter(Boolean))).sort((a, b) => b.length - a.length);
  if (!uniq.length) return null;
  const escaped = uniq.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(escaped.join('|'), 'g');
  return (text: string) => text.replace(re, (m) => '■'.repeat(m.length));
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

// ---------------------------------------------------------------
// 主分析函数
// ---------------------------------------------------------------

export function buildReport(chat: ParsedChat, config: StoryConfig): ReportModel {
  if (!chat.messages.length) throw new Error('聊天记录里没有可分析的消息');
  const rel = resolveRelation(config.relation);
  const themeKey: ThemeKey = config.theme && THEMES[config.theme] ? config.theme : defaultThemeForRelation(rel.key);
  const palette = THEMES[themeKey];
  const them = config.them.trim() || rel.them;
  const me = chat.me || '我';
  const eventWord = config.eventLabel.trim() || rel.event || '纪念日';
  const hideDates = config.shareMode ? config.hideDates : config.hideDates;

  // 若启用 2026 年度模式且数据中有 2026 年消息，则过滤到 2026 年
  let msgs = chat.messages;
  if (config.annual2026) {
    const in2026 = msgs.filter((m) => new Date(m.ts * 1000).getFullYear() === 2026);
    if (in2026.length >= 20) msgs = in2026;
  }

  const enriched = msgs.map((m) => ({ ...m, ...toLocalParts(m.ts) }));
  const startKey = enriched[0].dateKey;
  const endKey = enriched[enriched.length - 1].dateKey;
  const startDate = parseDateKey(startKey);
  const endDate = parseDateKey(endKey);
  const totalDays = Math.max(1, Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1);

  const togetherKey = /^\d{4}-\d{2}-\d{2}$/.test(config.together.trim()) ? config.together.trim() : '';
  const hasTogether = Boolean(togetherKey && togetherKey >= startKey && togetherKey <= endKey);
  const togetherDays = hasTogether
    ? Math.max(1, Math.round((endDate.getTime() - parseDateKey(togetherKey).getTime()) / 86400000) + 1)
    : 0;

  // 1. 每日计数 + 日历
  const dailyMap = new Map<string, number>();
  for (const m of enriched) {
    dailyMap.set(m.dateKey, (dailyMap.get(m.dateKey) ?? 0) + 1);
  }

  const week0 = new Date(startDate);
  const startWd = (startDate.getDay() + 6) % 7;
  week0.setDate(week0.getDate() - startWd);

  const customEventMap = new Map<string, string>();
  for (const ev of config.customEvents) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(ev.date) && ev.label.trim()) {
      customEventMap.set(ev.date, ev.label.trim());
    }
  }

  const calDays: DayCell[] = [];
  const weeklyCounts: number[] = [];
  const weeklyLabels: string[] = [];
  let activeDays = 0;
  let busiest = { label: dayLabelFromKey(startKey, hideDates), count: 0 };
  let quietest = { label: dayLabelFromKey(startKey, hideDates), count: Number.MAX_SAFE_INTEGER };

  for (let i = 0; i < totalDays; i++) {
    const cur = new Date(startDate);
    cur.setDate(startDate.getDate() + i);
    const dk = formatDateKey(cur);
    const cnt = dailyMap.get(dk) ?? 0;
    if (cnt > 0) activeDays++;
    const wd = (cur.getDay() + 6) % 7;
    const wIdx = Math.floor((cur.getTime() - week0.getTime()) / (7 * 86400000));
    while (weeklyCounts.length <= wIdx) {
      const ws = new Date(week0);
      ws.setDate(week0.getDate() + weeklyCounts.length * 7);
      weeklyCounts.push(0);
      weeklyLabels.push(dayLabelFromKey(formatDateKey(ws), hideDates));
    }
    weeklyCounts[wIdx] += cnt;

    const label = dayLabelFromKey(dk, hideDates);
    if (cnt > busiest.count) busiest = { label, count: cnt };
    if (cnt > 0 && cnt < quietest.count) quietest = { label, count: cnt };

    let note = '';
    if (i === 0) note = `${label} 第一句话`;
    else if (hasTogether && dk === togetherKey) note = `${label} ${eventWord}`;
    else if (customEventMap.has(dk)) note = `${label} ${customEventMap.get(dk)}`;

    calDays.push({
      dateKey: dk,
      year: cur.getFullYear(),
      month: cur.getMonth() + 1,
      day: cur.getDate(),
      weekday: wd,
      weekIdx: wIdx,
      count: cnt,
      label,
      isMonthStart: i === 0 || cur.getDate() === 1,
      monthTag: i === 0 ? `${cur.getFullYear() % 100}.${cur.getMonth() + 1}` : `${cur.getMonth() + 1}月`,
      isMark: i === 0 || (hasTogether && dk === togetherKey) || customEventMap.has(dk),
      note,
    });
  }
  if (quietest.count === Number.MAX_SAFE_INTEGER) quietest = { label: busiest.label, count: 0 };
  const blankDays = totalDays - activeDays;

  // 2. 7×24 时段热力图
  const clockGrid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const hourTotals = new Array<number>(24).fill(0);
  let afterHours = 0;
  let offHours = 0;
  for (const m of enriched) {
    clockGrid[m.wd][m.h] += 1;
    hourTotals[m.h] += 1;
    const isWorkHour = m.wd < 5 && m.h >= 9 && m.h < 18;
    if (!isWorkHour) offHours++;
    if (m.wd < 5 && (m.h >= 18 || m.h < 9)) afterHours++;
  }
  const clockTotal = Math.max(enriched.length, 1);
  const hourOrder = Array.from({ length: 24 }, (_, h) => h).sort((a, b) => hourTotals[b] - hourTotals[a]);
  const peakHour = hourOrder[0];
  const topHours = hourOrder.slice(0, 3);
  const top3Share = topHours.reduce((s, h) => s + hourTotals[h], 0) / clockTotal;
  const afterHoursShare = afterHours / clockTotal;
  const offHoursShare = offHours / clockTotal;

  // 3. 通话统计
  const callWeeklyMin = new Array<number>(weeklyCounts.length).fill(0);
  let callTotal = 0;
  let callSecTotal = 0;
  let longestCallMin = 0;
  for (const m of enriched) {
    if (m.kind !== 'call') continue;
    callTotal++;
    callSecTotal += m.duration;
    const mins = m.duration / 60;
    if (mins > longestCallMin) longestCallMin = mins;
    const cur = parseDateKey(m.dateKey);
    const wIdx = Math.min(callWeeklyMin.length - 1, Math.max(0, Math.floor((cur.getTime() - week0.getTime()) / (7 * 86400000))));
    callWeeklyMin[wIdx] += mins;
  }
  const maxCallWeekIdx = callWeeklyMin.reduce((best, val, idx) => (val > callWeeklyMin[best] ? idx : best), 0);
  const callsWeekly = callWeeklyMin.map((mins, idx) => ({
    label: weeklyLabels[idx] || '',
    hours: Number((mins / 60).toFixed(2)),
    highlight: idx === maxCallWeekIdx && mins >= 30 ? '打得最久的一周' : '',
  }));

  // 4. 晚安之后
  const byChatDay = new Map<string, typeof enriched>();
  for (const m of enriched) {
    const arr = byChatDay.get(m.chatDayKey);
    if (arr) arr.push(m);
    else byChatDay.set(m.chatDayKey, [m]);
  }
  const gnRowsRaw: GoodnightRow[] = [];
  for (const [dayKey, dayMsgs] of byChatDay.entries()) {
    const gnIdx = dayMsgs.findIndex((m) => m.kind === 'text' && m.text.includes('晚安') && (m.h >= 20 || m.h < 6));
    if (gnIdx < 0) continue;
    const gn = dayMsgs[gnIdx];
    const last = dayMsgs[dayMsgs.length - 1];
    const extraMin = Math.max(0, Math.round((last.ts - gn.ts) / 60));
    const afterCount = dayMsgs.length - 1 - gnIdx;
    const startHour = 20 + ((gn.h - 20 + 24) % 24) + gn.min / 60;
    gnRowsRaw.push({
      dateKey: dayKey,
      label: dayLabelFromKey(dayKey, hideDates),
      startHour: Number(startHour.toFixed(2)),
      endHour: Number((startHour + extraMin / 60).toFixed(2)),
      extraMin,
      who: gn.sender,
      lingered: extraMin >= 30 && afterCount >= 10,
      longest: false,
    });
  }
  const gnTail = gnRowsRaw.slice(-100);
  let longestGnIdx = -1;
  let longestGnMin = 29;
  gnTail.forEach((r, i) => {
    if (r.extraMin > longestGnMin) {
      longestGnMin = r.extraMin;
      longestGnIdx = i;
    }
  });
  if (longestGnIdx >= 0) gnTail[longestGnIdx].longest = true;
  const gnAgain = gnRowsRaw.filter((r) => r.lingered).length;

  // 5. 先开口 / 最后一句 + 谁更多分类
  const firstCounts = { me: 0, them: 0 };
  const lastCounts = { me: 0, them: 0 };
  for (const dayMsgs of byChatDay.values()) {
    if (!dayMsgs.length) continue;
    firstCounts[dayMsgs[0].sender]++;
    lastCounts[dayMsgs[dayMsgs.length - 1].sender]++;
  }
  const kinds: Record<string, { me: number; them: number }> = {
    text: { me: 0, them: 0 },
    sticker: { me: 0, them: 0 },
    voice: { me: 0, them: 0 },
    image: { me: 0, them: 0 },
    call: { me: 0, them: 0 },
  };
  const sorry = { me: 0, them: 0 };
  const recalls = { me: 0, them: 0 };
  const patTotals = { me: 0, them: 0 };
  const patSuffixes: string[] = [];

  for (const m of enriched) {
    if (m.kind in kinds) kinds[m.kind][m.sender]++;
    if (m.kind === 'recall') recalls[m.sender]++;
    if (m.kind === 'text' && /对不起|抱歉/.test(m.text)) sorry[m.sender]++;
    if (m.kind === 'system' && m.text.includes('拍了拍')) {
      patTotals[m.sender]++;
      const pm = m.text.match(/拍了拍\s*(?:"[^"]*"|我)\s*(.+)$/);
      if (pm && pm[1].trim()) patSuffixes.push(pm[1].trim());
    }
  }

  // 6. 回复速度（6 小时内且不跨 1:00–7:00）
  const latMe: number[] = [];
  const latThem: number[] = [];
  for (let i = 1; i < enriched.length; i++) {
    const prev = enriched[i - 1];
    const cur = enriched[i];
    if (prev.sender === cur.sender) continue;
    const diff = cur.ts - prev.ts;
    if (diff <= 0 || diff > 6 * 3600) continue;
    if (prev.h >= 1 && prev.h < 7 && diff > 1800) continue;
    if (cur.sender === 'me') latMe.push(diff);
    else latThem.push(diff);
  }
  latMe.sort((a, b) => a - b);
  latThem.sort((a, b) => a - b);
  const latency =
    latMe.length >= 10 && latThem.length >= 10
      ? {
          points: [1, 2, 3, 5, 8, 12, 20, 30, 60, 120, 300, 600, 1800, 3600, 7200, 21600].map((sec) => {
            const mp = (latMe.filter((x) => x <= sec).length / latMe.length) * 100;
            const tp = (latThem.filter((x) => x <= sec).length / latThem.length) * 100;
            return { sec, me: Number(mp.toFixed(1)), them: Number(tp.toFixed(1)) };
          }),
          meMedian: percentile(latMe, 0.5),
          themMedian: percentile(latThem, 0.5),
          meMean: latMe.reduce((a, b) => a + b, 0) / latMe.length,
          themMean: latThem.reduce((a, b) => a + b, 0) / latThem.length,
          meP90: percentile(latMe, 0.9),
          themP90: percentile(latThem, 0.9),
        }
      : null;

  // 7. 称呼演变与纪念日前后换代
  const nickPool = Array.from(new Set([...config.nicknames, ...rel.terms])).filter(Boolean);
  const nickTotals = new Map<string, { me: number; them: number; before: number; after: number }>();
  const nickByWeek = new Map<string, number[]>();
  for (const term of nickPool) {
    nickTotals.set(term, { me: 0, them: 0, before: 0, after: 0 });
    nickByWeek.set(term, new Array<number>(weeklyCounts.length).fill(0));
  }
  for (const m of enriched) {
    if (m.kind !== 'text' || !m.text) continue;
    const cur = parseDateKey(m.dateKey);
    const wIdx = Math.min(weeklyCounts.length - 1, Math.max(0, Math.floor((cur.getTime() - week0.getTime()) / (7 * 86400000))));
    const isAfter = hasTogether && m.dateKey >= togetherKey;
    for (const term of nickPool) {
      if (m.text.includes(term)) {
        const rec = nickTotals.get(term)!;
        rec[m.sender]++;
        if (hasTogether) {
          if (isAfter) rec.after++;
          else rec.before++;
        }
        nickByWeek.get(term)![wIdx]++;
      }
    }
  }
  const activeNicks = Array.from(nickTotals.entries())
    .map(([term, v]) => ({ term, total: v.me + v.them, ...v }))
    .filter((x) => x.total >= 5)
    .sort((a, b) => b.total - a.total);

  let nickSwitch: { before: string; after: string; afterCount: number; beforeAfterCount: number } | null = null;
  if (hasTogether && activeNicks.length >= 2) {
    const topBefore = [...activeNicks].sort((a, b) => b.before - a.before)[0];
    const topAfter = [...activeNicks].sort((a, b) => b.after - a.after)[0];
    if (topBefore && topAfter && topBefore.term !== topAfter.term && topBefore.before >= 10 && topAfter.after >= 20) {
      nickSwitch = {
        before: topBefore.term,
        after: topAfter.term,
        afterCount: topAfter.after,
        beforeAfterCount: topBefore.after,
      };
    }
  }

  let nickSectionData: ReportModel['nicknames'] = null;
  if (activeNicks.length >= 2) {
    const top5 = activeNicks.slice(0, 5);
    const series = top5.map((n) => ({ name: n.term, raw: nickByWeek.get(n.term)! }));
    const weekTotals = weeklyCounts.map((_, wi) => series.reduce((s, item) => s + item.raw[wi], 0));
    nickSectionData = {
      weeks: weeklyLabels,
      series: series.map((item) => ({
        name: item.name,
        values: item.raw.map((v, wi) => (weekTotals[wi] > 0 ? Number((v / weekTotals[wi]).toFixed(4)) : 0)),
      })),
      topTerm: activeNicks[0].term,
      topCount: activeNicks[0].total,
    };
  }

  // 8. 说法变化（纪念日前后词频对比）
  const shiftItems: ShiftItem[] = [];
  if (hasTogether) {
    const beforeMsgs = enriched.filter((m) => m.kind === 'text' && m.dateKey < togetherKey);
    const afterMsgs = enriched.filter((m) => m.kind === 'text' && m.dateKey >= togetherKey);
    if (beforeMsgs.length >= 50 && afterMsgs.length >= 50) {
      const candidates = Array.from(
        new Set([...config.shiftWords, ...activeNicks.slice(0, 6).map((x) => x.term), '爱你', '哼哼', '哈哈哈', '笨蛋']),
      ).filter(Boolean);
      for (const w of candidates) {
        const b = beforeMsgs.filter((m) => m.text.includes(w)).length;
        const a = afterMsgs.filter((m) => m.text.includes(w)).length;
        if (b + a < 12) continue;
        const rb = (b / beforeMsgs.length) * 1000;
        const ra = (a / afterMsgs.length) * 1000;
        const ratio = (ra + 0.05) / (rb + 0.05);
        if (ratio >= 1.5 || ratio <= 0.65 || config.shiftWords.includes(w)) {
          shiftItems.push({
            word: w,
            before: b,
            after: a,
            rateBefore: Number(rb.toFixed(2)),
            rateAfter: Number(ra.toFixed(2)),
            ratio: Number(ratio.toFixed(2)),
          });
        }
      }
      shiftItems.sort((x, y) => Math.abs(Math.log(y.ratio)) - Math.abs(Math.log(x.ratio)));
      shiftItems.splice(6);
    }
  }

  // 9. 口头禅传染
  const catchCandidates = Array.from(new Set([...config.catchphrases, '嘿嘿', '离谱', '嗯呢', '笑死', '绝绝子', '呜呜呜']));
  const catchItems: CatchItem[] = [];
  for (const w of catchCandidates) {
    let firstMe = -1;
    let firstThem = -1;
    let cntMe = 0;
    let cntThem = 0;
    for (const m of enriched) {
      if (m.kind !== 'text' || !m.text.includes(w)) continue;
      if (m.sender === 'me') {
        cntMe++;
        if (firstMe < 0) firstMe = m.ts;
      } else {
        cntThem++;
        if (firstThem < 0) firstThem = m.ts;
      }
    }
    if (cntMe < 5 || cntThem < 5 || firstMe < 0 || firstThem < 0) continue;
    const lagDays = Math.round(Math.abs(firstMe - firstThem) / 86400);
    if (lagDays < 3) continue;
    const origin: Sender = firstMe < firstThem ? 'me' : 'them';
    const adopter: Sender = origin === 'me' ? 'them' : 'me';
    const adoptTs = Math.max(firstMe, firstThem);
    const adoptKey = toLocalParts(adoptTs).dateKey;

    // 按周聚合趋势
    const wMe = new Array<number>(weeklyCounts.length).fill(0);
    const wThem = new Array<number>(weeklyCounts.length).fill(0);
    for (const m of enriched) {
      if (m.kind !== 'text' || !m.text.includes(w)) continue;
      const cur = parseDateKey(m.dateKey);
      const wi = Math.min(weeklyCounts.length - 1, Math.max(0, Math.floor((cur.getTime() - week0.getTime()) / (7 * 86400000))));
      if (m.sender === 'me') wMe[wi]++;
      else wThem[wi]++;
    }
    catchItems.push({
      word: w,
      origin,
      adopter,
      lagDays,
      adoptLabel: dayLabelFromKey(adoptKey, hideDates),
      dates: weeklyLabels,
      me: wMe.map((v) => Number((v / 7).toFixed(2))),
      them: wThem.map((v) => Number((v / 7).toFixed(2))),
    });
  }
  catchItems.sort((a, b) => b.lagDays - a.lagDays);
  catchItems.splice(4);

  // 10. 「我爱你」首次（仅情侣）
  let loveFirst: { who: Sender; dayNum: number; hourTxt: string } | null = null;
  if (rel.romance) {
    const firstLove = enriched.find((m) => m.kind === 'text' && m.text.includes('我爱你'));
    if (firstLove) {
      const refStart = hasTogether ? parseDateKey(togetherKey) : startDate;
      const diffDay = Math.max(1, Math.round((parseDateKey(firstLove.dateKey).getTime() - refStart.getTime()) / 86400000) + 1);
      loveFirst = { who: firstLove.sender, dayNum: diffDay, hourTxt: hourWord(firstLove.h) };
    }
  }

  // 11. 谁更多拔河
  const tugRaw: TugRow[] = [];
  const kindDefs: Array<[string, string, string]> = [
    ['text', '打字', '条'],
    ['sticker', '表情包', '个'],
    ['voice', '语音', '条'],
    ['image', '图片', '张'],
    ['call', '打电话', '通'],
  ];
  for (const [k, label, unit] of kindDefs) {
    const c = kinds[k];
    if (c.me + c.them >= 15) tugRaw.push({ key: k, label, unit, me: c.me, them: c.them });
  }
  if (firstCounts.me + firstCounts.them > 0) tugRaw.push({ key: 'first', label: '先开口', unit: '天', ...firstCounts });
  if (lastCounts.me + lastCounts.them > 0) tugRaw.push({ key: 'last', label: '最后一句', unit: '天', ...lastCounts });
  if (activeNicks.length) {
    const top = activeNicks[0];
    tugRaw.push({ key: 'nick', label: `「${top.term}」`, unit: '次', me: top.me, them: top.them });
  }
  if (patTotals.me + patTotals.them >= 6) tugRaw.push({ key: 'pat', label: '拍一拍', unit: '次', ...patTotals });
  if (sorry.me + sorry.them >= 8) tugRaw.push({ key: 'sorry', label: '说对不起', unit: '次', ...sorry });
  if (recalls.me + recalls.them >= 6) tugRaw.push({ key: 'recall', label: '撤回', unit: '条', ...recalls });
  tugRaw.sort((a, b) => Math.abs(Math.log((b.me + 1) / (b.them + 1))) - Math.abs(Math.log((a.me + 1) / (a.them + 1))));

  // 12. 最长连聊（间隔 <= 5 分钟）
  let longestRunMin = 0;
  let longestRunMsgs = 0;
  let runStart = enriched[0].ts;
  let runCount = 1;
  for (let i = 1; i < enriched.length; i++) {
    if (enriched[i].ts - enriched[i - 1].ts <= 300) {
      runCount++;
      const durMin = Math.round((enriched[i].ts - runStart) / 60);
      if (durMin > longestRunMin) {
        longestRunMin = durMin;
        longestRunMsgs = runCount;
      }
    } else {
      runStart = enriched[i].ts;
      runCount = 1;
    }
  }

  // 13. 构造脱敏器（shareMode 时对非通用专属词自动打码）
  const hiddenWords: string[] = [...config.mask];
  if (config.shareMode) {
    const autoWords = [
      ...config.nicknames,
      ...config.shiftWords,
      ...config.catchphrases,
      ...activeNicks.map((n) => n.term),
      ...catchItems.map((c) => c.word),
      ...patSuffixes,
    ];
    for (const w of autoWords) {
      if (w && !GENERIC_WORDS.has(w.trim())) hiddenWords.push(w);
    }
  }
  const redact = makeRedactor(hiddenWords);
  const clean = (s: string) => (redact ? redact(s) : s);

  // 14. 自动生成最多 8 条「反差」
  const autoHooks: string[] = [];
  if (nickSwitch) {
    autoHooks.push(`${eventWord}之前叫「${nickSwitch.before}」，之后改叫「${nickSwitch.after}」。`);
  }
  if (gnRowsRaw.length >= 6 && gnAgain >= 3) {
    autoHooks.push(`道了 ${gnRowsRaw.length} 次晚安，${gnAgain} 次说完又接着聊。`);
  }
  if (loveFirst) {
    const whoTxt = loveFirst.who === 'me' ? '我' : them;
    autoHooks.push(`「我爱你」是${whoTxt}先说的，在${hasTogether ? eventWord : '认识'}第 ${loveFirst.dayNum} 天${loveFirst.hourTxt}。`);
  }
  const totalLast = lastCounts.me + lastCounts.them;
  if (totalLast >= 10) {
    const meLastPct = Math.round((lastCounts.me / totalLast) * 100);
    if (meLastPct >= 62) autoHooks.push(`先开口差不多，${meLastPct}% 的夜里最后一句是我说的。`);
    else if (meLastPct <= 38) autoHooks.push(`先开口差不多，${100 - meLastPct}% 的夜里最后一句是${them}说的。`);
  }
  if (kinds.text.me > kinds.text.them * 1.12 && kinds.sticker.them > kinds.sticker.me * 1.12) {
    autoHooks.push(`打字的是我，发表情包的是${them}。`);
  } else if (kinds.text.them > kinds.text.me * 1.12 && kinds.sticker.me > kinds.sticker.them * 1.12) {
    autoHooks.push(`打字的是${them}，发表情包的是我。`);
  }
  if (latency && latency.meMean > latency.meMedian * 2.5 && latency.meMedian <= 120) {
    autoHooks.push(`我一半回复在 ${fmtSec(latency.meMedian)}内，平均却要${them}等 ${fmtSec(latency.meMean)}。`);
  }
  if (longestRunMin >= 60) {
    autoHooks.push(`最长的一次连着聊了 ${(longestRunMin / 60).toFixed(1)} 小时，一共 ${fmtInt(longestRunMsgs)} 条。`);
  }
  if (sorry.me + sorry.them >= 10) {
    autoHooks.push(`「对不起」我说了 ${fmtInt(sorry.me)} 次，${them}说了 ${fmtInt(sorry.them)} 次。`);
  }
  if (rel.key === '同事') {
    const wdAvg = enriched.filter((m) => m.wd < 5).length / Math.max(1, calDays.filter((d) => d.weekday < 5).length);
    const weAvg = enriched.filter((m) => m.wd >= 5).length / Math.max(1, calDays.filter((d) => d.weekday >= 5).length);
    if (wdAvg > weAvg * 1.6) {
      autoHooks.push(`周末每天的话，反而比工作日少 ${Math.round((1 - weAvg / wdAvg) * 100)}%。`);
    }
  }
  if (autoHooks.length < 5) {
    autoHooks.push(`最热闹的一天 ${fmtInt(busiest.count)} 条，最冷清的也有 ${fmtInt(quietest.count)} 条。`);
  }

  const finalHooks = (config.customHooks.length ? config.customHooks : autoHooks).slice(0, 8).map(clean);

  // 14.5 双人聊天人格签（基于真实统计指标零成本生成，每侧 2–3 个高传播标签）
  const meTags: string[] = [];
  const themTags: string[] = [];
  const pushTag = (arr: string[], tag: string) => {
    if (tag && !arr.includes(tag) && arr.length < 3) arr.push(tag);
  };

  if (latency) {
    if (latency.meMedian <= 15) pushTag(meTags, `${fmtSec(latency.meMedian)}秒回选手`);
    else if (latency.meMean > latency.meMedian * 3) pushTag(meTags, '偶尔失联星人');
    if (latency.themMedian <= 15) pushTag(themTags, `${fmtSec(latency.themMedian)}秒回选手`);
    else if (latency.themMean > latency.themMedian * 3) pushTag(themTags, '偶尔失联星人');
  }
  if (gnRowsRaw.length >= 4 && gnAgain >= 3) {
    const gnMe = gnRowsRaw.filter((r) => r.who === 'me').length;
    const gnThem = gnRowsRaw.length - gnMe;
    if (gnMe >= gnThem) pushTag(meTags, '嘴硬晚安派');
    else pushTag(themTags, '嘴硬晚安派');
  }
  if (totalLast >= 6) {
    const meLastPct = lastCounts.me / totalLast;
    if (meLastPct >= 0.6) pushTag(meTags, '睡前收尾担当');
    else if (meLastPct <= 0.4) pushTag(themTags, '睡前收尾担当');
  }
  const totalFirst = firstCounts.me + firstCounts.them;
  if (totalFirst >= 6) {
    const meFirstPct = firstCounts.me / totalFirst;
    if (meFirstPct >= 0.6) pushTag(meTags, '主动破冰官');
    else if (meFirstPct <= 0.4) pushTag(themTags, '主动破冰官');
  }
  if (kinds.text.me > kinds.text.them * 1.12) pushTag(meTags, '打字输出机');
  else if (kinds.text.them > kinds.text.me * 1.12) pushTag(themTags, '打字输出机');
  if (kinds.sticker.them > kinds.sticker.me * 1.12) pushTag(themTags, '表情包富翁');
  else if (kinds.sticker.me > kinds.sticker.them * 1.12) pushTag(meTags, '表情包富翁');
  if (sorry.me >= 8 && sorry.me > sorry.them * 1.6) pushTag(meTags, '先低头选手');
  else if (sorry.them >= 8 && sorry.them > sorry.me * 1.6) pushTag(themTags, '先低头选手');
  if (catchItems.length > 0) {
    if (catchItems[0].origin === 'me') pushTag(meTags, '口头禅传染源');
    else pushTag(themTags, '口头禅传染源');
  }
  if (rel.key === '同事') {
    const wdAvg = enriched.filter((m) => m.wd < 5).length / Math.max(1, calDays.filter((d) => d.weekday < 5).length);
    const weAvg = enriched.filter((m) => m.wd >= 5).length / Math.max(1, calDays.filter((d) => d.weekday >= 5).length);
    if (wdAvg > weAvg * 1.6) {
      pushTag(meTags, '周末装死搭档');
      pushTag(themTags, '工作日秒回战友');
    }
  }
  if (peakHour >= 22 || peakHour <= 1) {
    pushTag(meTags, '深夜话痨');
    pushTag(themTags, '熬夜陪聊员');
  }
  if (meTags.length < 2) pushTag(meTags, '日常分享欲拉满');
  if (themTags.length < 2) pushTag(themTags, '稳定接梗搭子');

  const personas: PersonaProfile = {
    me: meTags.slice(0, 3).map(clean),
    them: themTags.slice(0, 3).map(clean),
  };

  // 15. 各节标题与图注
  const sections: Record<string, ReportSection> = {};
  const be = hideDates ? '在' : '是';

  sections.calendar = {
    key: 'calendar',
    kicker: '这些日子',
    slug: 'calendar',
    headline: blankDays === 0 ? `${totalDays} 天，一天都没断` : `${totalDays} 天里，有 ${activeDays} 天说过话`,
    note: clean(`最深的一格${be} ${busiest.label}，${fmtInt(busiest.count)} 条；最浅的${be} ${quietest.label}，也有 ${fmtInt(quietest.count)} 条。`),
  };

  const clockHead =
    rel.key === '同事' && afterHoursShare >= 0.25
      ? `下班以后还在聊：${Math.round(afterHoursShare * 100)}% 的话说在下班后`
      : rel.key !== '同事' && offHoursShare >= 0.7
        ? `${Math.round(offHoursShare * 100)}% 的话，说在下班以后和周末`
        : peakHour >= 22 || peakHour <= 1
          ? `最热闹的不是白天，是${hourWord(peakHour)}`
          : `最热闹的是${hourWord(peakHour)}`;
  sections.clock = {
    key: 'clock',
    kicker: '什么时候',
    slug: 'clock',
    headline: clockHead,
    note: `一行是一个星期几，一格是一个小时。\n说得最多的是${topHours.map(hourWord).join('、')}，这三个小时说了全部对话的 ${Math.round(top3Share * 100)}%。`,
  };

  if (callTotal >= 3) {
    sections.calls = {
      key: 'calls',
      kicker: '电话',
      slug: 'calls',
      headline:
        longestCallMin >= 30
          ? `最长的一通电话，打了 ${(longestCallMin / 60).toFixed(1)} 小时`
          : `一共打了 ${fmtInt(callTotal)} 通电话，共 ${(callSecTotal / 3600).toFixed(1)} 小时`,
      note: `一共 ${fmtInt(callTotal)} 通，加起来 ${(callSecTotal / 3600).toFixed(1)} 小时。\n${palette.names.highlight}的柱子是通话最久的一周。`,
    };
  }

  if (gnRowsRaw.length >= 4) {
    sections.goodnight = {
      key: 'goodnight',
      kicker: '晚安之后',
      slug: 'goodnight',
      headline:
        gnAgain >= 3
          ? `${gnRowsRaw.length} 次「晚安」，${gnAgain} 次说完没去睡`
          : `${gnRowsRaw.length} 次「晚安」，大多说完就去睡了`,
      note: '晚上 8 点以后第一次说「晚安」，到这一夜最后一条消息隔了半小时以上，才算「没去睡」。',
    };
  }

  if (nickSectionData) {
    sections.nicknames = {
      key: 'nicknames',
      kicker: '称呼的进化',
      slug: 'nicknames',
      headline: clean(
        nickSwitch
          ? `${eventWord}之前，我们叫得最多的是「${nickSwitch.before}」`
          : `叫得最多的是「${nickSectionData.topTerm}」，一共 ${fmtInt(nickSectionData.topCount)} 次`,
      ),
      note: clean(
        nickSwitch
          ? `${eventWord}之后换成了「${nickSwitch.after}」，之后又叫了 ${fmtInt(nickSwitch.afterCount)} 次；「${nickSwitch.before}」只剩 ${fmtInt(nickSwitch.beforeAfterCount)} 次。`
          : '横轴是每一周，色块高度表示该称呼在当周所有称呼里的占比。',
      ),
    };
  }

  if (shiftItems.length >= 2) {
    const topShift = shiftItems[0];
    sections.shift = {
      key: 'shift',
      kicker: '说法的变化',
      slug: 'shift',
      headline: clean(
        topShift.ratio >= 1
          ? `「${topShift.word}」之前只说过 ${fmtInt(topShift.before)} 次，之后说了 ${fmtInt(topShift.after)} 次`
          : `${eventWord}之后，「${topShift.word}」没那么常说了`,
      ),
      note: clean(`按每千条消息出现频率对比${eventWord}前后（对数坐标）。${palette.names.them}代表变多，${palette.names.me}代表变少。`),
    };
  }

  if (catchItems.length >= 1) {
    const topC = catchItems[0];
    const who0 = topC.origin === 'me' ? '我' : them;
    const who1 = topC.adopter === 'me' ? '我' : them;
    sections.catch = {
      key: 'catch',
      kicker: '口头禅的传染',
      slug: 'catchphrases',
      headline: clean(`「${topC.word}」是${who0}先说的，${topC.lagDays} 天后${who1}才跟上`),
      note: `按周日均出现次数统计，${palette.names.me}是我，${palette.names.them}是${them}。`,
    };
  }

  if (latency) {
    sections.latency = {
      key: 'latency',
      kicker: '回复速度',
      slug: 'reply-speed',
      headline: `我一半回复在 ${fmtSec(latency.meMedian)}内，\n平均却要${them}等 ${fmtSec(latency.meMean)}`,
      note: `${them}回我：一半在 ${fmtSec(latency.themMedian)}内，九成在 ${fmtSec(latency.themP90)}内。\n只算 6 小时以内、没跨过半夜的回复。`,
    };
  }

  if (tugRaw.length >= 3) {
    const themWins = tugRaw.filter((r) => r.them > r.me).map((r) => r.label);
    const tugHead =
      themWins.length === 0
        ? `全部 ${tugRaw.length} 项里，都是我更多`
        : themWins.length <= 3
          ? `${them}只赢了 ${themWins.length} 项：${themWins.join('、')}`
          : `${tugRaw.length} 项对比里，${them}在 ${themWins.length} 项上更多`;
    sections.tug = {
      key: 'tug',
      kicker: '谁更多',
      slug: 'who-more',
      headline: clean(tugHead),
      note: `睡前的最后一句：我 ${lastCounts.me} 个夜里，${them} ${lastCounts.them} 个。只比数量，不比好坏。`,
    };
  }

  const allKeys = ['calendar', 'clock', 'calls', 'goodnight', 'nicknames', 'shift', 'catch', 'latency', 'tug'];
  const sectionOrder = allKeys.filter((k) => k in sections);

  // 朋友圈 6 图挑最抓人的 5 节（加封面共 6 张）
  const wanted: Array<[string, string[]]> = [
    ['calendar', []],
    ['goodnight', ['calls', 'nicknames']],
    ['clock', []],
    ['latency', ['calls', 'nicknames', 'shift']],
    ['tug', ['nicknames', 'calls', 'catch']],
  ];
  const momentsOrder: string[] = [];
  for (const [k, backups] of wanted) {
    const picked = [k, ...backups].find((c) => c in sections && !momentsOrder.includes(c));
    if (picked) momentsOrder.push(picked);
  }
  for (const k of sectionOrder) {
    if (momentsOrder.length >= 5) break;
    if (!momentsOrder.includes(k)) momentsOrder.push(k);
  }

  const dayWord = totalDays === 2 ? '两' : cnNumber(totalDays);
  const defaultTitle = config.annual2026
    ? `2026 · 我们的${dayWord}天`
    : `我们的${dayWord}天`;
  const title = clean(config.title.trim() || defaultTitle);
  const datesLine =
    `${stampLabelFromKey(startKey, hideDates)} — ${stampLabelFromKey(endKey, hideDates)}` +
    (togetherDays ? `   ·   ${eventWord}第 ${togetherDays} 天` : '');

  const numbers: Array<{ num: string; label: string }> = [
    { num: fmtInt(enriched.length), label: '条消息' },
    { num: `${totalDays} 天`, label: blankDays === 0 ? '一天都没断' : `聊过 ${activeDays} 天` },
  ];
  if (callTotal > 0) numbers.push({ num: (callSecTotal / 3600).toFixed(1), label: '小时通话' });
  numbers.push({ num: fmtInt(kinds.sticker.me + kinds.sticker.them), label: '个表情包' });
  if (numbers.length < 4) {
    numbers.push({ num: fmtInt(kinds.image.me + kinds.image.them), label: '张图片' });
  }

  // 对内嵌数组做最终脱敏
  const cleanCalDays = calDays.map((d) => ({ ...d, note: clean(d.note) }));
  const cleanTug = tugRaw.map((r) => ({ ...r, label: clean(r.label) }));
  const cleanShift = shiftItems.map((s) => ({ ...s, word: clean(s.word) }));
  const cleanCatch = catchItems.map((c) => ({ ...c, word: clean(c.word) }));
  const cleanNick = nickSectionData
    ? {
        ...nickSectionData,
        topTerm: clean(nickSectionData.topTerm),
        series: nickSectionData.series.map((s) => ({ ...s, name: clean(s.name) })),
      }
    : null;

  const now = new Date();
  const generatedDate = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
  const ctaFinal = config.hideCta ? '' : config.cta.trim() || 'ChatViz · 100% 浏览器本地离线生成';

  return {
    meta: {
      relation: rel.key,
      them: clean(them),
      me: clean(me),
      event: eventWord,
      themeKey,
      palette,
      shareMode: config.shareMode,
      hideDates,
      cta: ctaFinal,
      footer: `数据来自 ${fmtInt(enriched.length)} 条聊天记录，100% 浏览器本地离线生成，未上传至任何服务器 · ${generatedDate}`,
      generatedDate,
    },
    header: {
      dates: datesLine,
      title,
      numbers: numbers.slice(0, 4),
    },
    personas,
    hooks: finalHooks,
    sections,
    sectionOrder,
    momentsOrder: momentsOrder.slice(0, 5),
    calendar: {
      days: cleanCalDays,
      weeks: weeklyCounts.length,
      weekly: weeklyCounts.map((count, i) => ({ label: weeklyLabels[i] || '', count })),
      busiest,
      quietest,
    },
    clock: {
      grid: clockGrid,
      total: clockTotal,
      peakHour,
      topHours,
      top3Share,
      afterHoursShare,
      offHoursShare,
    },
    calls: {
      total: callTotal,
      hours: Number((callSecTotal / 3600).toFixed(1)),
      longestMin: Math.round(longestCallMin),
      weekly: callsWeekly,
    },
    goodnight: {
      nights: gnRowsRaw.length,
      again: gnAgain,
      rows: gnTail,
    },
    nicknames: cleanNick,
    shift: cleanShift,
    catchphrases: cleanCatch,
    latency,
    tug: cleanTug,
  };
}
