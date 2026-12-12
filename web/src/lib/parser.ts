/**
 * 浏览器端 100% 本地聊天记录解析器。
 * 支持格式：
 *  1. chatviz/v1 JSON（含对象 {messages:[...]} 或消息数组 [...]）
 *  2. 通用 CSV（自动识别中英文列名：时间/发送方/类型/内容/时长）
 *  3. 常见导出的纯文本 .txt（如 "2026-09-28 22:15:03 我: 晚安"）
 *  4. 内置合成示例生成器（情侣 / 朋友 / 家人 / 同事），方便新访客 1 秒体验
 */

export type Sender = 'me' | 'them';
export type MsgKind = 'text' | 'sticker' | 'image' | 'voice' | 'video' | 'call' | 'system' | 'recall' | 'link' | 'file' | 'app';

export interface ChatMessage {
  ts: number; // Unix seconds
  sender: Sender;
  kind: MsgKind;
  text: string;
  duration: number; // seconds (for calls)
}

export interface ParsedChat {
  title: string;
  me: string;
  them: string;
  sourceName: string;
  messages: ChatMessage[];
}

const VALID_KINDS = new Set<MsgKind>([
  'text', 'sticker', 'image', 'voice', 'video', 'call', 'system', 'recall', 'link', 'file', 'app',
]);

function normalizeKind(raw: unknown, text: string): MsgKind {
  const s = String(raw ?? '').trim().toLowerCase();
  if (VALID_KINDS.has(s as MsgKind)) return s as MsgKind;
  if (s.includes('表情') || s.includes('emoji') || s.includes('sticker')) return 'sticker';
  if (s.includes('图片') || s.includes('img') || s.includes('photo')) return 'image';
  if (s.includes('语音') || s.includes('audio') || s.includes('voice')) return 'voice';
  if (s.includes('视频') || s.includes('video')) return 'video';
  if (s.includes('通话') || s.includes('电话') || s.includes('call') || s.includes('voip')) return 'call';
  if (s.includes('撤回') || s.includes('recall') || s.includes('revoke')) return 'recall';
  if (s.includes('拍一拍') || s.includes('系统') || s.includes('system')) return 'system';
  if (text.includes('[表情]') || text.includes('[动画表情]')) return 'sticker';
  if (text.includes('[图片]')) return 'image';
  if (text.includes('[语音]')) return 'voice';
  if (/通话时长|语音通话|视频通话/.test(text)) return 'call';
  if (/撤回了一条消息/.test(text)) return 'recall';
  if (/拍了拍/.test(text)) return 'system';
  return 'text';
}

function parseDurationSec(raw: unknown, text: string): number {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return Math.round(n);
  const m = text.match(/通话时长[^\d]{0,6}(?:(\d{1,2}):)?(\d{1,2}):(\d{2})/);
  if (m) {
    const h = m[1] ? parseInt(m[1], 10) : 0;
    const min = parseInt(m[2], 10);
    const sec = parseInt(m[3], 10);
    return h * 3600 + min * 60 + sec;
  }
  return 0;
}

function parseTimestampSec(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? Math.floor(raw / 1000) : Math.floor(raw);
  }
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^\d{9,13}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }
  const normalized = s.replace(/\//g, '-').replace('T', ' ');
  const ms = Date.parse(normalized);
  if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
  return null;
}

