import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildReport, type ReportModel, type StoryConfig } from './lib/analytics';
import {
  canvasToPngBytes,
  downloadBytes,
  renderLongPosterCanvas,
  renderMomentsCardCanvas,
  renderVerticalCoverCanvas,
} from './lib/canvasExport';
import { buildKeepsakeBookletHtml, buildStandaloneInteractiveHtml } from './lib/htmlExport';
import {
  clearWallet,
  hasEntitlement,
  hasSku,
  highestTierLabel,
  loadWallet,
  redeemIntoWallet,
  SKU_LIST,
  unlockedSkuCount,
  type EntitlementKey,
  type WalletState,
} from './lib/license';
import {
  makeSampleChat,
  MAX_IMPORT_BYTES,
  parseChatContent,
  SAMPLE_CSV_TEMPLATE,
  swapChatSenders,
  type ParsedChat,
} from './lib/parser';
import { defaultThemeForRelation, THEME_LIST, THEMES, type ThemeKey } from './lib/themes';
import { buildZip } from './lib/zip';
import { EntitlementModal } from './components/EntitlementModal';
import { GuideView } from './components/GuideView';
import { ReportPreview } from './components/ReportPreview';

const splitWords = (raw: string) =>
  raw
    .split(/[,，、;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const parseCustomEvents = (raw: string): Array<{ date: string; label: string }> =>
  raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(\d{4}-\d{2}-\d{2})[\s,，:：]+(.+)$/);
      return m ? { date: m[1], label: m[2].trim() } : null;
    })
    .filter((x): x is { date: string; label: string } => Boolean(x));

const SAMPLE_PASTE_TEXT = [
  '————— 2026年9月20日 —————',
  '我 08:10',
  '早安呀，醒了吗',
  '你 08:10',
  '刚睁眼哈哈哈',
  '我 22:30',
  '晚安早点睡',
  '你 23:25',
  '我还没睡着，在想明天吃什么',
  '我 23:25',
  '哈哈我也没睡，去吃火锅吧',
  '————— 2026年9月21日 —————',
  '你 09:00',
  '起床啦小土豆',
  '我 21:15',
  '通话时长 45:20',
].join('\n');

