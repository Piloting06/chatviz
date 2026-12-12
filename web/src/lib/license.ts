/**
 * ChatViz 浏览器端 100% 离线卡密验真与 3 档服务精准权益引擎（ECDSA P-256）。
 *
 * 极简 3 档服务（买了哪一档，就精准解锁哪一档，支持后续补高档位卡密无缝升级）：
 *  1. LITE（¥9.9） 轻享纪念版：1080px 无水印高清长图 + 朋友圈 6 张脱敏卡片
 *  2. PRO （¥19.9）完整工作室版：含轻享版 + 全 5 套配色 + 单文件离线交互 HTML + 分节单卡 + 去页脚水印
 *  3. GIFT（¥29.9）跨年典藏礼盒版：含完整版 + 2026 印刷级 A5 纪念册 + 9:16 竖屏封面 + 自定义事件与反差文案
 */

export const PUBLIC_SPKI_B64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE0SUG2oOWwqlnnow3X50McalVjSDgClbrGt+OZNgRfPoWYMSXxeyZsgt03sMqRSPJWNg1jt3KMcTJfXzi9WoTpw==';

export type EntitlementKey =
  | 'hd_poster'
  | 'moments_6'
  | 'all_themes'
  | 'interactive_html'
  | 'section_cards'
  | 'custom_cta'
  | 'keepsake_pdf'
  | 'vertical_cover'
  | 'custom_story';

export type SkuCode = 'LITE' | 'PRO' | 'GIFT';

export interface SkuSpec {
  id: number;
  code: SkuCode;
  name: string;
  badge: string;
  price: string;
  tagline: string;
  summary: string;
  mask: number;
  highlights: string[];
}

export const BIT_MAP: Record<EntitlementKey, { bit: number; minSku: SkuCode }> = {
  hd_poster: { bit: 1 << 0, minSku: 'LITE' },
  moments_6: { bit: 1 << 1, minSku: 'LITE' },
  all_themes: { bit: 1 << 2, minSku: 'PRO' },
  interactive_html: { bit: 1 << 3, minSku: 'PRO' },
  section_cards: { bit: 1 << 4, minSku: 'PRO' },
  custom_cta: { bit: 1 << 5, minSku: 'PRO' },
  keepsake_pdf: { bit: 1 << 6, minSku: 'GIFT' },
  vertical_cover: { bit: 1 << 7, minSku: 'GIFT' },
  custom_story: { bit: 1 << 8, minSku: 'GIFT' },
};

const LITE_MASK = BIT_MAP.hd_poster.bit | BIT_MAP.moments_6.bit;
const PRO_MASK =
  LITE_MASK | BIT_MAP.all_themes.bit | BIT_MAP.interactive_html.bit | BIT_MAP.section_cards.bit | BIT_MAP.custom_cta.bit;
const GIFT_MASK =
  PRO_MASK | BIT_MAP.keepsake_pdf.bit | BIT_MAP.vertical_cover.bit | BIT_MAP.custom_story.bit;

export const SKUS: Record<SkuCode, SkuSpec> = {
  LITE: {
    id: 1,
    code: 'LITE',
    name: '轻享纪念版',
    badge: '入门优选',
    price: '¥9.9',
    tagline: '适合发一次朋友圈 + 自己存一份高清长图',
    summary: '1080px 无水印高清竖版长图 + 朋友圈 / 小红书 6 张自动打码卡片（ZIP 一键打包）+ 关系默认配色',
    mask: LITE_MASK,
    highlights: [
      '1080px 无水印高清竖版长图',
      '朋友圈 / 小红书 6 张自动打码卡片（4:5 免裁切）',
      '全关系适配（情侣 / 朋友 / 家人 / 同事）',
    ],
  },
  PRO: {
    id: 2,
    code: 'PRO',
    name: '完整工作室版',
    badge: '最受欢迎',
    price: '¥19.9',
    tagline: '送对象/闺蜜的互动网页报告 + 全套配色与单卡',
    summary: '含轻享版全部 + 单文件离线交互式 HTML 报告 + 全 5 套编辑部配色（含跨年限定鎏金绯红）+ 全部分节单卡打包 + 自定义/隐藏页脚',
    mask: PRO_MASK,
    highlights: [
      '包含「轻享纪念版」全部服务',
      '单文件离线交互式 HTML 报告（发给对方断网也能互动）',
      '全 5 套编辑部配色（含 2026 跨年限定鎏金绯红）',
      '全部 10+ 张分节单卡打包 + 自定义或隐藏页脚',
    ],
  },
  GIFT: {
    id: 3,
    code: 'GIFT',
    name: '跨年典藏礼盒版',
    badge: '送礼天花板',
    price: '¥29.9',
    tagline: '线上惊艳 + 线下可打印装订成实体纪念册',
    summary: '含完整版全部 + 2026 印刷级 A5 纪念册 PDF 排版 + 9:16 小红书/抖音竖屏高清封面卡 + 自定义大事件标注与反差文案编辑',
    mask: GIFT_MASK,
    highlights: [
      '包含「完整工作室版」全部服务',
      '2026 印刷级 A5 纪念册 PDF 排版（适合打印装订送礼）',
      '9:16 小红书 / 抖音竖屏高清封面卡（1080×1920）',
      '自定义大事件标注 + 开头反差文案自由编辑',
    ],
  },
};

