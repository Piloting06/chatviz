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
  highestTierLabel,
  loadWallet,
  redeemIntoWallet,
  type EntitlementKey,
  type SkuCode,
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
import { StoreView } from './components/StoreView';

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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreExportOpen, setMoreExportOpen] = useState(false);
  const [highlightFeature, setHighlightFeature] = useState<EntitlementKey | null>(null);
  const [tab, setTab] = useState<'poster' | 'moments' | 'store' | 'guide'>('poster');
  const [storeInitialSku, setStoreInitialSku] = useState<SkuCode>('PRO');
  const [importMode, setImportMode] = useState<'file' | 'paste'>('file');
  const [pasteText, setPasteText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [momentsPreviews, setMomentsPreviews] = useState<string[]>([]);
  const [savePreview, setSavePreview] = useState<{
    title: string;
    filename: string;
    dataUrl: string;
    bytes: Uint8Array;
  } | null>(null);
  const [inAppBannerDismissed, setInAppBannerDismissed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importSectionRef = useRef<HTMLElement>(null);

  const isInAppBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /MicroMessenger|XiaoHongShu|xhs|QQ\/|Weibo/i.test(navigator.userAgent);
  }, []);

  // 数据与定制设定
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
  const canHtml = hasEntitlement(wallet, 'interactive_html');
  const canCards = hasEntitlement(wallet, 'section_cards');
  const canCover = hasEntitlement(wallet, 'vertical_cover');
  const canPdf = hasEntitlement(wallet, 'keepsake_pdf');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  };

  const switchTab = (next: 'poster' | 'moments' | 'store' | 'guide') => {
    setTab(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openUnlock = (feature: EntitlementKey | null = null) => {
    setMoreExportOpen(false);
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
      showToast('文件超过 80MB 上限，建议按年份拆分后再导入');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseChatContent(text, file.name);
      setChat(parsed);
      setTogether('');
      if (tab === 'guide' || tab === 'store') setTab('poster');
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
      if (tab === 'guide' || tab === 'store') setTab('poster');
      showToast(`已从粘贴文本解析出 ${parsed.messages.length.toLocaleString()} 条消息（零上传）`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '粘贴文本格式未能识别，可点「填入微信示例」参考');
    }
  };

  const downloadCsvTemplate = () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const body = new TextEncoder().encode(SAMPLE_CSV_TEMPLATE);
    const merged = new Uint8Array(bom.length + body.length);
    merged.set(bom, 0);
    merged.set(body, bom.length);
    downloadBytes(merged, 'chatviz-标准导入模板.csv', 'text/csv;charset=utf-8');
    showToast('已下载标准 CSV 模板（Excel 可直接打开）');
  };

  const loadDemo = (rel: '情侣' | '朋友' | '家人' | '同事') => {
    setChat(makeSampleChat(rel, 125, 7));
    setRelation(rel);
    setThemeChoice('');
    setThem('');
    setTogether(rel === '情侣' || rel === '朋友' ? '2026-09-22' : '');
    if (tab === 'guide' || tab === 'store') setTab('poster');
    showToast(`已切换为「${rel}」示例纪念册`);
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
      showToast('已生成 720px 带水印免费预览图（手机可长按存相册）');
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
      showToast('已生成 1080px 无水印高清长图');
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
      showToast(`已打包下载朋友圈 ${total} 张 1080×1350 脱敏卡片`);
    } finally {
      setBusyExport(null);
    }
  };

  const exportInteractiveHtml = () => {
    setMoreExportOpen(false);
    if (!requireEntitlement('interactive_html')) return;
    const htmlStr = buildStandaloneInteractiveHtml(report);
    const bytes = new TextEncoder().encode(htmlStr);
    downloadBytes(bytes, `chatviz-${report.meta.relation}-离线交互报告.html`, 'text/html;charset=utf-8');
    showToast('已导出单文件离线交互式 HTML 报告');
  };

  const exportAllSectionCards = async () => {
    setMoreExportOpen(false);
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
      showToast(`已打包下载全部 ${entries.length} 张分节单卡`);
    } finally {
      setBusyExport(null);
    }
  };

  const exportVerticalCover = async () => {
    setMoreExportOpen(false);
    if (!requireEntitlement('vertical_cover')) return;
    setBusyExport('vertical_cover');
    try {
      const canvas = renderVerticalCoverCanvas(report);
      const bytes = await canvasToPngBytes(canvas);
      const filename = `chatviz-9比16竖屏封面-${report.meta.themeKey}.png`;
      downloadBytes(bytes, filename, 'image/png');
      setSavePreview({ title: '9:16 竖屏高清封面卡（1080×1920）', filename, dataUrl: canvas.toDataURL('image/png'), bytes });
      showToast('已生成 9:16 竖屏高清封面卡');
    } finally {
      setBusyExport(null);
    }
  };

  const exportKeepsakeBooklet = () => {
    setMoreExportOpen(false);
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

  return (
    <div className="atelier-root">
      {/* 微信 / 小红书 / QQ 内置浏览器防下载拦截引导条 */}
      {isInAppBrowser && !inAppBannerDismissed && (
        <div className="inapp-banner">
          <span>
            检测到正在 <b>微信 / 小红书 / QQ 内置浏览器</b> 中访问：如需下载 ZIP 打包，建议点右上角 <b>「⋯」</b> 用默认浏览器打开；单张图片可直接 <b>长按存相册</b>。
          </span>
          <button type="button" onClick={() => setInAppBannerDismissed(true)}>知道了</button>
        </div>
      )}

      {/* 极简呼吸感顶栏 */}
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-name" onClick={() => setTab('poster')} style={{ cursor: 'pointer' }}>
            ChatViz<span className="brand-dot">.</span>
            <span className="brand-cn">聊天年鉴</span>
          </div>
          <button
            className="offline-pill"
            onClick={() => setTab('guide')}
            title="点击查看零上传原理与导入指南"
          >
            <span className="offline-dot" />
            <span>本机离线 · 零上传</span>
          </button>
        </div>

        <nav className="top-nav" aria-label="视图切换">
          <button className={`nav-link ${tab === 'poster' ? 'active' : ''}`} onClick={() => switchTab('poster')}>
            纪念长卷
          </button>
          <button className={`nav-link ${tab === 'moments' ? 'active' : ''}`} onClick={() => switchTab('moments')}>
            朋友圈六图
          </button>
          <button className={`nav-link ${tab === 'store' ? 'active' : ''}`} onClick={() => switchTab('store')}>
            版本商城
          </button>
          <button className={`nav-link ${tab === 'guide' ? 'active' : ''}`} onClick={() => switchTab('guide')}>
            导入指南
          </button>
        </nav>

        <div className="top-actions">
          <button className="btn-ghost" onClick={() => setDrawerOpen(true)}>
            微调设定
          </button>
          <button className="btn-primary" onClick={() => openUnlock(null)}>
            {wallet.mask > 0 ? highestTierLabel(wallet) : '解锁高清版'}
          </button>
        </div>
      </header>

      {/* 主居中杂志内容流（彻底告别两栏后台工作台！） */}
      <main className="editorial-main">
        {/* 开场情绪幕 + 温润导入卡（仅在「纪念长卷」展示，切到「朋友圈六图」立刻整屏展示六图装裱！） */}
        {tab === 'poster' && (
          <section className="hero-stage" ref={importSectionRef}>
            <div className="hero-eyebrow">2026 年度聊天纪念册 · 数据全程不出设备</div>
            <h1 className="hero-title">把一年的聊天，做成一本值得翻看的纪念册</h1>
            <p className="hero-sub">
              不传云端、不做土味词云。拖进微信或 QQ 聊天记录，立刻看见你们最扎心的反差、双人人格签与深夜时刻。
            </p>

            {/* 居中轻盈导入卡片 */}
            <div className="import-card">
              <div className="import-card-top">
                <div className="seg-pill">
                  <button
                    type="button"
                    className={`seg-pill-btn ${importMode === 'file' ? 'active' : ''}`}
                    onClick={() => setImportMode('file')}
                  >
                    拖入聊天文件
                  </button>
                  <button
                    type="button"
                    className={`seg-pill-btn ${importMode === 'paste' ? 'active' : ''}`}
                    onClick={() => setImportMode('paste')}
                  >
                    粘贴微信合并转发文字
                  </button>
                </div>
                <div className="import-top-links">
                  <button type="button" className="text-link" onClick={() => setTab('guide')}>
                    不会导出？看 3 分钟教程 →
                  </button>
                  <button type="button" className="text-link muted" onClick={downloadCsvTemplate}>
                    CSV 模板
                  </button>
                </div>
              </div>

              {importMode === 'file' ? (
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
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </div>
                  <div className="drop-title">把微信 / QQ 聊天记录文件拖到这里，或点击选择</div>
                  <div className="drop-hint">
                    支持微信（本地导出的 HTML / CSV / JSON / TXT）与 QQ 官方导出的 TXT · 浏览器本地解析，断网可运行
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
              ) : (
                <div className="paste-box">
                  <textarea
                    rows={4}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder={`直接粘贴微信「合并转发」正文或 QQ 文本：\n————— 2026年9月20日 —————\n我 22:15\n今天累死了\n你 22:16\n摸摸头早点睡`}
                  />
                  <div className="paste-actions">
                    <button type="button" className="btn-ghost" onClick={() => setPasteText(SAMPLE_PASTE_TEXT)}>
                      填入微信转发示例
                    </button>
                    <button type="button" className="btn-accent" onClick={handlePasteParse}>
                      立即本地解析生成
                    </button>
                  </div>
                </div>
              )}

              {/* 极简一行风格与样张控制条 */}
              <div className="style-ribbon">
                <div className="ribbon-group">
                  <span className="ribbon-label">关系示例</span>
                  {(['情侣', '朋友', '家人', '同事'] as const).map((rel) => (
                    <button
                      key={rel}
                      type="button"
                      className={`pill-opt ${relation === rel ? 'active' : ''}`}
                      onClick={() => loadDemo(rel)}
                    >
                      {rel}
                    </button>
                  ))}
                </div>

                <div className="ribbon-divider" />

                <div className="ribbon-group">
                  <span className="ribbon-label">纸色主题</span>
                  {THEME_LIST.map((tk) => {
                    const pal = THEMES[tk];
                    const isSelected = report.meta.themeKey === tk;
                    const entitled =
                      tk === '樱粉' || canAllThemes || (canLite && tk === defaultThemeForRelation(report.meta.relation));
                    return (
                      <button
                        key={tk}
                        type="button"
                        className={`swatch-pill ${isSelected ? 'active' : ''}`}
                        onClick={() => setThemeChoice(tk)}
                        title={`${tk} · ${pal.subtitle}`}
                      >
                        <span className="swatch-dot" style={{ background: pal.accent }} />
                        <span>{tk}</span>
                        {!entitled && <span className="mini-pro">PRO</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 轻量状态与快捷微调行 */}
              <div className="status-strip">
                <span className="status-source">
                  当前数据：<b>{chat.sourceName}</b>（{chat.messages.length.toLocaleString()} 条）
                </span>
                <div className="status-toggles">
                  <label className="mini-check">
                    <input type="checkbox" checked={annual2026} onChange={(e) => setAnnual2026(e.target.checked)} />
                    <span>2026 年度标题</span>
                  </label>
                  <label className="mini-check">
                    <input type="checkbox" checked={shareMode} onChange={(e) => setShareMode(e.target.checked)} />
                    <span>发圈打码</span>
                  </label>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      setChat((prev) => swapChatSenders(prev));
                      showToast('已互换「我」与「对方」');
                    }}
                  >
                    互换你我
                  </button>
                  <button type="button" className="text-btn accent" onClick={() => setDrawerOpen(true)}>
                    纪念日与词条微调 →
                  </button>
                </div>
              </div>
            </div>

            {!activeThemeEntitled && (
              <div className="notice-banner" style={{ maxWidth: 830, margin: '14px auto 0' }}>
                <span>
                  正在免费试看 <b>「{report.meta.themeKey}」</b> 配色效果；如需以该配色导出无水印高清成品，请解锁 <b>完整工作室版（¥19.9）</b>。
                </span>
                <button className="btn-accent" style={{ padding: '6px 13px', fontSize: 12 }} onClick={() => openUnlock('all_themes')}>
                  解锁全 5 套配色
                </button>
              </div>
            )}
          </section>
        )}

        {/* 主画廊舞台 */}
        <section className="gallery-stage">
          {tab === 'poster' && <ReportPreview report={report} />}

          {tab === 'moments' && (
            <div className="moments-gallery-shell moments-page-top">
              <div className="moments-gallery-head">
                <div>
                  <div className="store-eyebrow" style={{ marginBottom: 8 }}>4:5 免裁切装裱 · 自动隐私打码 · 1080×1350</div>
                  <h2 style={{ fontFamily: 'var(--serif)', margin: 0, fontSize: 30, fontWeight: 600 }}>
                    朋友圈 / 小红书六图装裱预览
                  </h2>
                  <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
                    当前数据：<b>{chat.sourceName}</b>（{chat.messages.length.toLocaleString()} 条）· 专属称呼已自动打码为 ■，日期默认只写到月。
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="btn-ghost" onClick={() => switchTab('poster')}>
                    ← 换数据 / 看长卷
                  </button>
                  <button className="btn-accent" onClick={exportMomentsZip}>
                    {hasEntitlement(wallet, 'moments_6') ? '打包下载 6 张原图（ZIP）' : '轻享版 ¥9.9 解锁 6 图打包'}
                  </button>
                </div>
              </div>

              {/* 快捷纸色切换条，在六图页里也能直接切主题实时预览 */}
              <div className="moments-quick-bar">
                <div className="ribbon-group">
                  <span className="ribbon-label">纸色主题</span>
                  {THEME_LIST.map((tk) => {
                    const pal = THEMES[tk];
                    const isSelected = report.meta.themeKey === tk;
                    return (
                      <button
                        key={tk}
                        type="button"
                        className={`swatch-pill ${isSelected ? 'active' : ''}`}
                        onClick={() => setThemeChoice(tk)}
                      >
                        <span className="swatch-dot" style={{ background: pal.accent }} />
                        <span>{tk}</span>
                      </button>
                    );
                  })}
                </div>
                <button type="button" className="text-btn accent" onClick={() => setDrawerOpen(true)}>
                  自定义打码词与页脚 →
                </button>
              </div>

              <div className="moments-grid">
                {momentsPreviews.map((url, idx) => (
                  <div key={idx} className="moment-card-wrap">
                    <img src={url} alt={`朋友圈卡片 ${idx + 1}`} />
                    <div className="moment-card-foot">
                      <span>
                        {String(idx + 1).padStart(2, '0')} · {idx === 0 ? '封面与人格签' : momentsReport.sections[momentsReport.momentsOrder[idx - 1]]?.kicker}
                      </span>
                      <button
                        className="btn-ghost"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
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

          {tab === 'store' && (
            <StoreView
              wallet={wallet}
              initialSku={storeInitialSku}
              onRedeem={handleRedeem}
              onClearWallet={() => {
                setWallet(clearWallet());
                showToast('已清除本机保存的卡密，恢复为免费预览态');
              }}
              onBackToGallery={() => setTab('poster')}
            />
          )}

          {tab === 'guide' && (
            <div style={{ maxWidth: 920, margin: '0 auto' }}>
              <GuideView
                onJumpToPaste={() => {
                  setTab('poster');
                  setImportMode('paste');
                  setPasteText(SAMPLE_PASTE_TEXT);
                  showToast('已切到「粘贴微信合并转发文字」并填入示例，点「立即本地解析生成」即可体验');
                  setTimeout(() => importSectionRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
                }}
                onLoadDemo={loadDemo}
              />
            </div>
          )}
        </section>
      </main>

      {/* 底部悬浮磨砂玻璃导出 Dock（告别左侧 7 个长方形后台按钮） */}
      {tab !== 'guide' && tab !== 'store' && (
        <div className="floating-dock-wrap">
          <div className="floating-dock">
            <button
              type="button"
              className="dock-btn ghost"
              disabled={Boolean(busyExport)}
              onClick={exportFreePreview}
            >
              {busyExport === 'free' ? '渲染中…' : '免费预览图'}
            </button>

            <button
              type="button"
              className="dock-btn primary"
              disabled={Boolean(busyExport)}
              onClick={exportHdPoster}
            >
              {busyExport === 'hd_poster' ? '导出中…' : '高清无水印长图'}
              <span className={`dock-tag ${canLite ? 'ok' : ''}`}>{canLite ? '✓' : '¥9.9'}</span>
            </button>

            <button
              type="button"
              className="dock-btn"
              disabled={Boolean(busyExport)}
              onClick={exportMomentsZip}
            >
              {busyExport === 'moments_6' ? '打包中…' : '朋友圈 6 图'}
              <span className={`dock-tag ${canLite ? 'ok' : ''}`}>{canLite ? '✓' : '¥9.9'}</span>
            </button>

            <button
              type="button"
              className="dock-btn"
              disabled={Boolean(busyExport)}
              onClick={exportInteractiveHtml}
            >
              离线交互 HTML
              <span className={`dock-tag ${canHtml ? 'ok' : ''}`}>{canHtml ? '✓' : '¥19.9'}</span>
            </button>

            <div className="dock-more-wrap">
              <button
                type="button"
                className={`dock-btn ${moreExportOpen ? 'open' : ''}`}
                onClick={() => setMoreExportOpen((v) => !v)}
              >
                礼盒与更多 ▾
              </button>
              {moreExportOpen && (
                <div className="dock-popover">
                  <button type="button" className="pop-item" onClick={exportAllSectionCards}>
                    <div>
                      <strong>全部 10+ 分节单卡（ZIP）</strong>
                      <span>每节独立成图，挑最扎心的发圈</span>
                    </div>
                    <span className={canCards ? 'ok-tag' : 'lock-tag'}>{canCards ? '已解锁 ✓' : '¥19.9'}</span>
                  </button>
                  <button type="button" className="pop-item" onClick={exportVerticalCover}>
                    <div>
                      <strong>9:16 小红书 / 抖音竖屏封面卡</strong>
                      <span>1080×1920 杂志封面尺寸</span>
                    </div>
                    <span className={canCover ? 'ok-tag' : 'lock-tag'}>{canCover ? '已解锁 ✓' : '¥29.9'}</span>
                  </button>
                  <button type="button" className="pop-item" onClick={exportKeepsakeBooklet}>
                    <div>
                      <strong>2026 印刷级 A5 纪念册（PDF）</strong>
                      <span>带扉页分页，可线下打印装订送礼</span>
                    </div>
                    <span className={canPdf ? 'ok-tag' : 'lock-tag'}>{canPdf ? '已解锁 ✓' : '¥29.9'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 右侧按需滑出的素宣纸「微调设定抽屉」（平时隐藏，主画面零工作台感） */}
      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <h3 style={{ fontFamily: 'var(--serif)', margin: 0, fontSize: 21 }}>细调文案与隐私</h3>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>所有修改实时生效，不上传云端</div>
              </div>
              <button type="button" className="icon-close-btn" onClick={() => setDrawerOpen(false)} aria-label="关闭">
                ✕
              </button>
            </div>

            <div className="drawer-body">
              <div className="drawer-group">
                <div className="drawer-group-title">基础信息</div>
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
              </div>

              <div className="drawer-group">
                <div className="drawer-group-title">想单独统计的词条</div>
                <div className="field">
                  <label>专属称呼（逗号分隔）</label>
                  <input value={nicknamesRaw} onChange={(e) => setNicknamesRaw(e.target.value)} placeholder="例如：小土豆，小可爱" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label>口头禅</label>
                    <input value={catchRaw} onChange={(e) => setCatchRaw(e.target.value)} placeholder="嘿嘿，嗯呢" />
                  </div>
                  <div className="field">
                    <label>前后变化词</label>
                    <input value={shiftRaw} onChange={(e) => setShiftRaw(e.target.value)} placeholder="宝宝，爱你" />
                  </div>
                </div>
              </div>

              <div className="drawer-group">
                <div className="drawer-group-title">隐私脱敏与页脚</div>
                <div className="check-row">
                  <label>
                    <input type="checkbox" checked={shareMode} onChange={(e) => setShareMode(e.target.checked)} />
                    <span>长图预览开启「专属词打码（■）」</span>
                  </label>
                </div>
                <div className="check-row">
                  <label>
                    <input type="checkbox" checked={hideDates} onChange={(e) => setHideDates(e.target.checked)} />
                    <span>日期只写到月（隐藏具体哪一天）</span>
                  </label>
                </div>
                <div className="field" style={{ marginTop: 6 }}>
                  <label>额外必打码隐私词（逗号分隔）</label>
                  <input value={maskRaw} onChange={(e) => setMaskRaw(e.target.value)} placeholder="人名、地名、专属暗号" />
                </div>
                <div className="field">
                  <label>
                    <span>朋友圈卡片页脚 CTA</span>
                    <span className={canCustomCta ? 'ok-tag' : 'lock-tag'} onClick={() => !canCustomCta && openUnlock('custom_cta')}>
                      {canCustomCta ? '已解锁 ✓' : '完整版 ¥19.9 🔒'}
                    </span>
                  </label>
                  <input
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    disabled={!canCustomCta || hideCta}
                    placeholder={canCustomCta ? '留空用默认，或勾选隐藏页脚' : '解锁完整版后可改写或隐藏'}
                  />
                </div>
                <div className="check-row">
                  <label>
                    <input type="checkbox" checked={hideCta} disabled={!canCustomCta} onChange={(e) => setHideCta(e.target.checked)} />
                    <span>完全隐藏卡片左下角页脚</span>
                  </label>
                </div>
              </div>

              <div className="drawer-group">
                <div className="drawer-group-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>礼盒专属定制</span>
                  <span className={canCustomStory ? 'ok-tag' : 'lock-tag'} onClick={() => !canCustomStory && openUnlock('custom_story')}>
                    {canCustomStory ? '礼盒版已解锁 ✓' : '礼盒版 ¥29.9 🔒'}
                  </span>
                </div>
                <div className="field">
                  <label>自定义大事件标注（每行：日期 名称）</label>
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
              </div>
            </div>

            <div className="drawer-foot">
              <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={() => setDrawerOpen(false)}>
                完成微调，返回画册
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* 卡密与 3 档可自由点选弹窗 */}
      {modalOpen && (
        <EntitlementModal
          wallet={wallet}
          highlightFeature={highlightFeature}
          onRedeem={handleRedeem}
          onClearWallet={() => {
            setWallet(clearWallet());
            showToast('已清除本机保存的卡密，恢复为免费预览态');
          }}
          onOpenStore={(sku) => {
            setStoreInitialSku(sku);
            setModalOpen(false);
            setTab('store');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onClose={() => setModalOpen(false)}
        />
      )}

      {/* 手机长按存图全屏预览弹窗 */}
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
              <button type="button" className="icon-close-btn" onClick={() => setSavePreview(null)} aria-label="关闭">
                ✕
              </button>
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
              <button type="button" className="btn-ghost" onClick={() => setSavePreview(null)}>
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
