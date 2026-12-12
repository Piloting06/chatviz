import React, { useEffect, useState } from 'react';
import {
  hasSku,
  highestTierLabel,
  SKU_LIST,
  SKUS,
  type SkuCode,
  type WalletState,
} from '../lib/license';
import { resolveBuyLinksForSku, STORE_CHANNELS } from '../lib/storeConfig';

interface Props {
  wallet: WalletState;
  initialSku?: SkuCode;
  onRedeem: (key: string) => Promise<void>;
  onClearWallet: () => void;
  onBackToGallery: () => void;
}

const COMPARE_ROWS: Array<{ label: string; free: string; lite: string; pro: string; gift: string }> = [
  { label: '本地导入 + 完整交互预览 + 双人人格签', free: '✓', lite: '✓', pro: '✓', gift: '✓' },
  { label: '1080px 无水印高清竖版长图', free: '720px 带水印', lite: '✓', pro: '✓', gift: '✓' },
  { label: '朋友圈 / 小红书 6 张脱敏卡片（ZIP 打包）', free: '—', lite: '✓', pro: '✓', gift: '✓' },
  { label: '全 5 套编辑部配色（含 2026 跨年限定鎏金绯红）', free: '仅试看', lite: '关系默认', pro: '✓ 全 5 套', gift: '✓ 全 5 套' },
  { label: '单文件离线交互式 HTML 报告（可发对象互动）', free: '—', lite: '—', pro: '✓', gift: '✓' },
  { label: '全部 10+ 张分节单卡打包 + 自定义/隐藏页脚', free: '—', lite: '—', pro: '✓', gift: '✓' },
  { label: '9:16 小红书 / 抖音竖屏高清封面卡', free: '—', lite: '—', pro: '—', gift: '✓' },
  { label: '2026 印刷级 A5 纪念册排版（打印装订送礼）', free: '—', lite: '—', pro: '—', gift: '✓' },
  { label: '自定义大事件标注 + 开头反差金句编辑', free: '—', lite: '—', pro: '—', gift: '✓' },
];