export const SKU_LIST: readonly SkuSpec[] = [SKUS.LITE, SKUS.PRO, SKUS.GIFT];

const SKU_BY_ID: Record<number, SkuSpec> = Object.fromEntries(SKU_LIST.map((s) => [s.id, s]));

export interface VerifiedLicense {
  key: string;
  sku: SkuCode;
  skuName: string;
  mask: number;
  serial: number;
  ym: number;
  redeemedAt: string;
}

export interface WalletState {
  licenses: VerifiedLicense[];
  mask: number;
}

const STORAGE_KEY = 'chatviz.studio.wallet.v1';

function decodeBase64(b64: string): Uint8Array {
  const std = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = std + '='.repeat((4 - (std.length % 4)) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

let cachedPubKey: CryptoKey | null = null;

async function getPublicKey(): Promise<CryptoKey> {
  if (cachedPubKey) return cachedPubKey;
  const der = decodeBase64(PUBLIC_SPKI_B64);
  const spki = der.buffer.slice(der.byteOffset, der.byteOffset + der.byteLength) as ArrayBuffer;
  cachedPubKey = await globalThis.crypto.subtle.importKey(
    'spki',
    spki,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  return cachedPubKey;
}

export async function verifyLicenseKey(rawKey: string): Promise<VerifiedLicense> {
  const cleaned = rawKey.trim().replace(/\s+/g, '');
  const parts = cleaned.split('-');
  if (parts.length < 3 || parts[0].toUpperCase() !== 'CV26') {
    throw new Error('卡密格式不对，请完整粘贴以 CV26- 开头的卡密');
  }
  const token = parts.slice(2).join('-');
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(token);
  } catch {
    throw new Error('卡密编码已损坏，请核对是否漏复制了字符');
  }
  if (bytes.length !== 74) {
    throw new Error('卡密长度不匹配，请确认复制完整');
  }
  const payload = bytes.slice(0, 10);
  const sig = bytes.slice(10, 74);
  const pub = await getPublicKey();
  const ok = await globalThis.crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pub,
    sig,
    payload,
  );
  if (!ok) {
    throw new Error('卡密校验未通过：可能是输错字符或非官方签发的无效卡密');
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const version = view.getUint8(0);
  if (version !== 1) {
    throw new Error(`不支持的卡密版本（v${version}）`);
  }
  const skuId = view.getUint8(1);
  const mask = view.getUint16(2, false);
  const serial = view.getUint32(4, false);
  const ym = view.getUint16(8, false);
  const spec = SKU_BY_ID[skuId];
  return {
    key: cleaned,
    sku: spec ? spec.code : 'PRO',
    skuName: spec ? spec.name : '完整工作室版',
    mask,
    serial,
    ym,
    redeemedAt: new Date().toISOString(),
  };
}

export function computeWalletMask(licenses: readonly VerifiedLicense[]): number {
  return licenses.reduce((acc, item) => acc | item.mask, 0);
}

export function hasEntitlement(wallet: WalletState, key: EntitlementKey): boolean {
  const bit = BIT_MAP[key].bit;
  return (wallet.mask & bit) === bit;
}

export function hasSku(wallet: WalletState, code: SkuCode): boolean {
  const mask = SKUS[code].mask;
  return (wallet.mask & mask) === mask;
}

export function unlockedSkuCount(wallet: WalletState): number {
  return SKU_LIST.filter((s) => hasSku(wallet, s.code)).length;
}

export function highestTierLabel(wallet: WalletState): string {
  if (hasSku(wallet, 'GIFT')) return '跨年典藏礼盒版（已全解锁）';
  if (hasSku(wallet, 'PRO')) return '完整工作室版';
  if (hasSku(wallet, 'LITE')) return '轻享纪念版';
  return '免费在线预览版';
}

export function loadWallet(): WalletState {
  if (typeof window === 'undefined') return { licenses: [], mask: 0 };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { licenses: [], mask: 0 };
    const parsed = JSON.parse(raw) as { licenses?: VerifiedLicense[] };
    const licenses = Array.isArray(parsed.licenses) ? parsed.licenses : [];
    return { licenses, mask: computeWalletMask(licenses) };
  } catch {
    return { licenses: [], mask: 0 };
  }
}

export function saveWallet(wallet: WalletState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ licenses: wallet.licenses }));
  } catch {
    // 隐私模式下忽略存储异常
  }
}

export async function redeemIntoWallet(wallet: WalletState, rawKey: string): Promise<{
  wallet: WalletState;
  verified: VerifiedLicense;
  isDuplicate: boolean;
}> {
  const verified = await verifyLicenseKey(rawKey);
  const exists = wallet.licenses.some((l) => l.serial === verified.serial && l.sku === verified.sku);
  const licenses = exists ? wallet.licenses : [...wallet.licenses, verified];
  const next: WalletState = { licenses, mask: computeWalletMask(licenses) };
  saveWallet(next);
  return { wallet: next, verified, isDuplicate: exists };
}

export function clearWallet(): WalletState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return { licenses: [], mask: 0 };
}
