/**
 * ChatViz 浏览器端 100% 离线卡密验真与精准权益映射引擎（ECDSA P-256）。
 *
 * 原则：买了什么服务，就精准解锁什么服务。
 * - 公钥内嵌前端，验真全程在浏览器 Web Crypto API 本地完成，断网亦可毫秒级验证；
 * - 私钥仅保存在作者本机，前端无法伪造任何高阶档位或单项权益；
 * - 支持多张卡密叠加（例如先买 LITE 轻享版，后续加购 ADD_HTML 或升级 PRO，系统自动合并权益并集）。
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

export interface EntitlementSpec {
  key: EntitlementKey;
  bit: number;
  name: string;
  shortDesc: string;
  minSku: SkuCode;
}

export type SkuCode = 'LITE' | 'PRO' | 'GIFT' | 'ADD_HTML' | 'ADD_THEMES' | 'ADD_GIFT';

export interface SkuSpec {
  id: number;
  code: SkuCode;
  name: string;
  badge: string;
  price: string;
  tagline: string;
  mask: number;
  isAddon: boolean;
  highlights: string[];
}

export const ENTITLEMENTS: readonly EntitlementSpec[] = [
  {
    key: 'hd_poster',
    bit: 1 << 0,
    name: '1080px 无水印高清长图',
    shortDesc: '导出手机原图直读的 1080px 竖版叙事长图，彻底去除预览水印',
    minSku: 'LITE',
  },
  {
    key: 'moments_6',
    bit: 1 << 1,
    name: '朋友圈 / 小红书 6 张脱敏卡片',
    shortDesc: '4:5 免裁切（1080×1350）自动打码 + 只写到月，支持单张或 ZIP 一键打包',
    minSku: 'LITE',
  },
  {
    key: 'all_themes',
    bit: 1 << 2,
    name: '全 5 套编辑部配色（含 2026 跨年限定）',
    shortDesc: '自由切换樱粉、青墨、暖茶、靛蓝与 2026 跨年限定「鎏金绯红」',
    minSku: 'PRO',
  },
  {
    key: 'interactive_html',
    bit: 1 << 3,
    name: '单文件离线交互式 HTML 报告',
    shortDesc: '发给对方断网双击即开，支持实时切主题、悬停看每日/每小时精确明细',
    minSku: 'PRO',
  },
  {
    key: 'section_cards',
    bit: 1 << 4,
    name: '全部 10+ 张分节单卡打包下载',
    shortDesc: '每一节独立成图，方便挑最扎心的几张单独发朋友圈或私聊',
    minSku: 'PRO',
  },
  {
    key: 'custom_cta',
    bit: 1 << 5,
    name: '自定义 / 隐藏页脚水印与精细脱敏',
    shortDesc: '可完全隐藏或改写卡片页脚文案，自由追加必打码词与精确日期开关',
    minSku: 'PRO',
  },
  {
    key: 'keepsake_pdf',
    bit: 1 << 6,
    name: '2026 跨年纪念册印刷级 PDF 排版',
    shortDesc: '专为实体打印/折页明信片优化的 A5 纪念册排版视图，一键打印装订送礼',
    minSku: 'GIFT',
  },
  {
    key: 'vertical_cover',
    bit: 1 << 7,
    name: '9:16 小红书 / 抖音竖屏封面卡',
    shortDesc: '1080×1920 竖屏故事/封面高清卡，自带反差大字与杂志留白',
    minSku: 'GIFT',
  },
  {
    key: 'custom_story',
    bit: 1 << 8,
    name: '自定义大事件标注与反差文案编辑',
    shortDesc: '在日历与时间轴标出旅行/告白等重要日子，亲手改写开头反差金句',
    minSku: 'GIFT',
  },
] as const;

export const ENTITLEMENT_MAP: Record<EntitlementKey, EntitlementSpec> = Object.fromEntries(
  ENTITLEMENTS.map((e) => [e.key, e]),
) as Record<EntitlementKey, EntitlementSpec>;

const BIT_HD_POSTER = 1 << 0;
const BIT_MOMENTS_6 = 1 << 1;
const BIT_ALL_THEMES = 1 << 2;
const BIT_INTERACTIVE_HTML = 1 << 3;
const BIT_SECTION_CARDS = 1 << 4;
const BIT_CUSTOM_CTA = 1 << 5;
const BIT_KEEPSAKE_PDF = 1 << 6;
const BIT_VERTICAL_COVER = 1 << 7;
const BIT_CUSTOM_STORY = 1 << 8;

const LITE_MASK = BIT_HD_POSTER | BIT_MOMENTS_6;
const PRO_MASK = LITE_MASK | BIT_ALL_THEMES | BIT_INTERACTIVE_HTML | BIT_SECTION_CARDS | BIT_CUSTOM_CTA;
const GIFT_MASK = PRO_MASK | BIT_KEEPSAKE_PDF | BIT_VERTICAL_COVER | BIT_CUSTOM_STORY;

export const SKUS: Record<SkuCode, SkuSpec> = {
  LITE: {
    id: 1,
    code: 'LITE',
    name: '轻享纪念版',
    badge: '入门优选',
    price: '¥9.9',
    tagline: '适合发一次朋友圈 + 自己存一份高清长图',
    mask: LITE_MASK,
    isAddon: false,
    highlights: [
      '1080px 无水印高清竖版长图',
      '朋友圈 / 小红书 6 张自动打码卡片（ZIP 打包）',
      '全关系叙事 + 对应关系默认配色',
    ],
  },
  PRO: {
    id: 2,
    code: 'PRO',
    name: '完整工作室版',
    badge: '最受欢迎',
    price: '¥19.9',
    tagline: '无限次给对象、闺蜜、爸妈、同事都能做，含交互网页报告',
    mask: PRO_MASK,
    isAddon: false,
    highlights: [
      '包含轻享纪念版全部权益',
      '全 5 套编辑部主题（含 2026 跨年限定鎏金绯红）',
      '单文件离线交互式 HTML 报告（发给对方直接点开互动）',
      '全部 10+ 张分节单卡打包 + 自由隐藏/改写页脚',
    ],
  },
  GIFT: {
    id: 3,
    code: 'GIFT',
    name: '跨年典藏礼盒版',
    badge: '送礼天花板',
    price: '¥29.9',
    tagline: '线上惊艳 + 线下可打印装订成实体纪念册',
    mask: GIFT_MASK,
    isAddon: false,
    highlights: [
      '包含完整工作室版全部权益',
      '2026 跨年纪念册 A5 印刷级 PDF 排版视图',
      '9:16 小红书 / 抖音竖屏高清封面卡',
      '自定义大事件标注 + 开头反差文案自由编辑',
    ],
  },
  ADD_HTML: {
    id: 11,
    code: 'ADD_HTML',
    name: '单项加购 · 离线交互 HTML',
    badge: '单项包',
    price: '¥9.9',
    tagline: '已买轻享版？单独补购离线交互网页报告导出',
    mask: BIT_INTERACTIVE_HTML,
    isAddon: true,
    highlights: ['单文件离线交互式 HTML 报告导出'],
  },
  ADD_THEMES: {
    id: 12,
    code: 'ADD_THEMES',
    name: '单项加购 · 全主题 + 去页脚',
    badge: '单项包',
    price: '¥6.9',
    tagline: '单独解锁全 5 套主题配色与自定义/隐藏页脚',
    mask: BIT_ALL_THEMES | BIT_CUSTOM_CTA,
    isAddon: true,
    highlights: ['全 5 套编辑部配色（含跨年限定）', '自定义 / 隐藏页脚与精细打码'],
  },
  ADD_GIFT: {
    id: 13,
    code: 'ADD_GIFT',
    name: '单项加购 · 礼盒印刷 + 9:16 封面',
    badge: '升级包',
    price: '¥12.9',
    tagline: '已买完整版？补差价直升跨年典藏礼盒全功能',
    mask: BIT_KEEPSAKE_PDF | BIT_VERTICAL_COVER | BIT_CUSTOM_STORY,
    isAddon: true,
    highlights: ['2026 跨年纪念册印刷级 PDF 排版', '9:16 竖屏高清封面卡', '自定义大事件与反差文案'],
  },
};

const SKU_BY_ID: Record<number, SkuSpec> = Object.fromEntries(
  Object.values(SKUS).map((s) => [s.id, s]),
);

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
    skuName: spec ? spec.name : '定制权益包',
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
  const spec = ENTITLEMENT_MAP[key];
  return (wallet.mask & spec.bit) === spec.bit;
}

export function listUnlockedEntitlements(wallet: WalletState): EntitlementSpec[] {
  return ENTITLEMENTS.filter((e) => hasEntitlement(wallet, e.key));
}

export function highestTierLabel(wallet: WalletState): string {
  if ((wallet.mask & GIFT_MASK) === GIFT_MASK) return '跨年典藏礼盒版（全权益已解锁）';
  if ((wallet.mask & PRO_MASK) === PRO_MASK) return '完整工作室版';
  if ((wallet.mask & LITE_MASK) === LITE_MASK) return '轻享纪念版';
  if (wallet.mask > 0) return `已解锁 ${listUnlockedEntitlements(wallet).length} 项单项服务`;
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
    // 隐私无痕模式下忽略存储异常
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