export const StoreView: React.FC<Props> = ({
  wallet,
  initialSku = 'PRO',
  onRedeem,
  onClearWallet,
  onBackToGallery,
}) => {
  const [selectedSku, setSelectedSku] = useState<SkuCode>(initialSku);
  const [inputKey, setInputKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    setSelectedSku(initialSku);
  }, [initialSku]);

  const activeSpec = SKUS[selectedSku];
  const activeOwned = hasSku(wallet, selectedSku);
  const links = resolveBuyLinksForSku(selectedSku);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onRedeem(inputKey);
      setInputKey('');
      setFeedback({ ok: true, msg: '卡密验真通过！对应版本的全部权益已解锁，现在可以回到画册直接导出无水印高清成品。' });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : '卡密校验失败' });
    } finally {
      setBusy(false);
    }
  };

  const copyOrderNote = async () => {
    const text = `我想获取 ChatViz「${activeSpec.name}（${activeSpec.price}）」离线激活卡密`;
    try {
      await navigator.clipboard.writeText(text);
      setFeedback({ ok: true, msg: `已复制下单口令：「${text}」，去小红书 / 闲鱼或作者主页发给作者即可快速拿码。` });
    } catch {
      setFeedback({ ok: true, msg: `下单口令：${text}` });
    }
  };

  return (
    <div className="store-page">
      {/* 商城氛围顶幕 */}
      <section className="store-hero">
        <span className="store-eyebrow">CHATVIZ ATELIER STORE · 一次买断 · 永久离线使用</span>
        <h2 className="store-title">挑一本适合你们的纪念册版本</h2>
        <p className="store-lead">
          所有数据分析与图片渲染都在你的设备本地完成，不收订阅费、不传云端。
          建议先免费导入预览满意，再按需选购对应版本——买哪一档，输入卡密立刻解锁哪一档。
        </p>
        <div className="store-current-pill">
          <span>当前本机状态：<b>{highestTierLabel(wallet)}</b></span>
          <button type="button" className="text-link" onClick={onBackToGallery}>
            ← 返回画册继续预览
          </button>
        </div>
      </section>

      {/* 3 档可自由点击切换的陈列货架 */}
      <section className="store-shelf" role="radiogroup" aria-label="选择纪念册版本">
        {SKU_LIST.map((sku) => {
          const owned = hasSku(wallet, sku.code);
          const isSelected = selectedSku === sku.code;
          return (
            <div
              key={sku.code}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              className={`store-card ${isSelected ? 'selected' : ''} ${owned ? 'owned' : ''}`}
              onClick={() => setSelectedSku(sku.code)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedSku(sku.code);
                }
              }}
            >
              {/* 拟物纪念册微型封皮视觉示意 */}
              <div className={`store-mockup mockup-${sku.code.toLowerCase()}`}>
                <div className="mockup-sheet">
                  <span className="mockup-kicker">CHATVIZ · {sku.code}</span>
                  <strong className="mockup-title">
                    {sku.code === 'LITE'
                      ? '高清长图 + 6 图脱敏'
                      : sku.code === 'PRO'
                        ? '5 套主题 + 离线交互网页'
                        : 'A5 印刷纪念册 + 9:16 封皮'}
                  </strong>
                  <div className="mockup-bars">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              </div>

              <div className="store-card-body">
                <div className="sku-card-head">
                  <div className="sku-radio-wrap">
                    <span className={`sku-radio ${isSelected ? 'on' : ''}`} />
                    <strong className="sku-name">{sku.name}</strong>
                  </div>
                  <span className={owned ? 'ok-tag' : isSelected ? 'lock-tag' : 'soft-tag'}>
                    {owned ? '已解锁 ✓' : sku.badge}
                  </span>
                </div>
                <div className="sku-price">{sku.price}</div>
                <div className="sku-tagline">{sku.tagline}</div>
                <ul className="sku-list">
                  {sku.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </section>

      {/* 真实选购与 3 步结算通道区（解决图 p1 没有指引链接的问题！） */}
      <section className="checkout-stage">
        <div className="checkout-left">
          <div className="checkout-kicker">STEP 1 · 确认所选版本并前往下单</div>
          <div className="checkout-selected-row">
            <h3>{activeSpec.name}</h3>
            <span className="checkout-price">{activeSpec.price}</span>
            {activeOwned && <span className="ok-tag">当前已拥有 ✓</span>}
          </div>
          <p className="checkout-summary">{activeSpec.summary}</p>

          <div className="channel-grid">
            {links.mianbaoduoUrl ? (
              <a className="channel-card primary" href={links.mianbaoduoUrl} target="_blank" rel="noopener noreferrer">
                <div>
                  <strong>面包多 · 24h 自动发卡密 ↗</strong>
                  <span>支持微信 / 支付宝，付款后 1 秒自动弹出卡密</span>
                </div>
                <span className="channel-arrow">去下单 →</span>
              </a>
            ) : null}

            {links.xianyuUrl ? (
              <a className="channel-card" href={links.xianyuUrl} target="_blank" rel="noopener noreferrer">
                <div>
                  <strong>闲鱼官方小店（担保交易）↗</strong>
                  <span>搜索「{STORE_CHANNELS.xianyu.searchHint}」拍下自动发货</span>
                </div>
                <span className="channel-arrow">去下单 →</span>
              </a>
            ) : null}

            {links.xiaohongshuUrl ? (
              <a className="channel-card" href={links.xiaohongshuUrl} target="_blank" rel="noopener noreferrer">
                <div>
                  <strong>小红书店铺 / 主页 ↗</strong>
                  <span>{STORE_CHANNELS.xiaohongshu.handleHint}</span>
                </div>
                <span className="channel-arrow">前往 →</span>
              </a>
            ) : null}

            {/* 始终可用的真实联系与引导通道（绝不出现死胡同） */}
            <a className="channel-card primary" href={links.authorUrl} target="_blank" rel="noopener noreferrer">
              <div>
                <strong>直达作者主页获取 {activeSpec.name} 卡密 ↗</strong>
                <span>{STORE_CHANNELS.authorLabel}（支持微信联系 & 自助指引）</span>
              </div>
              <span className="channel-arrow">前往 →</span>
            </a>

            <button type="button" className="channel-card" onClick={copyOrderNote}>
              <div>
                <strong>一键复制「{activeSpec.name} {activeSpec.price}」下单口令</strong>
                <span>复制后可直接发给小红书 / 闲鱼 / 微信作者秒拿卡密</span>
              </div>
              <span className="channel-arrow">复制口令</span>
            </button>
          </div>

          <div className="checkout-policy">
            先试后买保障：建议先在「纪念长卷」免费导入聊天记录确认预览满意再下单；离线卡密一经签发不支持退换，但永久有效且可无限次本地生成。
          </div>
        </div>

        {/* 右侧：第 2 & 3 步 —— 拿到卡密直接在本页秒激活 */}
        <div className="checkout-right">
          <div className="checkout-kicker">STEP 2 & 3 · 粘贴卡密 1 秒离线解锁</div>
          <h3 style={{ fontFamily: 'var(--serif)', margin: '6px 0 8px', fontSize: 21 }}>激活我的已购服务</h3>
          <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.65, margin: '0 0 14px' }}>
            拿到以 <code>CV26-</code> 开头的离线卡密后粘贴到下方，浏览器本地毫秒级公钥验真，立即解锁你买的那一档全部成品（刷新不丢失，支持升级）。
          </p>

          <form className="store-redeem-form" onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="粘贴以 CV26- 开头的卡密…"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              disabled={busy}
            />
            <button type="submit" className="btn-accent" style={{ width: '100%' }} disabled={busy || !inputKey.trim()}>
              {busy ? '离线验真中…' : '立即验真并解锁'}
            </button>
          </form>

          {feedback && <div className={`modal-feedback ${feedback.ok ? 'ok' : 'err'}`}>{feedback.msg}</div>}

          {wallet.licenses.length > 0 && (
            <div className="store-owned-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 12 }}>本机已激活卡密</strong>
                <button type="button" className="text-btn" onClick={onClearWallet}>清除</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {wallet.licenses.map((lic) => (
                  <span key={`${lic.sku}-${lic.serial}`} className="ok-tag">
                    ✓ {lic.skuName}（#{lic.serial.toString().slice(-4)}）
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 清爽的 3 档权益对比表 */}
      <section className="store-compare">
        <h3 style={{ fontFamily: 'var(--serif)', fontSize: 22, margin: '0 0 14px' }}>三档版本详细对比</h3>
        <div style={{ overflowX: 'auto' }}>
          <table className="compare-table">
            <thead>
              <tr>
                <th>功能与交付物</th>
                <th>免费预览</th>
                <th className={selectedSku === 'LITE' ? 'col-hl' : ''}>轻享版 ¥9.9</th>
                <th className={selectedSku === 'PRO' ? 'col-hl' : ''}>完整版 ¥19.9</th>
                <th className={selectedSku === 'GIFT' ? 'col-hl' : ''}>典藏礼盒 ¥29.9</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td>{r.free}</td>
                  <td className={selectedSku === 'LITE' ? 'col-hl' : ''}>{r.lite}</td>
                  <td className={selectedSku === 'PRO' ? 'col-hl' : ''}>{r.pro}</td>
                  <td className={selectedSku === 'GIFT' ? 'col-hl' : ''}>{r.gift}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
