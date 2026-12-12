/**
 * 浏览器端 100% 本地聊天记录解析器（零上传）。
 * 自动识别多种常见导出格式：
 *  1. 微信合并转发邮件/复制文本（支持日期分隔行 + 昵称 时间 + 多行正文）
 *  2. 微信本地导出的 HTML 文件（.html / .htm，自动提取时间、发送方与正文）
 *  3. chatviz/v1 JSON、Telegram 官方 result.json 或通用消息数组 JSON
 *  4. 通用 CSV（兼容常见中英文及本地导出列名：StrTime/CreateTime/IsSender/isSend/StrContent/Type 等）
 *  5. QQ 电脑版消息管理器官方导出的多行 .txt
 *  6. WhatsApp 官方导出的 .txt 与常见单行纯文本
 *  7. 内置 4 种关系合成示例生成器
 */

export type Sender = 'me' | 'them';
export type MsgKind =
  | 'text'
  | 'sticker'
  | 'image'
  | 'voice'
  | 'video'
  | 'call'
  | 'system'
  | 'recall'
  | 'link'
  | 'file'
  | 'app';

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
  detectedFormat?: string;
  messages: ChatMessage[];
}

export const MAX_IMPORT_BYTES = 80 * 1024 * 1024; // 80 MB 防标签页内存耗尽
export const MAX_IMPORT_MESSAGES = 600_000;

export const SAMPLE_CSV_TEMPLATE = [
  '时间,发送方,类型,内容,时长',
  '2026-09-20 08:12:05,我,text,早安呀，今天天气不错,0',
  '2026-09-20 08:12:18,对方,sticker,[表情],0',
  '2026-09-20 22:30:00,我,text,晚安,0',
  '2026-09-20 23:18:42,对方,text,我刚刷完剧还没睡哈哈哈,0',
  '2026-09-21 21:00:00,我,call,通话时长 32:15,1935',
].join('\n');

const VALID_KINDS = new Set<MsgKind>([
  'text', 'sticker', 'image', 'voice', 'video', 'call', 'system', 'recall', 'link', 'file', 'app',
]);