function normalizeSender(raw: unknown, meNames: Set<string>): Sender {
  if (raw === 1 || raw === true) return 'me';
  if (raw === 0 || raw === false) return 'them';
  const s = String(raw ?? '').trim();
  const low = s.toLowerCase();
  if (low === 'me' || low === 'self' || low === '1' || low === 'true' || s === '我' || s === '自己') {
    return 'me';
  }
  if (low === 'them' || low === 'other' || low === '0' || low === 'false' || s === '对方' || s === '你') {
    return 'them';
  }
  return meNames.has(s) ? 'me' : 'them';
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n') {
      row.push(cur);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      cur = '';
    } else if (ch !== '\r') {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

export function swapChatSenders(chat: ParsedChat): ParsedChat {
  return {
    ...chat,
    messages: chat.messages.map((m) => ({ ...m, sender: m.sender === 'me' ? 'them' : 'me' })),
  };
}

export function parseChatContent(content: string, fileName = 'imported.json'): ParsedChat {
  const trimmed = content.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new Error('文件内容为空，请选择有效的聊天记录文件');

  // 1. JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const list: Record<string, unknown>[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.messages)
        ? parsed.messages
        : Array.isArray(parsed.records)
          ? parsed.records
          : [];
    if (!list.length) {
      throw new Error('JSON 中未找到 messages 消息数组，请检查格式是否符合 chatviz/v1 规范');
    }
    const meLabel = typeof parsed.me === 'string' && parsed.me ? parsed.me : '我';
    const themLabel = typeof parsed.them === 'string' && parsed.them ? parsed.them : '你';
    const meSet = new Set([meLabel, '我', 'me', 'self']);
    const messages: ChatMessage[] = [];
    for (const item of list) {
      const ts = parseTimestampSec(item.ts ?? item.timestamp ?? item.time ?? item.createTime ?? item.date);
      if (ts === null) continue;
      const text = String(item.text ?? item.content ?? item.msg ?? '');
      const senderRaw = item.sender ?? item.is_sender ?? item.isSender ?? item.from ?? 'them';
      const kind = normalizeKind(item.kind ?? item.type, text);
      messages.push({
        ts,
        sender: normalizeSender(senderRaw, meSet),
        kind,
        text,
        duration: parseDurationSec(item.duration ?? item.sec, text),
      });
    }
    messages.sort((a, b) => a.ts - b.ts);
    if (!messages.length) throw new Error('未解析出任何带有效时间戳的消息');
    return {
      title: String(parsed.title || themLabel || fileName),
      me: meLabel,
      them: themLabel,
      sourceName: fileName,
      messages,
    };
  }

  // 2. CSV
  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? '';
  if (fileName.toLowerCase().endsWith('.csv') || (firstLine.includes(',') && firstLine.split(',').length >= 3)) {
    const rows = parseCsvRows(trimmed);
    if (rows.length < 2) throw new Error('CSV 至少需要表头行和一条聊天记录');
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idxOf = (names: string[]) => headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));
    const iTs = idxOf(['timestamp', 'ts', 'time', 'date', '时间', '日期']);
    const iSender = idxOf(['sender', 'from', 'is_sender', '发送方', '发送者', '发件人', '昵称']);
    const iKind = idxOf(['kind', 'type', '类型']);
    const iText = idxOf(['text', 'content', 'message', 'msg', '内容', '消息']);
    const iDur = idxOf(['duration', 'sec', '时长']);
    if (iTs < 0 || iSender < 0) {
      throw new Error('CSV 缺少必需列：请包含时间列（timestamp/时间）与发送方列（sender/发送方）');
    }

    // 推断发送方名称：若非 me/them，默认首个出现或 "我" 映射为 me
    const rawSenders = rows.slice(1).map((r) => (r[iSender] ?? '').trim()).filter(Boolean);
    const distinct = Array.from(new Set(rawSenders));
    const meSet = new Set(['我', 'me', 'self', '1', 'true']);
    if (!distinct.some((s) => meSet.has(s.toLowerCase()) || meSet.has(s)) && distinct.length > 0) {
      meSet.add(distinct[0]);
    }
    const messages: ChatMessage[] = [];
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const ts = parseTimestampSec(cols[iTs]);
      if (ts === null) continue;
      const text = iText >= 0 ? String(cols[iText] ?? '') : '';
      const kind = normalizeKind(iKind >= 0 ? cols[iKind] : '', text);
      messages.push({
        ts,
        sender: normalizeSender(cols[iSender], meSet),
        kind,
        text,
        duration: parseDurationSec(iDur >= 0 ? cols[iDur] : 0, text),
      });
    }
    messages.sort((a, b) => a.ts - b.ts);
    if (!messages.length) throw new Error('CSV 中未能解析出有效聊天记录');
    return {
      title: fileName.replace(/\.[^.]+$/, ''),
      me: '我',
      them: '你',
      sourceName: fileName,
      messages,
    };
  }

  // 3. 常见纯文本聊天记录（支持 YYYY-MM-DD HH:MM(:SS) 发送者: 内容）
  const lines = trimmed.split(/\r?\n/);
  const lineRe = /^\[?(\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)\]?\s+([^:：\n]{1,28})[:：]\s*(.*)$/;
  const rawItems: Array<{ ts: number; who: string; text: string }> = [];
  for (const ln of lines) {
    const m = ln.trim().match(lineRe);
    if (!m) continue;
    const ts = parseTimestampSec(m[1]);
    if (ts === null) continue;
    rawItems.push({ ts, who: m[2].trim(), text: m[3].trim() });
  }
  if (!rawItems.length) {
    throw new Error('暂无法识别该文件格式。支持 chatviz/v1 JSON、标准 CSV 或「日期 时间 发送者: 内容」纯文本。');
  }
  const distinct = Array.from(new Set(rawItems.map((x) => x.who)));
  const meSet = new Set(['我', 'me', 'self']);
  if (!distinct.some((s) => meSet.has(s) || meSet.has(s.toLowerCase())) && distinct.length > 0) {
    meSet.add(distinct[0]);
  }
  const messages: ChatMessage[] = rawItems.map((it) => ({
    ts: it.ts,
    sender: normalizeSender(it.who, meSet),
    kind: normalizeKind('', it.text),
    text: it.text,
    duration: parseDurationSec(0, it.text),
  }));
  messages.sort((a, b) => a.ts - b.ts);
  return {
    title: fileName.replace(/\.[^.]+$/, ''),
    me: '我',
    them: '你',
    sourceName: fileName,
    messages,
  };
}