export const App: React.FC = () => {
  const [wallet, setWallet] = useState<WalletState>(() => loadWallet());
  const [modalOpen, setModalOpen] = useState(false);
  const [highlightFeature, setHighlightFeature] = useState<EntitlementKey | null>(null);
  const [tab, setTab] = useState<'poster' | 'moments' | 'guide' | 'entitlements'>('poster');
  const [importMode, setImportMode] = useState<'file' | 'paste'>('file');
  const [pasteText, setPasteText] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [momentsPreviews, setMomentsPreviews] = useState<string[]>([]);
  const [savePreview, setSavePreview] = useState<{ title: string; filename: string; dataUrl: string; bytes: Uint8Array } | null>(null);
  const [inAppBannerDismissed, setInAppBannerDismissed] = useState(false);

  const isInAppBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /MicroMessenger|XiaoHongShu|xhs|QQ\/|Weibo/i.test(navigator.userAgent);
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // 数据与表单状态
  const [chat, setChat] = useState<ParsedChat>(() => makeSampleChat('情侣', 125, 7));
  const [relation, setRelation] = useState('情侣');
  const [themeChoice, setThemeChoice] = useState<ThemeKey | ''>('');
  const [them, setThem] = useState('');
  const [together, setTogether] = useState('2026-09-22');
  const [title, setTitle] = useState('');
  const [annual2026, setAnnual2026] = useState(false);
  const [nicknamesRaw, setNicknamesRaw] = useState('小土豆，小可爱');
  const [catchRaw, setCatchRaw] = useState('嘿嘿，离谱，嗯呢');
  const [shiftRaw, setShiftRaw] = useState('宝宝，爱你，小土豆，笨蛋');
  const [maskRaw, setMaskRaw] = useState('');
  const [shareMode, setShareMode] = useState(false);
  const [hideDates, setHideDates] = useState(false);
  const [cta, setCta] = useState('');
  const [hideCta, setHideCta] = useState(false);
  const [customEventsRaw, setCustomEventsRaw] = useState('');
  const [customHooksRaw, setCustomHooksRaw] = useState('');

  const canAllThemes = hasEntitlement(wallet, 'all_themes');
  const canCustomCta = hasEntitlement(wallet, 'custom_cta');
  const canCustomStory = hasEntitlement(wallet, 'custom_story');
  const canLite = hasEntitlement(wallet, 'hd_poster');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  };

  const openUnlock = (feature: EntitlementKey | null = null) => {
    setHighlightFeature(feature);
    setModalOpen(true);
  };

  const storyConfig: StoryConfig = useMemo(
    () => ({
      relation,
      theme: themeChoice,
      them,
      title,
      together,
      eventLabel: '',
      nicknames: splitWords(nicknamesRaw),
      catchphrases: splitWords(catchRaw),
      shiftWords: splitWords(shiftRaw),
      mask: splitWords(maskRaw),
      customHooks: canCustomStory ? customHooksRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [],
      customEvents: canCustomStory ? parseCustomEvents(customEventsRaw) : [],
      cta: canCustomCta ? cta : '',
      hideCta: canCustomCta ? hideCta : false,
      shareMode,
      hideDates,
      annual2026,
    }),
    [
      relation, themeChoice, them, title, together, nicknamesRaw, catchRaw, shiftRaw,
      maskRaw, canCustomStory, customHooksRaw, customEventsRaw, canCustomCta, cta, hideCta,
      shareMode, hideDates, annual2026,
    ],
  );

  const report: ReportModel = useMemo(() => buildReport(chat, storyConfig), [chat, storyConfig]);

  useEffect(() => {
    const t = report.meta.palette;
    const s = document.documentElement.style;
    s.setProperty('--accent', t.accent);
    s.setProperty('--accent-mid', t.accentMid);
    s.setProperty('--accent-light', t.accentLight);
    s.setProperty('--accent-pale', t.accentPale);
    s.setProperty('--me', t.me);
    s.setProperty('--me-pale', t.mePale);
    s.setProperty('--highlight', t.highlight);
    s.setProperty('--ink', t.ink);
    s.setProperty('--muted', t.muted);
    s.setProperty('--rule', t.rule);
    s.setProperty('--paper', t.paper);
    s.setProperty('--blank', t.blank);
  }, [report.meta.palette]);

  const activeThemeEntitled = useMemo(() => {
    const k = report.meta.themeKey;
    if (k === '樱粉') return true;
    if (canAllThemes) return true;
    if (canLite && k === defaultThemeForRelation(report.meta.relation)) return true;
    return false;
  }, [report.meta.themeKey, report.meta.relation, canAllThemes, canLite]);

  const momentsReport: ReportModel = useMemo(
    () =>
      buildReport(chat, {
        ...storyConfig,
        shareMode: true,
        hideDates: canCustomCta ? storyConfig.hideDates : true,
      }),
    [chat, storyConfig, canCustomCta],
  );

  useEffect(() => {
    if (tab !== 'moments') return;
    const urls: string[] = [];
    const total = momentsReport.momentsOrder.length + 1;
    for (let i = 0; i < total; i++) {
      const c = renderMomentsCardCanvas(momentsReport, i);
      urls.push(c.toDataURL('image/png'));
    }
    setMomentsPreviews(urls);
  }, [tab, momentsReport]);

  const handleFile = async (file: File) => {
    if (file.size > MAX_IMPORT_BYTES) {
      showToast('文件超过 80MB 上限，建议按年份拆分或取消媒体字段后再导入');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseChatContent(text, file.name);
      setChat(parsed);
      setTogether('');
      if (tab === 'guide') setTab('poster');
      showToast(`本机解析完成（${parsed.detectedFormat || '自动识别'}）：${parsed.messages.length.toLocaleString()} 条消息`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '解析文件失败');
    }
  };

  const handlePasteParse = () => {
    try {
      const parsed = parseChatContent(pasteText, '粘贴的聊天文本.txt');
      setChat(parsed);
      setTogether('');
      if (tab === 'guide') setTab('poster');
      showToast(`已从粘贴文本解析出 ${parsed.messages.length.toLocaleString()} 条消息（零上传）`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '粘贴文本格式未能识别，可点右侧「填入示例」参考');
    }
  };

  const downloadCsvTemplate = () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const body = new TextEncoder().encode(SAMPLE_CSV_TEMPLATE);
    const merged = new Uint8Array(bom.length + body.length);
    merged.set(bom, 0);
    merged.set(body, bom.length);
    downloadBytes(merged, 'chatviz-标准导入模板.csv', 'text/csv;charset=utf-8');
    showToast('已下载标准 CSV 模板（可用 Excel 打开填写后拖入）');
  };

  const loadDemo = (rel: '情侣' | '朋友' | '家人' | '同事') => {
    setChat(makeSampleChat(rel, 125, 7));
    setRelation(rel);
    setThemeChoice('');
    setThem('');
    setTogether(rel === '情侣' || rel === '朋友' ? '2026-09-22' : '');
    if (tab === 'guide') setTab('poster');
    showToast(`已切换为「${rel}」合成示例数据`);
  };

  const requireEntitlement = (key: EntitlementKey): boolean => {
    if (!hasEntitlement(wallet, key)) {
      openUnlock(key);
      return false;
    }
    if (!activeThemeEntitled && key !== 'hd_poster') {
      openUnlock('all_themes');
      return false;
    }
    return true;
  };

  const exportFreePreview = async () => {
    setBusyExport('free');
    try {
      const canvas = renderLongPosterCanvas(report, { width: 720, watermark: true });
      const bytes = await canvasToPngBytes(canvas);
      const filename = 'chatviz-免费预览图.png';
      downloadBytes(bytes, filename, 'image/png');
      setSavePreview({ title: '免费预览图（720px 带水印）', filename, dataUrl: canvas.toDataURL('image/png'), bytes });
      showToast('已生成 720px 带水印免费预览图（手机可长按图片存相册）');
    } finally {
      setBusyExport(null);
    }
  };

  const exportHdPoster = async () => {
    if (!hasEntitlement(wallet, 'hd_poster')) return openUnlock('hd_poster');
    if (!activeThemeEntitled) return openUnlock('all_themes');
    setBusyExport('hd_poster');
    try {
      const canvas = renderLongPosterCanvas(report, { width: 1080, watermark: false });
      const bytes = await canvasToPngBytes(canvas);
      const filename = `chatviz-${report.meta.relation}-高清长图.png`;
      downloadBytes(bytes, filename, 'image/png');
      setSavePreview({ title: '1080px 无水印高清竖版长图', filename, dataUrl: canvas.toDataURL('image/png'), bytes });
      showToast('已生成 1080px 无水印高清长图（手机可长按图片存相册）');
    } finally {
      setBusyExport(null);
    }
  };

  const exportMomentsZip = async () => {
    if (!requireEntitlement('moments_6')) return;
    setBusyExport('moments_6');
    try {
      const entries = [];
      const total = momentsReport.momentsOrder.length + 1;
      for (let i = 0; i < total; i++) {
        const slug = i === 0 ? 'cover' : momentsReport.sections[momentsReport.momentsOrder[i - 1]].slug;
        const canvas = renderMomentsCardCanvas(momentsReport, i);
        entries.push({
          name: `${String(i + 1).padStart(2, '0')}-${slug}.png`,
          data: await canvasToPngBytes(canvas),
        });
      }
      const zip = buildZip(entries);
      downloadBytes(zip, `chatviz-朋友圈${total}图-脱敏版.zip`, 'application/zip');
      showToast(`已打包下载朋友圈 ${total} 张 1080×1350 脱敏卡片（ZIP）`);
    } finally {
      setBusyExport(null);
    }
  };

  const exportInteractiveHtml = () => {
    if (!requireEntitlement('interactive_html')) return;
    const htmlStr = buildStandaloneInteractiveHtml(report);
    const bytes = new TextEncoder().encode(htmlStr);
    downloadBytes(bytes, `chatviz-${report.meta.relation}-离线交互报告.html`, 'text/html;charset=utf-8');
    showToast('已导出单文件离线交互式 HTML 报告（双击即可离线打开）');
  };

  const exportAllSectionCards = async () => {
    if (!requireEntitlement('section_cards')) return;
    setBusyExport('section_cards');
    try {
      const entries = [];
      const coverCanvas = renderMomentsCardCanvas(report, 0);
      entries.push({ name: '01-cover.png', data: await canvasToPngBytes(coverCanvas) });
      for (let i = 0; i < report.sectionOrder.length; i++) {
        const key = report.sectionOrder[i];
        const fakeReport: ReportModel = { ...report, momentsOrder: [key] };
        const card = renderMomentsCardCanvas(fakeReport, 1);
        entries.push({
          name: `${String(i + 2).padStart(2, '0')}-${report.sections[key].slug}.png`,
          data: await canvasToPngBytes(card),
        });
      }
      const zip = buildZip(entries);
      downloadBytes(zip, `chatviz-全部${entries.length}张分节单卡.zip`, 'application/zip');
      showToast(`已打包下载全部 ${entries.length} 张分节单卡（ZIP）`);
    } finally {
      setBusyExport(null);
    }
  };

  const exportVerticalCover = async () => {
    if (!requireEntitlement('vertical_cover')) return;
    setBusyExport('vertical_cover');
    try {
      const canvas = renderVerticalCoverCanvas(report);
      const bytes = await canvasToPngBytes(canvas);
      const filename = `chatviz-9比16竖屏封面-${report.meta.themeKey}.png`;
      downloadBytes(bytes, filename, 'image/png');
      setSavePreview({ title: '9:16 竖屏高清封面卡（1080×1920）', filename, dataUrl: canvas.toDataURL('image/png'), bytes });
      showToast('已生成 9:16 竖屏高清封面卡（手机可长按图片存相册）');
    } finally {
      setBusyExport(null);
    }
  };

  const exportKeepsakeBooklet = () => {
    if (!requireEntitlement('keepsake_pdf')) return;
    setBusyExport('keepsake_pdf');
    try {
      const cards: Array<{ title: string; dataUrl: string }> = [];
      const total = momentsReport.momentsOrder.length + 1;
      for (let i = 0; i < total; i++) {
        const c = renderMomentsCardCanvas(momentsReport, i);
        const ttl = i === 0 ? '封面与反差总览' : momentsReport.sections[momentsReport.momentsOrder[i - 1]].kicker;
        cards.push({ title: ttl, dataUrl: c.toDataURL('image/png') });
      }
      const booklet = buildKeepsakeBookletHtml(report, cards);
      downloadBytes(new TextEncoder().encode(booklet), 'chatviz-2026印刷纪念册-A5.html', 'text/html;charset=utf-8');
      showToast('已下载 2026 印刷级 A5 纪念册文件，双击打开即可打印或另存 PDF');
    } finally {
      setBusyExport(null);
    }
  };

  const handleRedeem = async (rawKey: string) => {
    const res = await redeemIntoWallet(wallet, rawKey);
    setWallet(res.wallet);
    showToast(res.isDuplicate ? `该卡密已激活过（${res.verified.skuName}）` : `解锁成功：${res.verified.skuName}`);
  };

  const exportServices: Array<{
    key: EntitlementKey | 'free';
    title: string;
    desc: string;
    onClick: () => void;
    minSku?: string;
  }> = [
    {
      key: 'free',
      title: '导出免费预览图（720px 带水印）',
      desc: '先发给对象看效果，确认满意再解锁高清',
      onClick: exportFreePreview,
    },
    {
      key: 'hd_poster',
      title: '导出 1080px 无水印高清长图',
      desc: '手机原图直读、杂志级排版',
      onClick: exportHdPoster,
      minSku: '轻享版 ¥9.9',
    },
    {
      key: 'moments_6',
      title: '打包下载朋友圈 / 小红书 6 图（ZIP）',
      desc: '6 张 1080×1350 自动打码 + 只写到月',
      onClick: exportMomentsZip,
      minSku: '轻享版 ¥9.9',
    },
    {
      key: 'interactive_html',
      title: '导出单文件离线交互式 HTML 报告',
      desc: '断网双击即开，实时切 5 套主题、悬停看明细',
      onClick: exportInteractiveHtml,
      minSku: '完整版 ¥19.9',
    },
    {
      key: 'section_cards',
      title: '打包下载全部 10+ 张分节单卡（ZIP）',
      desc: '每一节独立成图，挑最扎心的发圈',
      onClick: exportAllSectionCards,
      minSku: '完整版 ¥19.9',
    },
    {
      key: 'vertical_cover',
      title: '导出 9:16 竖屏高清封面卡（1080×1920）',
      desc: '小红书 / 抖音专属杂志封面尺寸',
      onClick: exportVerticalCover,
      minSku: '礼盒版 ¥29.9',
    },
    {
      key: 'keepsake_pdf',
      title: '生成 2026 印刷级 A5 纪念册（PDF 排版）',
      desc: '带扉页与分页，适合线下打印装订送礼',
      onClick: exportKeepsakeBooklet,
      minSku: '礼盒版 ¥29.9',
    },
  ];

  return (
    <div>
      {/* 微信 / 小红书 / QQ 内置浏览器防下载拦截引导条 */}
      {isInAppBrowser && !inAppBannerDismissed && (
        <div className="inapp-banner">
          <span>
            检测到你正在 <b>微信 / 小红书 / QQ 内置浏览器</b> 中访问：如需顺畅下载 ZIP 打包文件，建议点击右上角 <b>「⋯」</b> 选择 <b>「在默认浏览器打开」</b>；单张高清图也可在导出弹窗里 <b>长按直接存相册</b>。
          </span>
          <button type="button" onClick={() => setInAppBannerDismissed(true)}>知道了</button>
        </div>
      )}

      {/* 顶栏 */}
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-name">
            ChatViz<span className="brand-dot">.</span>Studio
          </div>
          <button
            className="offline-pill"
            onClick={() => setTab('guide')}
            title="点击查看零上传安全自证与导入教程"
          >
            <span className="offline-dot" />
            <span>浏览器本地离线 · 物理零上传</span>
          </button>
        </div>
        <div className="top-actions">
          <button
            className={`btn-ghost ${tab === 'guide' ? 'active' : ''}`}
            onClick={() => setTab(tab === 'guide' ? 'poster' : 'guide')}
          >
            导入与导出教程
          </button>
          <span className="tier-pill">{highestTierLabel(wallet)}</span>
          <button className="btn-primary" onClick={() => openUnlock(null)}>
            {wallet.mask > 0 ? '管理卡密 / 升级服务' : '输入卡密解锁高清'}
          </button>
        </div>
      </header>

      <main className="studio-shell">
        {/* 左侧配置与导出台 */}
        <aside className="sidebar">
          {/* 01. 导入聊天记录 */}
          <section className="panel">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <span className="panel-num">01</span>
                <span className="panel-title">导入聊天记录</span>
              </div>
              <button type="button" className="help-link" onClick={() => setTab('guide')}>
                不会导出？看 3 分钟教程 →
              </button>
            </div>

            <div className="seg-switch">
              <button
                type="button"
                className={`seg-btn ${importMode === 'file' ? 'active' : ''}`}
                onClick={() => setImportMode('file')}
              >
                拖入聊天文件
              </button>
              <button
                type="button"
                className={`seg-btn ${importMode === 'paste' ? 'active' : ''}`}
                onClick={() => setImportMode('paste')}
              >
                直接粘贴文字
              </button>
            </div>

            {importMode === 'file' ? (
              <>
                <div
                  className={`dropzone ${dragOver ? 'drag' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void handleFile(f);
                  }}
                >
                  <div className="drop-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </div>
                  <div className="drop-title">把微信 / QQ / Telegram 等聊天文件拖到这里</div>
                  <div className="drop-hint">
                    支持微信（本地导出的 HTML / CSV / JSON / TXT）、QQ 官方 TXT、Telegram JSON、WhatsApp TXT；手机微信可切上方「直接粘贴文字」
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.csv,.txt,.html,.htm"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFile(f);
                      e.target.value = '';
                    }}
                  />
                </div>
                <div className="help-link-row">
                  <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>没文件？先用下面示例或模板：</span>
                  <button type="button" className="help-link" onClick={downloadCsvTemplate}>
                    下载标准 CSV 模板
                  </button>
                </div>
              </>
            ) : (
              <div>
                <div className="field" style={{ marginBottom: 8 }}>
                  <textarea
                    rows={5}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={`直接粘贴微信「合并转发」正文或 QQ 文本：\n————— 2026年9月20日 —————\n我 22:15\n今天累死了\n你 22:16\n摸摸头早点睡`}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn-accent" style={{ flex: 1 }} onClick={handlePasteParse}>
                    立即本地解析
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setPasteText(SAMPLE_PASTE_TEXT)}
                  >
                    填入示例
                  </button>
                </div>
              </div>
            )}

            <div className="demo-row">
              {(['情侣', '朋友', '家人', '同事'] as const).map((rel) => (
                <button key={rel} className="btn-ghost" onClick={() => loadDemo(rel)}>
                  {rel}示例
                </button>
              ))}
            </div>

            <div className="source-meta">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                当前：<b>{chat.sourceName}</b>（{chat.messages.length.toLocaleString()} 条）
              </span>
              <button
                className="btn-ghost"
                style={{ padding: '3px 9px', fontSize: 11, flexShrink: 0 }}
                onClick={() => {
                  setChat((prev) => swapChatSenders(prev));
                  showToast('已互换「我」与「对方」的发送方身份');
                }}
              >
                互换你我
              </button>
            </div>
          </section>

          {/* 02. 关系、跨年模式与 5 套主题 */}
          <section className="panel">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <span className="panel-num">02</span>
                <span className="panel-title">关系与 5 套编辑部配色</span>
              </div>
              <span className={canAllThemes ? 'ok-tag' : 'lock-tag'} onClick={() => !canAllThemes && openUnlock('all_themes')}>
                {canAllThemes ? '全 5 套已解锁 ✓' : '可试看 · PRO 解锁全套'}
              </span>
            </div>

            <div className="field-grid">
              <div className="field">
                <label>关系类型</label>
                <select value={relation} onChange={(e) => setRelation(e.target.value)}>
                  <option value="情侣">情侣 / 对象</option>
                  <option value="朋友">朋友 / 闺蜜 / 搭子</option>
                  <option value="家人">家人 / 爸妈</option>
                  <option value="同事">同事 / 搭档</option>
                  <option value="自定义">自定义关系</option>
                </select>
              </div>
              <div className="field">
                <label>图里怎么称呼对方</label>
                <input value={them} onChange={(e) => setThem(e.target.value)} placeholder="留空按关系默认" />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label>纪念日（可选）</label>
                <input type="date" value={together} onChange={(e) => setTogether(e.target.value)} />
              </div>
              <div className="field">
                <label>自定义标题</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="留空按天数自动起" />
              </div>
            </div>

            <div className="check-row">
              <label>
                <input type="checkbox" checked={annual2026} onChange={(e) => setAnnual2026(e.target.checked)} />
                <span>开启「2026 年度聊天报告」标题模式</span>
              </label>
            </div>

            <div className="theme-grid" style={{ marginTop: 8 }}>
              {THEME_LIST.map((tk) => {
                const pal = THEMES[tk];
                const isSelected = report.meta.themeKey === tk;
                const entitled =
                  tk === '樱粉' || canAllThemes || (canLite && tk === defaultThemeForRelation(report.meta.relation));
                return (
                  <button
                    key={tk}
                    type="button"
                    className={`theme-chip ${isSelected ? 'active' : ''}`}
                    onClick={() => setThemeChoice(tk)}
                  >
                    <span className="theme-swatch" style={{ background: pal.accent }} />
                    <div className="theme-info">
                      <div className="theme-name">
                        <span>{tk}</span>
                        {!entitled && <span style={{ fontSize: 10, color: 'var(--accent)' }}>PRO</span>}
                      </div>
                      <div className="theme-desc">{pal.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 03. 高级叙事与脱敏（可折叠，让工作台更清爽） */}
          <section className="panel">
            <button
              type="button"
              className="collapse-toggle"
              onClick={() => setAdvancedOpen((v) => !v)}
            >
              <div className="panel-title-wrap">
                <span className="panel-num">03</span>
                <span className="panel-title">叙事词、脱敏与个性定制</span>
              </div>
              <span className="panel-sub">{advancedOpen ? '收起 ▲' : '展开微调 ▼'}</span>
            </button>

            {advancedOpen && (
              <div style={{ marginTop: 14 }}>
                <div className="field">
                  <label>想单独看的称呼（逗号分隔）</label>
                  <input value={nicknamesRaw} onChange={(e) => setNicknamesRaw(e.target.value)} placeholder="例如：小土豆，小可爱" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label>想看的口头禅</label>
                    <input value={catchRaw} onChange={(e) => setCatchRaw(e.target.value)} placeholder="嘿嘿，嗯呢" />
                  </div>
                  <div className="field">
                    <label>前后变化词</label>
                    <input value={shiftRaw} onChange={(e) => setShiftRaw(e.target.value)} placeholder="宝宝，爱你" />
                  </div>
                </div>

                <div className="check-row">
                  <label>
                    <input type="checkbox" checked={shareMode} onChange={(e) => setShareMode(e.target.checked)} />
                    <span>长图预览也开启「分享打码（■）」</span>
                  </label>
                </div>
                <div className="check-row">
                  <label>
                    <input type="checkbox" checked={hideDates} onChange={(e) => setHideDates(e.target.checked)} />
                    <span>日期只写到月（隐藏具体哪一天）</span>
                  </label>
                </div>

                <div className="field" style={{ marginTop: 6 }}>
                  <label>
                    <span>朋友圈卡片页脚 CTA</span>
                    <span
                      className={canCustomCta ? 'ok-tag' : 'lock-tag'}
                      onClick={() => !canCustomCta && openUnlock('custom_cta')}
                    >
                      {canCustomCta ? '已解锁 ✓' : '完整版 ¥19.9 解锁 🔒'}
                    </span>
                  </label>
                  <input
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    disabled={!canCustomCta || hideCta}
                    placeholder={canCustomCta ? '留空用默认，或勾选下方隐藏页脚' : '解锁后可自定义或彻底隐藏页脚'}
                  />
                </div>
                <div className="check-row">
                  <label>
                    <input
                      type="checkbox"
                      checked={hideCta}
                      disabled={!canCustomCta}
                      onChange={(e) => setHideCta(e.target.checked)}
                    />
                    <span>完全隐藏卡片左下角页脚</span>
                  </label>
                </div>

                <div className="field" style={{ marginTop: 6 }}>
                  <label>
                    <span>自定义大事件标注（每行：日期 名称）</span>
                    <span
                      className={canCustomStory ? 'ok-tag' : 'lock-tag'}
                      onClick={() => !canCustomStory && openUnlock('custom_story')}
                    >
                      {canCustomStory ? '礼盒版已解锁 ✓' : '礼盒版解锁 🔒'}
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canCustomStory}
                    value={customEventsRaw}
                    onChange={(e) => setCustomEventsRaw(e.target.value)}
                    placeholder="2026-10-01 一起去看海"
                  />
                </div>

                <div className="field">
                  <label>自定义开头反差金句（每行一条，留空自动生成）</label>
                  <textarea
                    rows={2}
                    disabled={!canCustomStory}
                    value={customHooksRaw}
                    onChange={(e) => setCustomHooksRaw(e.target.value)}
                    placeholder="礼盒版可亲手改写开头反差"
                  />
                </div>

                <div className="field">
                  <label>额外必打码隐私词（逗号分隔）</label>
                  <input value={maskRaw} onChange={(e) => setMaskRaw(e.target.value)} placeholder="人名、地名、专属暗号" />
                </div>
              </div>
            )}
          </section>

          {/* 04. 精准权益对应导出台 */}
          <section className="panel">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <span className="panel-num">04</span>
                <span className="panel-title">导出成品</span>
              </div>
              <span className="panel-sub">买了哪项，立刻解锁哪项</span>
            </div>
            <div className="export-list">
              {exportServices.map((srv) => {
                const isFree = srv.key === 'free';
                const unlocked = isFree || hasEntitlement(wallet, srv.key as EntitlementKey);
                const isRunning = busyExport === srv.key;
                return (
                  <button
                    key={srv.key}
                    type="button"
                    className={`export-item ${unlocked ? '' : 'locked'}`}
                    disabled={Boolean(busyExport)}
                    onClick={srv.onClick}
                  >
                    <div>
                      <div className="e-title">{isRunning ? '正在本机渲染…' : srv.title}</div>
                      <div className="e-desc">{srv.desc}</div>
                    </div>
                    <span className={`export-badge ${isFree ? 'free' : unlocked ? 'unlocked' : 'locked'}`}>
                      {isFree ? '免费体验' : unlocked ? '已解锁 ✓' : `🔒 ${srv.minSku}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </aside>

        {/* 右侧实时预览与教程区 */}
        <section className="stage">
          <div className="stage-tabs">
            <div className="tab-group">
              <button className={`tab-btn ${tab === 'poster' ? 'active' : ''}`} onClick={() => setTab('poster')}>
                完整交互长图预览
              </button>
              <button className={`tab-btn ${tab === 'moments' ? 'active' : ''}`} onClick={() => setTab('moments')}>
                朋友圈 6 图脱敏预览
              </button>
              <button className={`tab-btn ${tab === 'guide' ? 'active' : ''}`} onClick={() => setTab('guide')}>
                导入与导出教程
              </button>
              <button className={`tab-btn ${tab === 'entitlements' ? 'active' : ''}`} onClick={() => setTab('entitlements')}>
                服务档位与权益（{unlockedSkuCount(wallet)}/3）
              </button>
            </div>
          </div>

          {!activeThemeEntitled && tab !== 'guide' && tab !== 'entitlements' && (
            <div className="notice-banner">
              <span>
                正在免费试看 <b>「{report.meta.themeKey}」</b> 主题效果；如需以该主题导出无水印高清成品，请解锁 <b>完整工作室版（¥19.9）</b>。
              </span>
              <button className="btn-accent" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => openUnlock('all_themes')}>
                去解锁该主题
              </button>
            </div>
          )}

          {tab === 'poster' && <ReportPreview report={report} />}

          {tab === 'moments' && (
            <div className="panel" style={{ padding: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 15.5 }}>朋友圈 / 小红书 6 张脱敏卡片（1080×1350 · 4:5 免裁切）</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                    已自动为非通用专属词打码（■），默认只写到月，放心发圈不露隐私。
                  </div>
                </div>
                <button className="btn-accent" onClick={exportMomentsZip}>
                  {hasEntitlement(wallet, 'moments_6') ? '打包下载 6 张原图（ZIP）' : '🔒 轻享版 ¥9.9 解锁打包下载'}
                </button>
              </div>
              <div className="moments-grid">
                {momentsPreviews.map((url, idx) => (
                  <div key={idx} className="moment-card-wrap">
                    <img src={url} alt={`朋友圈卡片 ${idx + 1}`} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <span style={{ color: 'var(--muted)' }}>
                        第 {idx + 1} 张 · {idx === 0 ? '封面与反差' : momentsReport.sections[momentsReport.momentsOrder[idx - 1]]?.kicker}
                      </span>
                      <button
                        className="btn-ghost"
                        style={{ padding: '4px 9px', fontSize: 11.5 }}
                        onClick={async () => {
                          if (!requireEntitlement('moments_6')) return;
                          const c = renderMomentsCardCanvas(momentsReport, idx);
                          const bytes = await canvasToPngBytes(c);
                          const filename = `0${idx + 1}-chatviz-card.png`;
                          downloadBytes(bytes, filename, 'image/png');
                          setSavePreview({
                            title: `朋友圈脱敏卡 · 第 ${idx + 1} 张`,
                            filename,
                            dataUrl: c.toDataURL('image/png'),
                            bytes,
                          });
                        }}
                      >
                        {hasEntitlement(wallet, 'moments_6') ? '存单张' : '🔒 解锁'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="consent-hint">
                隐私提醒：聊天记录包含你与对方的共同信息，公开发朋友圈或小红书前，建议保持自动打码开启并先让对方过目同意。
              </div>
            </div>
          )}

          {tab === 'guide' && (
            <GuideView
              onJumpToPaste={() => {
                setImportMode('paste');
                setPasteText(SAMPLE_PASTE_TEXT);
                showToast('已切换到左侧「直接粘贴文字」并填入示例，点「立即本地解析」即可体验');
              }}
              onLoadDemo={loadDemo}
            />
          )}

          {tab === 'entitlements' && (
            <div className="panel" style={{ padding: 26 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--serif)', margin: 0, fontSize: 25 }}>3 档服务与已解锁权益</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                    当前档位：<b>{highestTierLabel(wallet)}</b> · 离线公钥验真，买哪档就精准解锁哪档
                  </div>
                </div>
                <button className="btn-accent" onClick={() => openUnlock(null)}>输入卡密 / 升级档位</button>
              </div>
              <table className="ent-table">
                <thead>
                  <tr>
                    <th style={{ width: '20%' }}>服务档位</th>
                    <th>包含内容</th>
                    <th style={{ width: '12%' }}>价格</th>
                    <th style={{ width: '16%' }}>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {SKU_LIST.map((sku) => {
                    const ok = hasSku(wallet, sku.code);
                    return (
                      <tr key={sku.code}>
                        <td><strong>{sku.name}</strong></td>
                        <td style={{ color: 'var(--muted)', lineHeight: 1.6 }}>{sku.summary}</td>
                        <td><strong>{sku.price}</strong></td>
                        <td>
                          {ok ? (
                            <span className="ok-tag">已解锁 ✓</span>
                          ) : (
                            <button className="lock-tag" style={{ border: 'none' }} onClick={() => openUnlock(sku.code === 'LITE' ? 'hd_poster' : sku.code === 'PRO' ? 'interactive_html' : 'keepsake_pdf')}>
                              未购买 · 去获取
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {modalOpen && (
        <EntitlementModal
          wallet={wallet}
          highlightFeature={highlightFeature}
          onRedeem={handleRedeem}
          onClearWallet={() => {
            setWallet(clearWallet());
            showToast('已清除本机保存的卡密，恢复为免费预览态');
          }}
          onClose={() => setModalOpen(false)}
        />
      )}

      {savePreview && (
        <div className="modal-backdrop" onClick={() => setSavePreview(null)}>
          <div className="save-modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <strong style={{ fontSize: 15 }}>{savePreview.title}</strong>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                  电脑端已自动开始下载；手机 / 微信用户可直接 <b>长按下方图片 → 保存到相册</b>
                </div>
              </div>
              <button type="button" className="btn-ghost" onClick={() => setSavePreview(null)}>关闭</button>
            </div>
            <div className="save-modal-img-wrap">
              <img src={savePreview.dataUrl} alt={savePreview.title} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn-accent"
                onClick={() => downloadBytes(savePreview.bytes, savePreview.filename, 'image/png')}
              >
                再次下载 PNG
              </button>
              <button type="button" className="btn-ghost" onClick={() => setSavePreview(null)}>完成</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