function sanitizeControlChars(s: string): string {
  // 去掉不可见控制字符（保留换行和制表符）
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function normalizeKind(raw: unknown, text: string): MsgKind {
  const s = String(raw ?? '').trim().toLowerCase();
  if (VALID_KINDS.has(s as MsgKind)) return s as MsgKind;
  // 常见本地导出工具数字消息类型兼容
  if (s === '1') return 'text';
  if (s === '3') return 'image';
  if (s === '34') return 'voice';
  if (s === '43') return 'video';
  if (s === '47') return 'sticker';
  if (s === '50') return 'call';
  if (s === '10000') return 'system';
  if (s === '10002') return 'recall';
  if (s.includes('表情') || s.includes('emoji') || s.includes('sticker')) return 'sticker';
  if (s.includes('图片') || s.includes('img') || s.includes('photo')) return 'image';
  if (s.includes('语音') || s.includes('audio') || s.includes('voice')) return 'voice';
  if (s.includes('视频') || s.includes('video')) return 'video';
  if (s.includes('通话') || s.includes('电话') || s.includes('call') || s.includes('voip')) return 'call';
  if (s.includes('撤回') || s.includes('recall') || s.includes('revoke')) return 'recall';
  if (s.includes('拍一拍') || s.includes('系统') || s.includes('system')) return 'system';
  if (/^\[?(动画表情|表情|表情包)\]?$/.test(text.trim())) return 'sticker';
  if (/^\[?(图片|照片)\]?$/.test(text.trim())) return 'image';
  if (/^\[?(语音|语音消息)\]?$/.test(text.trim())) return 'voice';
  if (/^\[?(视频)\]?$/.test(text.trim())) return 'video';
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
  // 兼容 2026/9/2 8:05:01 或 2026-09-02 08:05
  const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[T\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) {
    const dt = new Date(
      parseInt(m[1], 10),
      parseInt(m[2], 10) - 1,
      parseInt(m[3], 10),
      parseInt(m[4], 10),
      parseInt(m[5], 10),
      m[6] ? parseInt(m[6], 10) : 0,
    );
    if (!Number.isNaN(dt.getTime())) return Math.floor(dt.getTime() / 1000);
  }
  const ms = Date.parse(s.replace(/\//g, '-'));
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

function flattenTelegramText(t: unknown): string {
  if (typeof t === 'string') return t;
  if (Array.isArray(t)) {
    return t
      .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function parseChineseTimeOnDate(
  year: number,
  month: number,
  day: number,
  period: string | undefined,
  hourRaw: number,
  min: number,
  sec: number,
): number {
  let hour = hourRaw;
  if (period) {
    if ((period === '下午' || period === '晚上' || period === '傍晚') && hour < 12) hour += 12;
    else if ((period === '上午' || period === '凌晨' || period === '早上') && hour === 12) hour = 0;
  }
  const dt = new Date(year, month - 1, day, hour, min, sec);
  return Math.floor(dt.getTime() / 1000);
}

/**
 * 解析微信「多选 → 合并转发到邮箱 / 文件传输助手 / 直接复制」文本格式：
 * 支持：
 *  - 日期分隔行："————— 2026年9月20日 —————" / "2026-09-20" / "2026/09/20"
 *  - 发送者+时间行："昵称 22:15" / "昵称 下午10:15" / "昵称 2026-09-20 22:15:03"
 *  - 下一行起为消息正文
 */
function parseWechatForwardText(lines: string[], fileName: string): ParsedChat | null {
  const dateHeaderRe = /^[—\-=\s]*(\d{4})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?(?:\s*星期[一二三四五六日天])?[—\-=\s]*$/;
  // "昵称 22:15" 或 "昵称 下午10:15:03"
  const senderTimeRe = /^([^:：\n]{1,32}?)\s+(?:(凌晨|早上|上午|中午|下午|傍晚|晚上)\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/;
  // "昵称 2026-09-20 22:15(:03)"
  const senderFullDateRe = /^([^:：\n]{1,32}?)\s+(\d{4})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/;
  // "2026-09-20 22:15 昵称"（无秒数，补充 QQ 多行规则）
  const dateFirstNoSecRe = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2})\s+(.+?)\s*$/;

  const now = new Date();
  let curDate: [number, number, number] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const items: Array<{ ts: number; who: string; text: string }> = [];
  let cur: { ts: number; who: string; lines: string[] } | null = null;

  const flush = () => {
    if (cur && cur.lines.length) {
      items.push({ ts: cur.ts, who: cur.who, text: cur.lines.join('\n').trim() });
    }
    cur = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^[—\-=]{4,}$/.test(line) || /^聊天记录$/.test(line) || /的聊天记录$/.test(line)) continue;

    const dm = line.match(dateHeaderRe);
    if (dm) {
      flush();
      curDate = [parseInt(dm[1], 10), parseInt(dm[2], 10), parseInt(dm[3], 10)];
      continue;
    }

    const sf = line.match(senderFullDateRe);
    if (sf) {
      flush();
      const y = parseInt(sf[2], 10);
      const mo = parseInt(sf[3], 10);
      const d = parseInt(sf[4], 10);
      curDate = [y, mo, d];
      const ts = parseChineseTimeOnDate(y, mo, d, undefined, parseInt(sf[5], 10), parseInt(sf[6], 10), sf[7] ? parseInt(sf[7], 10) : 0);
      cur = { ts, who: sf[1].trim(), lines: [] };
      continue;
    }

    const df = line.match(dateFirstNoSecRe);
    if (df) {
      flush();
      const ts = parseTimestampSec(df[1]);
      if (ts !== null) {
        cur = { ts, who: df[2].trim(), lines: [] };
        continue;
      }
    }

    const st = line.match(senderTimeRe);
    if (st) {
      flush();
      const ts = parseChineseTimeOnDate(
        curDate[0],
        curDate[1],
        curDate[2],
        st[2],
        parseInt(st[3], 10),
        parseInt(st[4], 10),
        st[5] ? parseInt(st[5], 10) : 0,
      );
      cur = { ts, who: st[1].trim(), lines: [] };
      continue;
    }

    if (cur) {
      cur.lines.push(line);
    }
  }
  flush();

  if (items.length < 2) return null;

  const distinct = Array.from(new Set(items.map((x) => x.who)));
  const meSet = new Set(['我', 'me', 'self']);
  if (!distinct.some((s) => meSet.has(s) || meSet.has(s.toLowerCase())) && distinct.length > 0) {
    meSet.add(distinct[0]);
  }
  const messages: ChatMessage[] = items.slice(0, MAX_IMPORT_MESSAGES).map((it) => {
    const cleanText = sanitizeControlChars(it.text);
    return {
      ts: it.ts,
      sender: normalizeSender(it.who, meSet),
      kind: normalizeKind('', cleanText),
      text: cleanText,
      duration: parseDurationSec(0, cleanText),
    };
  });
  messages.sort((a, b) => a.ts - b.ts);
  const meLabel = distinct.find((s) => meSet.has(s) || meSet.has(s.toLowerCase())) || '我';
  return {
    title: fileName.replace(/\.[^.]+$/, ''),
    me: meLabel,
    them: distinct.find((s) => s !== meLabel && !meSet.has(s)) || '你',
    sourceName: fileName,
    detectedFormat: '微信合并转发文本',
    messages,
  };
}

/**
 * 解析微信本地导出的 HTML 文件（如留痕 MemoTrace、WeFlow HTML、微信邮件 HTML 等）。
 * 全程纯字符串本地提取，不执行 HTML 中的任何脚本，安全零 XSS 风险。
 */
function parseWechatHtml(rawHtml: string, fileName: string): ParsedChat | null {
  // 1. 先尝试提取常见 HTML 导出中按区块排列的左右消息节点（含 class 标记 right/self/send 与时间戳）
  const bodyOnly = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '\n');

  // 常见表格行 <tr><td>时间</td><td>发送方</td><td>内容</td></tr> 导出
  const trMatches = bodyOnly.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi);
  if (trMatches && trMatches.length >= 3) {
    const tableItems: Array<{ ts: number; who: string; text: string }> = [];
    for (const tr of trMatches) {
      const cells = Array.from(tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
        decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(),
      );
      if (cells.length < 3) continue;
      let ts: number | null = null;
      let tsIdx = -1;
      for (let i = 0; i < cells.length; i++) {
        const parsed = parseTimestampSec(cells[i]);
        if (parsed !== null) {
          ts = parsed;
          tsIdx = i;
          break;
        }
      }
      if (ts === null) continue;
      const rest = cells.filter((_, i) => i !== tsIdx);
      const who = rest[0] || 'them';
      const text = rest.slice(1).join(' ').trim();
      if (text) tableItems.push({ ts, who, text });
    }
    if (tableItems.length >= 2) {
      const distinct = Array.from(new Set(tableItems.map((x) => x.who)));
      const meSet = new Set(['我', 'me', 'self', '1', 'true']);
      if (!distinct.some((s) => meSet.has(s) || meSet.has(s.toLowerCase())) && distinct.length > 0) {
        meSet.add(distinct[0]);
      }
      const messages: ChatMessage[] = tableItems.slice(0, MAX_IMPORT_MESSAGES).map((it) => {
        const cleanText = sanitizeControlChars(it.text);
        return {
          ts: it.ts,
          sender: normalizeSender(it.who, meSet),
          kind: normalizeKind('', cleanText),
          text: cleanText,
          duration: parseDurationSec(0, cleanText),
        };
      });
      messages.sort((a, b) => a.ts - b.ts);
      return {
        title: fileName.replace(/\.[^.]+$/, ''),
        me: '我',
        them: distinct.find((s) => !meSet.has(s)) || '你',
        sourceName: fileName,
        detectedFormat: '微信导出 HTML',
        messages,
      };
    }
  }

  // 2. 通用块级去标签转纯文本，交给微信合并转发 / 多行 / 单行解析器
  const plain = decodeHtmlEntities(
    bodyOnly
      .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6]|hr)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (plain.length < 3) return null;

  const byForward = parseWechatForwardText(plain, fileName);
  if (byForward) return { ...byForward, detectedFormat: '微信导出 HTML' };

  const byQq = parseQqMultilineTxt(plain, fileName);
  if (byQq) return { ...byQq, detectedFormat: '微信导出 HTML' };

  return null;
}

function parseQqMultilineTxt(lines: string[], fileName: string): ParsedChat | null {
  // QQ 电脑端消息管理器官方导出格式：
  // 2026-09-20 22:15:03 昵称(12345678)   或   2026-09-20 22:15:03 昵称<email>
  // 消息正文（可能多行）
  const headerRe = /^(\d{4}[-/]\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}:\d{2})\s+(.+?)(?:\(\d+\)|<[^>]+>)?\s*$/;
  const items: Array<{ ts: number; who: string; text: string }> = [];
  let cur: { ts: number; who: string; lines: string[] } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line && cur) continue;
    if (/^={5,}$/.test(line.trim()) || /^(消息记录|消息分组|消息对象)[:：]/.test(line.trim())) continue;
    const m = line.match(headerRe);
    if (m) {
      if (cur && cur.lines.length) {
        items.push({ ts: cur.ts, who: cur.who, text: cur.lines.join('\n').trim() });
      }
      const ts = parseTimestampSec(m[1]);
      if (ts !== null) {
        cur = { ts, who: m[2].trim(), lines: [] };
      } else {
        cur = null;
      }
    } else if (cur && line.trim()) {
      cur.lines.push(line.trim());
    }
  }
  if (cur && cur.lines.length) {
    items.push({ ts: cur.ts, who: cur.who, text: cur.lines.join('\n').trim() });
  }
  if (items.length < 2) return null;

  const distinct = Array.from(new Set(items.map((x) => x.who)));
  const meSet = new Set(['我', 'me', 'self']);
  if (!distinct.some((s) => meSet.has(s) || meSet.has(s.toLowerCase())) && distinct.length > 0) {
    meSet.add(distinct[0]);
  }
  const messages: ChatMessage[] = items.slice(0, MAX_IMPORT_MESSAGES).map((it) => {
    const cleanText = sanitizeControlChars(it.text);
    return {
      ts: it.ts,
      sender: normalizeSender(it.who, meSet),
      kind: normalizeKind('', cleanText),
      text: cleanText,
      duration: parseDurationSec(0, cleanText),
    };
  });
  messages.sort((a, b) => a.ts - b.ts);
  return {
    title: fileName.replace(/\.[^.]+$/, ''),
    me: '我',
    them: distinct.find((s) => !meSet.has(s)) || '你',
    sourceName: fileName,
    detectedFormat: 'QQ 官方 TXT 导出',
    messages,
  };
}

