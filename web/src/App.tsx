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
  ENTITLEMENTS,
  hasEntitlement,
  highestTierLabel,
  loadWallet,
  redeemIntoWallet,
  SKUS,
  type EntitlementKey,
  type WalletState,
} from './lib/license';
import { makeSampleChat, parseChatContent, swapChatSenders, type ParsedChat } from './lib/parser';
import { defaultThemeForRelation, THEME_LIST, THEMES, type ThemeKey } from './lib/themes';
import { buildZip } from './lib/zip';
import { EntitlementModal } from './components/EntitlementModal';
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

export const App: React.FC = () => {
  const [wallet, setWallet] = useState<WalletState>(() => loadWallet());
  const [modalOpen, setModalOpen] = useState(false);
  const [highlightFeature, setHighlightFeature] = useState<EntitlementKey | null>(null);
  const [tab, setTab] = useState<'poster' | 'moments' | 'entitlements'>('poster');
  const [toast, setToast] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [momentsPreviews, setMomentsPreviews] = useState<string[]>([]);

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
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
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

  // 同步 CSS 变量让整个界面随主题实时变色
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

  // 判断当前选中的主题是否已获得导出授权（樱粉免费，当前关系默认主题在 LITE+ 可用，全 5 套含跨年限定需 PRO+ / ADD_THEMES）
  const activeThemeEntitled = useMemo(() => {
    const k = report.meta.themeKey;
    if (k === '樱粉') return true;
    if (canAllThemes) return true;
    if (canLite && k === defaultThemeForRelation(report.meta.relation)) return true;
    return false;
  }, [report.meta.themeKey, report.meta.relation, canAllThemes, canLite]);

  // 当切到朋友圈 6 图 Tab 时，实时生成脱敏 6 图预览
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
    try {
      const text = await file.text();
      const parsed = parseChatContent(text, file.name);
      setChat(parsed);
      setTogether('');
      showToast(`已在本机解析 ${parsed.messages.length.toLocaleString()} 条消息（零网络上传）`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '解析文件失败');
    }
  };

  const loadDemo = (rel: '情侣' | '朋友' | '家人' | '同事') => {
    setChat(makeSampleChat(rel, 125, 7));
    setRelation(rel);
    setThemeChoice('');
    setThem('');
    setTogether(rel === '情侣' || rel === '朋友' ? '2026-09-22' : '');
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

  // ---------------- 各服务导出动作（严格按已购权益执行） ----------------

  const exportFreePreview = async () => {
    setBusyExport('free');
    try {
      const canvas = renderLongPosterCanvas(report, { width: 720, watermark: true });
      const bytes = await canvasToPngBytes(canvas);
      downloadBytes(bytes, 'chatviz-免费预览图.png', 'image/png');
      showToast('已导出 720px 带水印免费预览图');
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
      downloadBytes(bytes, `chatviz-${report.meta.relation}-高清长图.png`, 'image/png');
      showToast('已导出 1080px 无水印高清竖版长图');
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
      downloadBytes(bytes, `chatviz-9比16竖屏封面-${report.meta.themeKey}.png`, 'image/png');
      showToast('已导出 1080×1920 小红书 / 抖音竖屏高清封面卡');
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
      const win = window.open('', '_blank');
      if (win) {
        win.document.open();
        win.document.write(booklet);
        win.document.close();
        showToast('已打开 2026 印刷级 A5 纪念册排版页，可一键打印或另存 PDF');
      } else {
        downloadBytes(new TextEncoder().encode(booklet), 'chatviz-2026印刷纪念册.html', 'text/html;charset=utf-8');
        showToast('已下载 2026 印刷级 A5 纪念册排版页（双击打开打印 PDF）');
      }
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
      desc: '先发给对象看个大概，确认喜欢再解锁高清',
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
      minSku: '完整版 ¥19.9 / 单项 ¥9.9',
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
      minSku: '礼盒版 ¥29.9 / 加购 ¥12.9',
    },
    {
      key: 'keepsake_pdf',
      title: '生成 2026 印刷级 A5 纪念册（PDF 排版）',
      desc: '带扉页与分页，适合线下打印装订送礼',
      onClick: exportKeepsakeBooklet,
      minSku: '礼盒版 ¥29.9 / 加购 ¥12.9',
    },
  ];

  return (
    <div>
      {/* 顶栏 */}
      <header className="topbar">
        <div className="brand-row">
          <div className="brand-name">
            ChatViz<span className="brand-dot">.</span>Studio
          </div>
          <button
            className="offline-pill"
            onClick={() => showToast('按 F12 打开浏览器 Network 面板，拖拽导入聊天记录即可验证：0 条上传请求，断网照样跑。')}
          >
            100% 浏览器本地离线 · 零上传
          </button>
        </div>
        <div className="top-actions">
          <span className="tier-pill">{highestTierLabel(wallet)}</span>
          <button className="btn-primary" onClick={() => openUnlock(null)}>
            {wallet.mask > 0 ? '管理卡密 / 升级服务' : '输入卡密解锁高清'}
          </button>
        </div>
      </header>

      <main className="studio-shell">
        {/* 左侧配置与导出台 */}
        <aside className="sidebar">
          {/* 1. 数据导入 */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">1. 导入聊天记录（本地解析不上传）</span>
              <span className="panel-sub">JSON / CSV / TXT</span>
            </div>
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
              <div className="drop-title">拖拽聊天文件到这里，或点击选择</div>
              <div className="drop-hint">
                支持 chatviz/v1 JSON、标准 CSV、或「日期 时间 发送者: 内容」纯文本
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.csv,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="demo-row">
              {(['情侣', '朋友', '家人', '同事'] as const).map((rel) => (
                <button key={rel} className="btn-ghost" onClick={() => loadDemo(rel)}>
                  {rel}示例
                </button>
              ))}
            </div>

            <div className="source-meta">
              <span>
                当前：<b>{chat.sourceName}</b>（{chat.messages.length.toLocaleString()} 条）
              </span>
              <button
                className="btn-ghost"
                style={{ padding: '3px 8px', fontSize: 11 }}
                onClick={() => {
                  setChat((prev) => swapChatSenders(prev));
                  showToast('已互换「我」与「对方」的发送方身份');
                }}
              >
                互换你我
              </button>
            </div>
          </section>

          {/* 2. 关系与 5 套编辑部主题 */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">2. 关系、跨年模式与 5 套主题</span>
              <span className={canAllThemes ? 'ok-tag' : 'lock-tag'} onClick={() => !canAllThemes && openUnlock('all_themes')}>
                {canAllThemes ? '全 5 套已解锁 ✓' : '可免费试看 · PRO 解锁全套'}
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
                <input value={them} onChange={(e) => setThem(e.target.value)} placeholder="留空默认按关系来" />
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

          {/* 3. 叙事词、脱敏与礼盒自定义 */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">3. 叙事词、脱敏与个性化定制</span>
            </div>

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
                  {canCustomCta ? '已解锁 ✓' : 'PRO / 主题包解锁 🔒'}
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
                <span>自定义大事件标注（每行一条：日期 名称）</span>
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
              <label>
                <span>自定义开头反差金句（每行一条，留空自动生成）</span>
              </label>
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
          </section>

          {/* 4. 精准权益对应导出台 */}
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">4. 导出成品（买了哪项，立刻解锁哪项）</span>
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

        {/* 右侧实时预览区 */}
        <section className="stage">
          <div className="stage-tabs">
            <div className="tab-group">
              <button className={`tab-btn ${tab === 'poster' ? 'active' : ''}`} onClick={() => setTab('poster')}>
                完整交互长图预览
              </button>
              <button className={`tab-btn ${tab === 'moments' ? 'active' : ''}`} onClick={() => setTab('moments')}>
                朋友圈 6 图脱敏预览
              </button>
              <button className={`tab-btn ${tab === 'entitlements' ? 'active' : ''}`} onClick={() => setTab('entitlements')}>
                我的已购服务（{ENTITLEMENTS.filter((e) => hasEntitlement(wallet, e.key)).length}/{ENTITLEMENTS.length}）
              </button>
            </div>
          </div>

          {!activeThemeEntitled && (
            <div className="notice-banner">
              <span>
                正在免费试看 <b>「{report.meta.themeKey}」</b> 主题效果；如需以该主题导出无水印高清成品，请解锁 <b>完整工作室版</b> 或 <b>全主题单项包</b>。
              </span>
              <button className="btn-accent" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => openUnlock('all_themes')}>
                去解锁该主题
              </button>
            </div>
          )}

          {tab === 'poster' && <ReportPreview report={report} />}

          {tab === 'moments' && (
            <div className="panel" style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>朋友圈 / 小红书 6 张脱敏卡片（1080×1350 · 4:5 免裁切）</strong>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    已自动为非通用专属词打码（■），默认只写到月。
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
                          downloadBytes(bytes, `0${idx + 1}-chatviz-card.png`, 'image/png');
                        }}
                      >
                        {hasEntitlement(wallet, 'moments_6') ? '存单张' : '🔒 解锁'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'entitlements' && (
            <div className="panel" style={{ padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ fontFamily: 'var(--serif)', margin: 0, fontSize: 24 }}>我的已购服务与权益清单</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                    当前档位：<b>{highestTierLabel(wallet)}</b> · 离线公钥验真，买了什么就精准亮起什么
                  </div>
                </div>
                <button className="btn-accent" onClick={() => openUnlock(null)}>输入新卡密 / 升级补差</button>
              </div>
              <table className="ent-table">
                <thead>
                  <tr>
                    <th>服务项目</th>
                    <th>具体交付内容</th>
                    <th>对应套餐</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {ENTITLEMENTS.map((ent) => {
                    const ok = hasEntitlement(wallet, ent.key);
                    return (
                      <tr key={ent.key}>
                        <td><strong>{ent.name}</strong></td>
                        <td style={{ color: 'var(--muted)' }}>{ent.shortDesc}</td>
                        <td>{SKUS[ent.minSku].name}（{SKUS[ent.minSku].price}）</td>
                        <td>
                          {ok ? (
                            <span className="ok-tag">已获得 ✓</span>
                          ) : (
                            <button className="lock-tag" style={{ border: 'none' }} onClick={() => openUnlock(ent.key)}>
                              未解锁 · 去获取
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

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
