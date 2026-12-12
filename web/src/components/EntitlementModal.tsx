import React, { useState } from 'react';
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

// 哥在面包多 / 闲鱼上架这 3 档商品后，把购买链接填到这里即可一键直跳自动发卡密
export const BUY_LINKS: Record<SkuCode, string> = {
  LITE: '',
  PRO: '',
  GIFT: '',
};

interface Props {
  wallet: WalletState;
  highlightFeature?: EntitlementKey | null;
  onRedeem: (key: string) => Promise<void>;
  onClearWallet: () => void;
  onClose: () => void;
}

export const EntitlementModal: React.FC<Props> = ({
  wallet,
  highlightFeature,
  onRedeem,
  onClearWallet,
  onClose,
}) => {
  const [inputKey, setInputKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const neededSku: SkuCode | null = highlightFeature ? BIT_MAP[highlightFeature].minSku : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onRedeem(inputKey);
      setInputKey('');
      setFeedback({ ok: true, msg: '验真通过！对应档位的全部服务已立刻解锁（保存在本机浏览器，刷新不丢失）。' });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : '卡密校验失败' });
    } finally {
      setBusy(false);
    }
  };

  const openBuy = (code: SkuCode) => {
    const url = BUY_LINKS[code];
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setFeedback({
        ok: true,
        msg: `请在小红书 / 面包多 / 闲鱼拍下「${SKUS[code].name}（${SKUS[code].price}）」，拿到以 CV26- 开头的卡密后粘贴到上方即可秒解锁。`,
      });
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>3 档服务一目了然 · 买了哪档就精准解锁哪档</div>
            <h2 style={{ fontFamily: 'var(--serif)', fontSize: 26, margin: '4px 0 4px' }}>卡密离线激活 & 服务档位</h2>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              当前状态：<strong style={{ color: 'var(--ink)' }}>{highestTierLabel(wallet)}</strong> · 买断一次，本机离线无限次生成
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose}>关闭</button>
        </div>

        <div className="try-first-banner">
          <strong>先试后买更安心：</strong>建议先在主页面免费导入你的聊天记录，确认排版、反差和人格签效果满意后再拍卡密；离线虚拟卡密一经签发不支持退换，但永久有效且支持无限次本地生成。
        </div>

        {/* 离线卡密激活区 */}
        <form className="redeem-bar" onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder="粘贴你的卡密，例如 CV26-PRO-..."
            value={inputKey}
            onChange={(e) => setInputKey(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="btn-accent" disabled={busy || !inputKey.trim()}>
            {busy ? '离线验真中…' : '立即解锁'}
          </button>
        </form>

        {feedback && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              fontSize: 12.5,
              marginBottom: 10,
              background: feedback.ok ? '#E8F5F1' : '#FDECEC',
              color: feedback.ok ? '#1F5C4F' : '#9B2626',
            }}
          >
            {feedback.msg}
          </div>
        )}

        {wallet.licenses.length > 0 && (
          <div style={{ background: 'var(--blank)', borderRadius: 10, padding: '9px 12px', fontSize: 12, marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>本机已激活 {wallet.licenses.length} 张卡密：</strong>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '3px 9px', fontSize: 11 }}
                onClick={onClearWallet}
              >
                清除本机卡密
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {wallet.licenses.map((lic) => (
                <span key={`${lic.sku}-${lic.serial}`} className="ok-tag">
                  ✓ {lic.skuName}（#{lic.serial.toString().slice(-4)}）
                </span>
              ))}
            </div>
          </div>
        )}

        {/* 3 档极简服务卡片 */}
        <div className="sku-grid">
          {SKU_LIST.map((sku) => {
            const owned = hasSku(wallet, sku.code);
            const isFocus = neededSku === sku.code || (!neededSku && sku.code === 'PRO');
            return (
              <div key={sku.code} className={`sku-card ${isFocus ? 'featured' : ''} ${owned ? 'owned' : ''}`}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                    <strong style={{ fontSize: 15.5 }}>{sku.name}</strong>
                    <span className={owned ? 'ok-tag' : 'lock-tag'}>{owned ? '已解锁 ✓' : sku.badge}</span>
                  </div>
                  <div className="sku-price">{sku.price}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', margin: '4px 0 12px' }}>{sku.tagline}</div>
                  <ul className="sku-list">
                    {sku.highlights.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  className={owned ? 'btn-ghost' : 'btn-accent'}
                  style={{ width: '100%' }}
                  onClick={() => openBuy(sku.code)}
                >
                  {owned ? '该档位已解锁 ✓' : `获取 ${sku.name}（${sku.price}）`}
                </button>
              </div>
            );
          })}
        </div>

        {/* 3 档精确状态对照表 */}
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 20 }}>3 档服务解锁状态</div>
        <table className="ent-table">
          <thead>
            <tr>
              <th style={{ width: '20%' }}>服务档位</th>
              <th>包含内容</th>
              <th style={{ width: '12%' }}>价格</th>
              <th style={{ width: '15%' }}>当前状态</th>
            </tr>
          </thead>
          <tbody>
            {SKU_LIST.map((sku) => {
              const unlocked = hasSku(wallet, sku.code);
              const isFocus = neededSku === sku.code;
              return (
                <tr key={sku.code} style={isFocus ? { background: 'var(--accent-pale)' } : undefined}>
                  <td><strong>{sku.name}</strong></td>
                  <td style={{ color: 'var(--muted)', lineHeight: 1.55 }}>{sku.summary}</td>
                  <td><strong>{sku.price}</strong></td>
                  <td>
                    <span className={unlocked ? 'ok-tag' : 'lock-tag'}>
                      {unlocked ? '已解锁 ✓' : '未购买 🔒'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