// ---------------------------------------------------------------
// 确定性合成示例数据生成器（无需真实数据，1 秒完整体验）
// ---------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SampleProfile {
  baseDaily: [number, number];
  bump: boolean;
  callsPerDay: number;
  callAvgMin: number;
  stickerRate: number;
  firstBias: number;
  lastBias: number;
  weekendMul: number;
  goodnightChance: number;
  mineWords: string[];
  themWords: string[];
  bothWords: string[];
  loveWords: string[];
  pat: [string, string];
  peakHour: number;
}

const SAMPLE_PROFILES: Record<string, SampleProfile> = {
  情侣: {
    baseDaily: [120, 210],
    bump: true,
    callsPerDay: 1.4,
    callAvgMin: 38,
    stickerRate: 0.16,
    firstBias: 0.56,
    lastBias: 0.76,
    weekendMul: 1.15,
    goodnightChance: 0.72,
    mineWords: ['笨蛋', '大笨蛋', '小可爱', '在干嘛', '想你了', '早点睡'],
    themWords: ['嘻嘻', '讨厌你', '没事呀', '吃啥呀', '哼哼', '快点回我'],
    bothWords: ['宝宝', '早安', '哈哈哈', '不知道', '嗯呢'],
    loveWords: ['我爱你', '爱你', '喜欢你', '抱抱'],
    pat: ['并递了一杯奶茶', '并催我去早睡'],
    peakHour: 23,
  },
  朋友: {
    baseDaily: [65, 95],
    bump: true,
    callsPerDay: 0.35,
    callAvgMin: 16,
    stickerRate: 0.14,
    firstBias: 0.72,
    lastBias: 0.52,
    weekendMul: 1.45,
    goodnightChance: 0.3,
    mineWords: ['兄弟', '走不走', '上号', '笑死', '离谱', '在干嘛'],
    themWords: ['哈哈哈', '牛啊', '等我', '来了', '离谱', '笑死'],
    bothWords: ['大佬', '周末', '吃饭', '可以'],
    loveWords: [],
    pat: ['并问在不在', '催我上号'],
    peakHour: 22,
  },
  家人: {
    baseDaily: [28, 42],
    bump: false,
    callsPerDay: 0.45,
    callAvgMin: 26,
    stickerRate: 0.05,
    firstBias: 0.22,
    lastBias: 0.58,
    weekendMul: 1.35,
    goodnightChance: 0.55,
    mineWords: ['知道了', '吃过了', '在忙', '放心吧', '好的'],
    themWords: ['吃饭了吗', '多穿点', '注意身体', '早点睡', '到家说一声'],
    bothWords: ['妈妈', '晚安', '好的'],
    loveWords: [],
    pat: ['并说注意身体', '催我早点睡'],
    peakHour: 20,
  },
  同事: {
    baseDaily: [58, 62],
    bump: false,
    callsPerDay: 0.28,
    callAvgMin: 9,
    stickerRate: 0.04,
    firstBias: 0.68,
    lastBias: 0.62,
    weekendMul: 0.12,
    goodnightChance: 0.12,
    mineWords: ['收到', '好的', '稍等', '发你了', '我看一下'],
    themWords: ['辛苦了', '这个急', '明天要', '开会', '收到'],
    bothWords: ['好的', '收到', '大佬'],
    loveWords: [],
    pat: ['并说辛苦了', '催我回消息'],
    peakHour: 15,
  },
};

