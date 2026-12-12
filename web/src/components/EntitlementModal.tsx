import React, { useState } from 'react';
import {
  ENTITLEMENTS,
  hasEntitlement,
  highestTierLabel,
  SKUS,
  type EntitlementKey,
  type SkuCode,
  type WalletState,
} from '../lib/license';

// 哥在面包多 / 闲鱼上架后，把对应商品购买链接填到这里即可一键直跳自动发卡密
export const BUY_LINKS: Record<SkuCode, string> = {
  LITE: '',
  PRO: '',
  GIFT: '',
  ADD_HTML: '',
  ADD_THEMES: '',
  ADD_GIFT: '',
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

  const neededSku = highlightFeature
    ? ENTITLEMENTS.find((e) => e.key === highlightFeature)?.minSku ?? 'PRO'
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onRedeem(inputKey);
      setInputKey('');
      setFeedback({ ok: true, msg: '验真通过！对应服务的全部权益已立刻解锁（保存在本机浏览器，刷新不丢失）。' });
    } catch (err) {
      setFeedback({ ok: false, msg: err instanceof Error ? err.message : '卡密校验失败' });
    } finally {
      setBusy(false);
    }
  };

  const mainSkus: SkuCode[] = ['LITE', 'PRO', 'GIFT'];
  const addonSkus: SkuCode[] = ['ADD_HTML', 'ADD_THEMES', 'ADD_GIFT'];

  const openBuy = (code: SkuCode) => {
    const url = BUY_LINKS[code];
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setFeedback({
        ok: true,
        msg: `请联系作者或在小红书 / 面包多 / 闲鱼拍下「${SKUS[code].name}（${SKUS[code].price}）」，获取以 CV26- 开头的卡密后粘贴到上方即可秒解锁。`,
      });
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>按需解锁 · 买了什么服务，就精准获得什么服务</div>
            <h2 style={{ fontFamily: 'var(--serif)', fontSize: 26, margin: '4px 0 4px' }}>卡密离线激活 & 服务权益对照</h2>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              当前状态：<strong style={{ color: 'var(--ink)' }}>{highestTierLabel(wallet)}</strong> · 支持多张卡密叠加（如先买轻享版，后续可补单项包或升级）
            </div>
          </div>
          <button className="btn-ghost" onClick={onClose}>关闭</button>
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
            {busy ? '离线验真中…' : '立即解锁对应服务'}
          </button>
        </form>

        {feedback && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              fontSize: 12.5,
              marginBottom: 10,
              background: feedback.ok ? '#E7F4F0' : '#FDECEC',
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

        {/* 3 档主套餐 */}
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 12 }}>方案档位（买断一次，本机无限次生成）</div>
        <div className="sku-grid">
          {mainSkus.map((code) => {
            const sku = SKUS[code];
            const owned = (wallet.mask & sku.mask) === sku.mask;
            const isNeeded = neededSku === code;
            return (
              <div key={code} className={`sku-card ${code === 'PRO' || isNeeded ? 'featured' : ''} ${owned ? 'owned' : ''}`}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 15 }}>{sku.name}</strong>
                    <span className={owned ? 'ok-tag' : 'lock-tag'}>{owned ? '已拥有 ✓' : sku.badge}</span>
                  </div>
                  <div className="sku-price">{sku.price}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', margin: '4px 0 10px' }}>{sku.tagline}</div>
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
                  onClick={() => openBuy(code)}
                >
                  {owned ? '该档位服务已全部解锁' : `获取 ${sku.name} 卡密`}
                </button>
              </div>
            );
          })}
        </div>

        {/* 3 个单项加购包 */}
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 18 }}>单项服务加购包（可与已有卡密叠加）</div>
        <div className="sku-grid">
          {addonSkus.map((code) => {
            const sku = SKUS[code];
            const owned = (wallet.mask & sku.mask) === sku.mask;
            return (
              <div key={code} className={`sku-card ${owned ? 'owned' : ''}`} style={{ padding: 13 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, minHeight: 38 }}>
                    <strong style={{ fontSize: 13.5, lineHeight: 1.35 }}>{sku.name}</strong>
                    <span style={{ fontWeight: 700, color: 'var(--accent)', whiteSpace: 'nowrap' }}>{sku.price}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>{sku.tagline}</div>
                </div>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ width: '100%' }}
                  disabled={owned}
                  onClick={() => openBuy(code)}
                >
                  {owned ? '已解锁 ✓' : '获取单项加购卡密'}
                </button>
              </div>
            );
          })}
        </div>

        {/* 9 项原子权益精确对照表 */}
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 20 }}>全部 9 项服务精确解锁状态</div>
        <table className="ent-table">
          <thead>
            <tr>
              <th>服务项目</th>
              <th>包含内容</th>
              <th>所需最低档位</th>
              <th>当前状态</th>
            </tr>
          </thead>
          <tbody>
            {ENTITLEMENTS.map((ent) => {
              const unlocked = hasEntitlement(wallet, ent.key);
              const isFocus = highlightFeature === ent.key;
              return (
                <tr key={ent.key} style={isFocus ? { background: 'var(--accent-pale)' } : undefined}>
                  <td><strong>{ent.name}</strong></td>
                  <td style={{ color: 'var(--muted)' }}>{ent.shortDesc}</td>
                  <td>{SKUS[ent.minSku].name}（{SKUS[ent.minSku].price}）</td>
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