export function swapChatSenders(chat: ParsedChat): ParsedChat {
  return {
    ...chat,
    messages: chat.messages.map((m) => ({ ...m, sender: m.sender === 'me' ? 'them' : 'me' })),
  };
}

export function parseChatContent(content: string, fileName = 'imported.json'): ParsedChat {
  const trimmed = content.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new Error('内容为空，请拖入聊天文件或粘贴聊天文本');

  // 0. HTML 导出文件（微信本地导出的 .html / .htm 或邮件 HTML）
  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || /^<!doctype\s+html|^<html\b|<div\b[^>]*class=/i.test(trimmed)) {
    const htmlParsed = parseWechatHtml(trimmed, fileName);
    if (htmlParsed) return htmlParsed;
    throw new Error('未能从该 HTML 中识别出聊天记录，请确认是包含时间、发送方与消息正文的聊天导出 HTML 文件。');
  }

  // 1. JSON（chatviz/v1、Telegram 官方 result.json、以及主流本地导出 JSON）
  // 注意：WhatsApp 纯文本可能以 "[2026/09/20, ..." 开头，不能误判为 JSON 数组
  const looksLikeJson =
    trimmed.startsWith('{') || (trimmed.startsWith('[') && !/^\[\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(trimmed));
  if (looksLikeJson) {
    const parsed = JSON.parse(trimmed);
    const list: Record<string, unknown>[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.messages)
        ? parsed.messages
        : Array.isArray(parsed.records)
          ? parsed.records
          : [];
    if (!list.length) {
      throw new Error('JSON 中未找到消息列表（messages），请确认是聊天记录导出文件');
    }

    // 识别 Telegram 官方导出（存在 date_unixtime + from）
    const isTelegram =
      !Array.isArray(parsed) &&
      typeof parsed.type === 'string' &&
      list.some((it) => 'date_unixtime' in it || 'from_id' in it);

    if (isTelegram) {
      const senders = Array.from(new Set(list.map((it) => String(it.from ?? '')).filter(Boolean)));
      const meSet = new Set(['我', 'me', 'self']);
      if (senders.length > 0 && !senders.some((s) => meSet.has(s.toLowerCase()))) {
        meSet.add(senders[0]);
      }
      const messages: ChatMessage[] = [];
      for (const item of list) {
        if (messages.length >= MAX_IMPORT_MESSAGES) break;
        if (item.type !== 'message' && item.type !== undefined) continue;
        const ts = parseTimestampSec(item.date_unixtime ?? item.date);
        if (ts === null) continue;
        const text = sanitizeControlChars(flattenTelegramText(item.text));
        const mediaKind = item.sticker_emoji ? 'sticker' : item.photo ? 'image' : item.media_type === 'voice_message' ? 'voice' : '';
        messages.push({
          ts,
          sender: normalizeSender(item.from, meSet),
          kind: normalizeKind(mediaKind, text),
          text,
          duration: parseDurationSec(item.duration_seconds, text),
        });
      }
      messages.sort((a, b) => a.ts - b.ts);
      if (!messages.length) throw new Error('Telegram JSON 中未能解析出有效消息');
      return {
        title: String(parsed.name || fileName),
        me: '我',
        them: String(parsed.name || '你'),
        sourceName: fileName,
        detectedFormat: 'Telegram 官方 JSON',
        messages,
      };
    }

    const meLabel = typeof parsed.me === 'string' && parsed.me ? parsed.me : '我';
    const themLabel = typeof parsed.them === 'string' && parsed.them ? parsed.them : '你';
    const meSet = new Set([meLabel, '我', 'me', 'self']);
    const messages: ChatMessage[] = [];
    for (const item of list) {
      if (messages.length >= MAX_IMPORT_MESSAGES) break;
      const ts = parseTimestampSec(
        item.ts ?? item.timestamp ?? item.time ?? item.createTime ?? item.CreateTime ?? item.StrTime ?? item.date,
      );
      if (ts === null) continue;
      const text = sanitizeControlChars(String(item.text ?? item.content ?? item.StrContent ?? item.msg ?? ''));
      const senderRaw = item.sender ?? item.is_sender ?? item.IsSender ?? item.isSend ?? item.isSender ?? item.from ?? 'them';
      const kind = normalizeKind(item.kind ?? item.type ?? item.Type ?? item.type_name, text);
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
      detectedFormat: '标准 JSON',
      messages,
    };
  }

  // 2. CSV（自动兼容通用表头 + 常见本地导出工具列名）
  const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? '';
  if (fileName.toLowerCase().endsWith('.csv') || (firstLine.includes(',') && firstLine.split(',').length >= 3 && !/^\d{4}[-/]/.test(firstLine))) {
    const rows = parseCsvRows(trimmed);
    if (rows.length < 2) throw new Error('CSV 至少需要表头行和一条聊天记录');
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const idxOf = (names: string[]) => headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));
    const iTs = idxOf(['strtime', 'createtime', 'timestamp', 'ts', 'time', 'date', '时间', '日期']);
    const iSender = idxOf(['issender', 'is_sender', 'issend', 'sender', 'from', 'nickname', 'remark', '发送方', '发送者', '发件人', '昵称']);
    const iKind = idxOf(['type_name', 'kind', 'type', '类型']);
    const iText = idxOf(['strcontent', 'content', 'text', 'message', 'msg', '内容', '消息']);
    const iDur = idxOf(['duration', 'sec', '时长']);
    if (iTs < 0 || iSender < 0) {
      throw new Error('CSV 缺少必需列：请包含时间列（如 时间/StrTime/timestamp）与发送方列（如 发送方/IsSender/sender）');
    }

    const rawSenders = rows.slice(1, 500).map((r) => (r[iSender] ?? '').trim()).filter(Boolean);
    const distinct = Array.from(new Set(rawSenders));
    const meSet = new Set(['我', 'me', 'self', '1', 'true']);
    if (!distinct.some((s) => meSet.has(s.toLowerCase()) || meSet.has(s)) && distinct.length > 0) {
      meSet.add(distinct[0]);
    }
    const messages: ChatMessage[] = [];
    for (let r = 1; r < rows.length && messages.length < MAX_IMPORT_MESSAGES; r++) {
      const cols = rows[r];
      const ts = parseTimestampSec(cols[iTs]);
      if (ts === null) continue;
      const text = sanitizeControlChars(iText >= 0 ? String(cols[iText] ?? '') : '');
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
      detectedFormat: 'CSV 表格',
      messages,
    };
  }

  // 3. 单行纯文本（支持常见 "2026-05-20 21:00:00 我: 内容" 与 WhatsApp "[2026/05/20, 21:00:00] A: B" / "2026/5/20 21:00 - A: B"）
  const lines = trimmed.split(/\r?\n/);
  const singleLineRe =
    /^\[?(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}[,\s]+\d{1,2}:\d{2}(?::\d{2})?)\]?(?:\s*-\s*|\s+)([^:：\n]{1,32})[:：]\s*(.*)$/;
  const rawItems: Array<{ ts: number; who: string; text: string }> = [];
  for (const ln of lines) {
    const m = ln.trim().match(singleLineRe);
    if (!m) continue;
    const ts = parseTimestampSec(m[1]);
    if (ts === null) continue;
    rawItems.push({ ts, who: m[2].trim(), text: sanitizeControlChars(m[3].trim()) });
  }
  if (rawItems.length >= 2) {
    const distinct = Array.from(new Set(rawItems.map((x) => x.who)));
    const meSet = new Set(['我', 'me', 'self']);
    if (!distinct.some((s) => meSet.has(s) || meSet.has(s.toLowerCase())) && distinct.length > 0) {
      meSet.add(distinct[0]);
    }
    const messages: ChatMessage[] = rawItems.slice(0, MAX_IMPORT_MESSAGES).map((it) => ({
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
      them: distinct.find((s) => !meSet.has(s)) || '你',
      sourceName: fileName,
      detectedFormat: '纯文本聊天记录',
      messages,
    };
  }

  // 4. QQ 官方多行 TXT 导出
  const qqParsed = parseQqMultilineTxt(lines, fileName);
  if (qqParsed) return qqParsed;

  // 5. 微信合并转发邮件 / 复制文本格式
  const wxParsed = parseWechatForwardText(lines, fileName);
  if (wxParsed) return wxParsed;

  throw new Error(
    '暂未识别出聊天记录格式。请点击「3 分钟导入教程」查看微信合并转发 / 本地导出 HTML、CSV、JSON / QQ TXT 的导入方式，或下载标准 CSV 模板参考。',
  );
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
  const togetherDay = 52;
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
    detectedFormat: '内置示例',
    messages,
  };
}

