import React, { useEffect, useState } from 'react';
import {
  BIT_MAP,
  hasSku,
  highestTierLabel,
  SKU_LIST,
  SKUS,
  type EntitlementKey,
  type SkuCode,
  type WalletState,
} from '../lib/license';
import { resolveBuyLinksForSku } from '../lib/storeConfig';

interface Props {
  wallet: WalletState;
  highlightFeature?: EntitlementKey | null;
  onRedeem: (key: string) => Promise<void>;
  onClearWallet: () => void;
  onOpenStore?: (sku: SkuCode) => void;
  onClose: () => void;
}

export const EntitlementModal: React.FC<Props> = ({
  wallet,
  highlightFeature,
  onRedeem,
  onClearWallet,
  onOpenStore,
  onClose,
}) => {
  const initialSku: SkuCode = highlightFeature ? BIT_MAP[highlightFeature].minSku : 'PRO';
  const [selectedSku, setSelectedSku] = useState<SkuCode>(initialSku);
  const [inputKey, setInputKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    setSelectedSku(highlightFeature ? BIT_MAP[highlightFeature].minSku : 'PRO');
  }, [highlightFeature]);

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
      setFeedback({ ok: true, msg: '验真通过！对应档位的全部权益已立刻解锁，保存在本机浏览器中。' });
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
      setFeedback({
        ok: true,
        msg: `已复制下单口令：「${text}」，去下方链接或小红书 / 闲鱼发给作者即可快速拿码。`,
      });
    } catch {
      setFeedback({ ok: true, msg: `下单口令：${text}` });
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div>
            <div className="modal-eyebrow">CHATVIZ EDITION · 一次买断，本机无限次离线生成</div>
            <h2 className="modal-title">选择你的纪念册版本</h2>
            <div className="modal-sub">
              当前状态：<strong>{highestTierLabel(wallet)}</strong> · 先免费导入看效果，满意再解锁高清
            </div>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>

        {/* 3 张可自由点选的极简方案卡片（单选切换） */}
        <div className="sku-grid" role="radiogroup" aria-label="选择服务档位">
          {SKU_LIST.map((sku) => {
            const owned = hasSku(wallet, sku.code);
            const isSelected = selectedSku === sku.code;
            return (
              <div
                key={sku.code}
                role="radio"
                aria-checked={isSelected}
                tabIndex={0}
                className={`sku-card ${isSelected ? 'selected' : ''} ${owned ? 'owned' : ''}`}
                onClick={() => setSelectedSku(sku.code)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedSku(sku.code);
                  }
                }}
              >
                <div>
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
        </div>

        {/* 统一的当前所选档位确认条 + 真实可点购买引导链接 */}
        <div className="sku-action-bar">
          <div className="sku-action-info">
            <div className="sku-action-title">
              当前已选：<strong>{activeSpec.name}</strong>
              <span className="sku-action-price">{activeSpec.price}</span>
              {activeOwned && <span className="ok-tag">已解锁 ✓</span>}
            </div>
            <div className="sku-action-desc">
              先免费预览满意再下单 · 拿到 <code>CV26-</code> 卡密后粘贴下方 1 秒离线解锁（永久有效）
            </div>
          </div>

          <div className="modal-checkout-links">
            {links.mianbaoduoUrl && (
              <a
                href={links.mianbaoduoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-accent modal-link-btn"
              >
                面包多自动发卡 ↗
              </a>
            )}
            {links.xianyuUrl && (
              <a
                href={links.xianyuUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost modal-link-btn"
              >
                闲鱼拍下 ↗
              </a>
            )}
            {links.xiaohongshuUrl && (
              <a
                href={links.xiaohongshuUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost modal-link-btn"
              >
                小红书小店 ↗
              </a>
            )}
            <a
              href={links.authorUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${links.mianbaoduoUrl ? 'btn-ghost' : 'btn-accent'} modal-link-btn`}
            >
              前往获取 {activeSpec.name} 卡密 ↗
            </a>
            <button type="button" className="btn-ghost modal-link-btn" onClick={copyOrderNote}>
              复制下单口令
            </button>
            {onOpenStore && (
              <button
                type="button"
                className="text-link"
                onClick={() => onOpenStore(selectedSku)}
                style={{ marginLeft: 2 }}
              >
                进版本商城看完整对比 →
              </button>
            )}
          </div>
        </div>

        {/* 已有卡密离线激活区 */}
        <div className="redeem-section">
          <div className="redeem-label">已有卡密？粘贴到下方 1 秒离线激活（支持高档位卡密无缝升级）</div>
          <form className="redeem-bar" onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder="粘贴以 CV26- 开头的离线卡密…"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              disabled={busy}
            />
            <button type="submit" className="btn-primary" disabled={busy || !inputKey.trim()}>
              {busy ? '验真中…' : '离线解锁'}
            </button>
          </form>

          {feedback && (
            <div className={`modal-feedback ${feedback.ok ? 'ok' : 'err'}`}>
              {feedback.msg}
            </div>
          )}

          {wallet.licenses.length > 0 && (
            <div className="redeemed-list">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--muted)' }}>本机已激活：</span>
                {wallet.licenses.map((lic) => (
                  <span key={`${lic.sku}-${lic.serial}`} className="ok-tag">
                    ✓ {lic.skuName}（#{lic.serial.toString().slice(-4)}）
                  </span>
                ))}
              </div>
              <button type="button" className="text-btn" onClick={onClearWallet}>
                清除本机卡密
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
