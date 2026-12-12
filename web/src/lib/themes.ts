/**
 * ChatViz 5 套编辑部主题配色（与 Python 端保持一致，并新增 2026 跨年限定「鎏金绯红」）。
 */

export type ThemeKey = '樱粉' | '青墨' | '暖茶' | '靛蓝' | '鎏金绯红';

export interface ThemePalette {
  key: ThemeKey;
  subtitle: string;
  isLimited?: boolean;
  accent: string;
  accentMid: string;
  accentLight: string;
  accentPale: string;
  me: string;
  meLight: string;
  mePale: string;
  highlight: string;
  ink: string;
  muted: string;
  faint: string;
  rule: string;
  paper: string;
  blank: string;
  other: string;
  nickColors: string[];
  heatmap: string[];
  names: { them: string; me: string; highlight: string };
}

export const THEMES: Record<ThemeKey, ThemePalette> = {
  樱粉: {
    key: '樱粉',
    subtitle: '情侣默认 · 柔粉浅宣',
    accent: '#D9647C',
    accentMid: '#E89AAE',
    accentLight: '#F3C9D3',
    accentPale: '#FBE9ED',
    me: '#5B8FD9',
    meLight: '#C7DBF5',
    mePale: '#E9F1FC',
    highlight: '#E39B3D',
    ink: '#333333',
    muted: '#8F8B86',
    faint: '#CFCFCF',
    rule: '#E4E1DC',
    paper: '#FDFCFB',
    blank: '#F1EFEC',
    other: '#D9D6D1',
    nickColors: ['#D9647C', '#5B8FD9', '#E39B3D', '#B49BD8', '#9FC7A2', '#8FB0E8'],
    heatmap: ['#FBE9ED', '#F2B3C2', '#E27C96', '#C5446B', '#8C1C42'],
    names: { them: '粉色', me: '蓝色', highlight: '橙色' },
  },
  青墨: {
    key: '青墨',
    subtitle: '朋友默认 · 素笺竹青',
    accent: '#3E8C7D',
    accentMid: '#74B4A7',
    accentLight: '#BCDCD4',
    accentPale: '#E8F3F0',
    me: '#4B6E99',
    meLight: '#BDD0E6',
    mePale: '#EAF0F7',
    highlight: '#D4883A',
    ink: '#2B3030',
    muted: '#878E8C',
    faint: '#C9CECC',
    rule: '#E3E1DA',
    paper: '#FCFAF6',
    blank: '#EFECE6',
    other: '#D5D3CC',
    nickColors: ['#3E8C7D', '#4B6E99', '#D4883A', '#8B7BB8', '#7AA874', '#7C9BBF'],
    heatmap: ['#E8F3F0', '#B5DBD2', '#6EB3A5', '#3C8879', '#1E564C'],
    names: { them: '青色', me: '蓝色', highlight: '橙色' },
  },
  暖茶: {
    key: '暖茶',
    subtitle: '家人默认 · 温润陶橘',
    accent: '#C96F4B',
    accentMid: '#DF9D81',
    accentLight: '#F0CBB9',
    accentPale: '#FAF0EB',
    me: '#5E7EA3',
    meLight: '#C2D2E4',
    mePale: '#EDF2F8',
    highlight: '#B64E38',
    ink: '#362D27',
    muted: '#91847B',
    faint: '#D1C7BF',
    rule: '#E7DFD6',
    paper: '#FDFBF7',
    blank: '#F3EEE7',
    other: '#DBD3CA',
    nickColors: ['#C96F4B', '#5E7EA3', '#B64E38', '#9B86B8', '#88A882', '#D69E54'],
    heatmap: ['#FAF0EB', '#F0C9B5', '#DC9673', '#BE643F', '#87381B'],
    names: { them: '暖橘色', me: '蓝灰色', highlight: '赤红色' },
  },
  靛蓝: {
    key: '靛蓝',
    subtitle: '同事默认 · 清爽钢靛',
    accent: '#4C6B9E',
    accentMid: '#829CC7',
    accentLight: '#C2D1EA',
    accentPale: '#EDF2FA',
    me: '#2F8583',
    meLight: '#B3D9D7',
    mePale: '#E8F5F4',
    highlight: '#D9822B',
    ink: '#272E3B',
    muted: '#848C9C',
    faint: '#C8CED9',
    rule: '#E2E6EE',
    paper: '#FCFCFD',
    blank: '#F0F2F6',
    other: '#D4D8E1',
    nickColors: ['#4C6B9E', '#2F8583', '#D9822B', '#8879B8', '#6C9E7D', '#7899C8'],
    heatmap: ['#EDF2FA', '#C4D4EE', '#87A3D3', '#4F71AB', '#284475'],
    names: { them: '靛蓝色', me: '青绿色', highlight: '橙色' },
  },
  鎏金绯红: {
    key: '鎏金绯红',
    subtitle: '2026 跨年限定 · 绯红烫金',
    isLimited: true,
    accent: '#B53844',
    accentMid: '#D4747E',
    accentLight: '#EBC2C6',
    accentPale: '#FAECEE',
    me: '#3C5A78',
    meLight: '#B6C9DC',
    mePale: '#EBF1F7',
    highlight: '#C59234',
    ink: '#2E2320',
    muted: '#8F7F78',
    faint: '#D6CBC5',
    rule: '#E8DFD6',
    paper: '#FDF9F2',
    blank: '#F4EDE3',
    other: '#DDD4C9',
    nickColors: ['#B53844', '#C59234', '#3C5A78', '#8F6A9E', '#6B997C', '#D18252'],
    heatmap: ['#FAECEE', '#F0BDC2', '#DC7E87', '#BD4652', '#7E1A24'],
    names: { them: '绯红色', me: '深蓝色', highlight: '鎏金色' },
  },
};

export const THEME_LIST: readonly ThemeKey[] = ['樱粉', '青墨', '暖茶', '靛蓝', '鎏金绯红'];

export const RELATION_DEFAULT_THEME: Record<string, ThemeKey> = {
  情侣: '樱粉',
  朋友: '青墨',
  家人: '暖茶',
  同事: '靛蓝',
  自定义: '青墨',
};

export function defaultThemeForRelation(relationKey: string): ThemeKey {
  return RELATION_DEFAULT_THEME[relationKey] ?? '樱粉';
}

export function lerpHeatmap(stops: readonly string[], ratio: number): string {
  const r = Math.max(0, Math.min(1, ratio));
  const idx = r * (stops.length - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(i0 + 1, stops.length - 1);
  const f = idx - i0;
  const parse = (h: string) => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
  const a = parse(stops[i0]);
  const b = parse(stops[i1]);
  const ch = [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f));
  return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
}