/**
 * 合并多段 / 多份聊天记录（用于微信合并转发分批粘贴拼接，或一次拖入多个导出文件）。
 * - 若新批次的 me/them 与主批次刚好对调，自动对齐发送方，避免中途你我反掉；
 * - 按 时间戳 + 发送方 + 类型 + 正文 + 时长 去重，防止前后两段重叠转发的消息被重复统计；
 * - 按时间正序重排。
 */
export function mergeParsedChats(
  base: ParsedChat,
  incoming: ParsedChat,
  batchCount = 2,
): { merged: ParsedChat; added: number; deduped: number } {
  let shouldSwap = incoming.me === base.them && incoming.them === base.me;
  if (!shouldSwap) {
    // 若名称未知但有重叠消息（同一时间戳+正文，发送方刚好相反），自动识别并翻转对齐
    const baseByTsText = new Map<string, Sender>();
    for (const m of base.messages) {
      if (m.text) baseByTsText.set(`${m.ts}|${m.text}`, m.sender);
    }
    let sameSide = 0;
    let oppSide = 0;
    for (const m of incoming.messages) {
      if (!m.text) continue;
      const hit = baseByTsText.get(`${m.ts}|${m.text}`);
      if (hit) {
        if (hit === m.sender) sameSide++;
        else oppSide++;
      }
    }
    if (oppSide > sameSide) shouldSwap = true;
  }
  const alignedIncoming = shouldSwap ? swapChatSenders(incoming) : incoming;

  const seen = new Set<string>();
  const keyOf = (m: ChatMessage) => `${m.ts}|${m.sender}|${m.kind}|${m.text}|${m.duration}`;

  const all: ChatMessage[] = [];
  for (const m of base.messages) {
    const k = keyOf(m);
    if (!seen.has(k)) {
      seen.add(k);
      all.push(m);
    }
  }

  let added = 0;
  let deduped = 0;
  for (const m of alignedIncoming.messages) {
    const k = keyOf(m);
    if (seen.has(k)) {
      deduped++;
    } else {
      seen.add(k);
      all.push(m);
      added++;
    }
  }

  all.sort((a, b) => a.ts - b.ts);
  const capped = all.slice(0, MAX_IMPORT_MESSAGES);

  return {
    merged: {
      title: base.title || incoming.title,
      me: base.me,
      them: base.them,
      sourceName: `已拼入 ${batchCount} 份聊天记录`,
      detectedFormat: deduped > 0 ? `多段拼接（自动去重 ${deduped} 条）` : '多段拼接',
      messages: capped,
    },
    added,
    deduped,
  };
}