export function makeSampleChat(relation = '情侣', days = 125, seed = 7): ParsedChat {
  const rel = SAMPLE_PROFILES[relation] ? relation : '情侣';
  const prof = SAMPLE_PROFILES[rel];
  const rand = mulberry32(seed + rel.charCodeAt(0));
  const startMs = Date.parse('2026-08-01T00:00:00+08:00');
  const togetherDay = 52; // 2026-09-22
  const messages: ChatMessage[] = [];
  const catches: Array<[string, Sender, number]> = [
    ['嘿嘿', 'me', 36],
    ['离谱', 'them', 44],
    ['嗯呢', 'me', 62],
    ['绝绝子', 'them', 28],
  ];

  for (let d = 0; d < days; d++) {
    const dayStartSec = Math.floor((startMs + d * 86400 * 1000) / 1000);
    const dt = new Date(dayStartSec * 1000);
    const wd = (dt.getDay() + 6) % 7;
    const isWeekend = wd >= 5;
    const after = d >= togetherDay && prof.bump;
    const mean = (after ? prof.baseDaily[1] : prof.baseDaily[0]) * (isWeekend ? prof.weekendMul : 1);
    const count = Math.max(4, Math.round(mean * (0.45 + rand() * 1.15)));

    const offsets: number[] = [];
    for (let i = 0; i < count; i++) {
      let hr: number;
      if (rel === '同事') {
        hr = rand() < 0.72 ? 9 + rand() * 9 : 18 + rand() * 4;
      } else {
        hr = rand() < 0.55 ? prof.peakHour - 2.5 + rand() * 4.5 : 8 + rand() * 14;
      }
      offsets.push(Math.floor(hr * 3600 + rand() * 300));
    }
    offsets.sort((a, b) => a - b);

    const hasGoodnight = count >= 16 && rand() < prof.goodnightChance;
    const lingerNight = hasGoodnight && rand() < 0.34;
    const gnIdx = hasGoodnight
      ? lingerNight
        ? Math.max(0, Math.min(count - 12, Math.floor(count * 0.62)))
        : Math.max(0, count - 2)
      : -1;
    if (lingerNight && gnIdx >= 0) {
      // 确保晚安之后延续至少 40–150 分钟
      const extraSec = Math.floor((40 + rand() * 110) * 60);
      const baseGn = Math.max(offsets[gnIdx], 21 * 3600 + Math.floor(rand() * 7200));
      offsets[gnIdx] = baseGn;
      for (let k = gnIdx + 1; k < count; k++) {
        offsets[k] = baseGn + Math.floor(((k - gnIdx) / (count - gnIdx)) * extraSec);
      }
    }

    let sender: Sender = rand() < 0.5 ? 'me' : 'them';
    let runLeft = 1 + Math.floor(rand() * 3);

    for (let i = 0; i < count; i++) {
      if (runLeft <= 0) {
        sender = sender === 'me' ? 'them' : 'me';
        runLeft = 1 + Math.floor(rand() * 3);
      }
      runLeft--;
      let who: Sender = sender;
      if (i === 0) who = rand() < prof.firstBias ? 'me' : 'them';
      else if (i === count - 1) who = rand() < prof.lastBias ? 'me' : 'them';

      const ts = dayStartSec + offsets[i];
      if (i === gnIdx) {
        messages.push({ ts, sender: who, kind: 'text', text: '晚安', duration: 0 });
        continue;
      }

      const roll = rand();
      if (who === 'me' && roll < (rel === '家人' ? 0.001 : 0.005)) {
        messages.push({ ts, sender: who, kind: 'text', text: '对不起', duration: 0 });
        continue;
      }
      if (roll < prof.stickerRate * (who === 'them' ? 1.35 : 0.72)) {
        messages.push({ ts, sender: who, kind: 'sticker', text: '', duration: 0 });
        continue;
      }
      if (roll < prof.stickerRate + 0.025) {
        messages.push({ ts, sender: who, kind: 'image', text: '', duration: 0 });
        continue;
      }
      if (roll < prof.stickerRate + 0.04) {
        messages.push({ ts, sender: who, kind: 'voice', text: '', duration: 0 });
        continue;
      }
      if (roll < prof.stickerRate + 0.044) {
        messages.push({ ts, sender: who, kind: 'recall', text: '撤回了一条消息', duration: 0 });
        continue;
      }

      const pool: string[] = [...prof.bothWords, ...(who === 'me' ? prof.mineWords : prof.themWords)];
      if (rel === '情侣') {
        if (after) {
          pool.push('宝宝', '宝宝', '宝宝', '宝宝', '爱你', '我爱你', '哼哼');
        } else {
          pool.push('小土豆', '小土豆', '小土豆', '笨蛋', '笨蛋');
        }
      }
      for (const [w, origin, adoptDay] of catches) {
        if (who === origin || d >= adoptDay) {
          pool.push(w, w);
        }
      }
      const text = pool[Math.floor(rand() * pool.length)] ?? '嗯嗯';
      messages.push({ ts, sender: who, kind: 'text', text, duration: 0 });
    }

    // 电话
    if (rand() < prof.callsPerDay) {
      const callsToday = 1 + (rand() < 0.35 ? 1 : 0);
      for (let c = 0; c < callsToday; c++) {
        const sec = Math.max(90, Math.round(prof.callAvgMin * 60 * (0.3 + rand() * 1.9)));
        const ts = dayStartSec + Math.floor((18 + rand() * 6.5) * 3600);
        messages.push({
          ts,
          sender: rand() < 0.6 ? 'me' : 'them',
          kind: 'call',
          text: `通话时长 ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`,
          duration: sec,
        });
      }
    }

    // 拍一拍
    if (rand() < (rel === '情侣' ? 0.85 : 0.45)) {
      const isMe = rand() < 0.78;
      const ts = dayStartSec + Math.floor((10 + rand() * 13) * 3600);
      messages.push({
        ts,
        sender: isMe ? 'me' : 'them',
        kind: 'system',
        text: isMe ? `我拍了拍 "对方" ${prof.pat[0]}` : `"对方" 拍了拍我${prof.pat[1]}`,
        duration: 0,
      });
    }
  }

  messages.sort((a, b) => a.ts - b.ts);
  return {
    title: `${rel}示例对话`,
    me: '我',
    them: rel === '家人' ? '妈妈' : rel === '同事' ? '搭档' : '你',
    sourceName: `内置示例（${rel}）`,
    messages,
  };
}
