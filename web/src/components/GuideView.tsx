import React from 'react';
import { SAMPLE_CSV_TEMPLATE } from '../lib/parser';
import { downloadBytes } from '../lib/canvasExport';

interface Props {
  onJumpToPaste: () => void;
  onLoadDemo: (rel: '情侣' | '朋友' | '家人' | '同事') => void;
}

export const GuideView: React.FC<Props> = ({ onJumpToPaste, onLoadDemo }) => {
  const downloadTemplate = () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const body = new TextEncoder().encode(SAMPLE_CSV_TEMPLATE);
    const merged = new Uint8Array(bom.length + body.length);
    merged.set(bom, 0);
    merged.set(body, bom.length);
    downloadBytes(merged, 'chatviz-标准导入模板.csv', 'text/csv;charset=utf-8');
  };

  return (
    <div className="guide-page">
      <div className="guide-hero">
        <span className="guide-eyebrow">USER GUIDE · 3 分钟上手</span>
        <h2 className="guide-title">怎么把聊天记录导进来？</h2>
        <p className="guide-lead">
          不用装任何软件，也不用把记录发给别人。无论你用的是 QQ、Telegram、WhatsApp，还是自己整理好的表格/文本，
          只要按下面对应方式拿到文件，拖进左侧框里就能在浏览器本机出图。
        </p>
        <div className="guide-quick-actions">
          <button type="button" className="btn-accent" onClick={onJumpToPaste}>
            手机 / 懒人：直接粘贴一段文字试试
          </button>
          <button type="button" className="btn-ghost" onClick={downloadTemplate}>
            下载标准 CSV 模板
          </button>
          <button type="button" className="btn-ghost" onClick={() => onLoadDemo('情侣')}>
            先用内置示例体验
          </button>
        </div>
      </div>

      <div className="guide-grid">
        {/* 01 QQ */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">01</span>
            <div>
              <h3>QQ 电脑版（官方自带，最简单）</h3>
              <span className="guide-badge">原生支持 · 无需第三方工具</span>
            </div>
          </div>
          <ol className="guide-steps">
            <li>在电脑上登录 QQ，左下角点击 <b>「更多」→「消息管理器」</b>。</li>
            <li>在左侧找到你要做报告的好友，右键他的名字，选择 <b>「导出消息记录」</b>。</li>
            <li>保存类型选择 <b>文本文件（*.txt）</b>，导出后直接把 `.txt` 文件拖进左侧导入框即可自动识别。</li>
          </ol>
          <div className="guide-tip">提示：如果生成后发现「我」和「对方」名字反了，点左侧的「互换你我」按钮 1 秒修正。</div>
        </article>

        {/* 02 Telegram & WhatsApp */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">02</span>
            <div>
              <h3>Telegram / WhatsApp（官方导出）</h3>
              <span className="guide-badge">官方原生 · 自动识别</span>
            </div>
          </div>
          <ol className="guide-steps">
            <li><b>Telegram 桌面端</b>：打开私聊窗口 → 右上角 `⋮` → <b>Export chat history</b> → 格式选 <b>JSON</b>（取消勾选图片视频速度更快）→ 拖入生成的 `result.json`。</li>
            <li><b>WhatsApp</b>：打开聊天 → 更多 → <b>导出聊天（不含媒体）</b> → 把导出的 `.txt` 文件直接拖进来即可。</li>
          </ol>
        </article>

        {/* 03 其他本地导出 CSV / JSON */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">03</span>
            <div>
              <h3>其他聊天软件的本地导出文件（CSV / JSON）</h3>
              <span className="guide-badge">自动兼容主流列名</span>
            </div>
          </div>
          <p className="guide-p">
            为遵守各平台合规规范，本站<strong>仅做浏览器本地可视化渲染，不提供任何第三方软件的提取或解密工具</strong>。
            如果你已通过官方渠道或个人本地备份工具导出为 CSV / JSON，无需手动改表头，直接拖入即可：
          </p>
          <ul className="guide-bullets">
            <li><b>CSV 自动识别列名</b>：时间（`时间 / StrTime / CreateTime / timestamp`）、发送方（`发送方 / IsSender / isSend / sender`）、类型（`类型 / Type / kind`）、内容（`内容 / StrContent / text`）。</li>
            <li><b>JSON 自动识别结构</b>：支持标准 `chatviz/v1` 对象或消息数组，含 `ts / sender / kind / text / duration` 字段。</li>
          </ul>
          <button type="button" className="btn-ghost" style={{ marginTop: 8 }} onClick={downloadTemplate}>
            下载标准 CSV 模板（Excel 可直接打开编辑）
          </button>
        </article>

        {/* 04 手机直接粘贴 */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">04</span>
            <div>
              <h3>手边没电脑？直接粘贴聊天文字</h3>
              <span className="guide-badge">10 秒极速体验</span>
            </div>
          </div>
          <p className="guide-p">
            点左侧导入区的 <b>「直接粘贴文本」</b>，按下面任意一种常见格式粘贴（每条一行），点「立即本地解析」即可生成报告：
          </p>
          <pre className="guide-code">{`2026-09-20 22:15:03 我: 今天累死了
2026-09-20 22:15:11 你: 摸摸头，早点睡
2026-09-20 22:30:00 我: 晚安
2026-09-20 23:18:42 你: 你睡了吗我刚看完一集`}</pre>
        </article>
      </div>

      {/* 05 隐私与零上传自证 */}
      <section className="guide-trust-box">
        <div className="guide-card-head" style={{ marginBottom: 10 }}>
          <span className="guide-step-num" style={{ background: '#E7F4F0', color: '#215E51' }}>安全</span>
          <div>
            <h3>如何亲眼验证「我的聊天记录绝没有上传」？</h3>
            <span className="guide-badge" style={{ background: '#E7F4F0', color: '#215E51' }}>浏览器硬件级阻断外发 · connect-src 'none'</span>
          </div>
        </div>
        <div className="guide-trust-grid">
          <div>
            <strong>方法一：断网测试（最直观）</strong>
            <p>页面打开后，直接关掉电脑 Wi-Fi 或开启手机飞行模式，再把聊天文件拖进来、生成长图和朋友圈 6 图——全程照常出图，证明 100% 在你本机计算。</p>
          </div>
          <div>
            <strong>方法二：按 F12 看 Network 面板</strong>
            <p>本站不仅没有后端上传接口，还在服务器 HTTP 安全头中配置了 <code>Content-Security-Policy: connect-src 'none'</code>——由浏览器内核物理级禁止本页发出任何数据请求。</p>
          </div>
          <div>
            <strong>方法三：发朋友圈前开启脱敏</strong>
            <p>朋友圈 6 图默认将你们的专属昵称/口头禅自动打码成 <code>■</code>，日期默认只写到月（如「9 月」），保护时间线与个人隐私。</p>
          </div>
        </div>
      </section>

      {/* 06 FAQ */}
      <section className="guide-faq">
        <h3 style={{ fontFamily: 'var(--serif)', fontSize: 20, margin: '0 0 14px' }}>常见问题</h3>
        <div className="faq-list">
          <details open>
            <summary>导入后「我」和「对方」说的话反了怎么办？</summary>
            <p>点左侧第 1 块底部的「互换你我」按钮，所有统计数字、回复速度、先开口、谁更多都会立刻重新计算并翻转。</p>
          </details>
          <details>
            <summary>这 3 个档位（¥9.9 / ¥19.9 / ¥29.9）怎么选？以后能升级吗？</summary>
            <p>只想发朋友圈 6 图和存高清长图选 ¥9.9 轻享版；想给对象发可以点开互动的离线网页报告 + 用 5 套高级配色选 ¥19.9 完整版；想打印成 2026 实体纪念册送礼选 ¥29.9 典藏礼盒版。后续输入更高档位卡密可直接无缝升级。</p>
          </details>
          <details>
            <summary>换电脑或清除了浏览器缓存，卡密还能用吗？</summary>
            <p>可以！你的卡密是一串以 <code>CV26-</code> 开头的永久离线凭证，妥善保存后，在任何电脑/手机打开本页面重新粘贴即可立即恢复对应的全部服务。</p>
          </details>
          <details>
            <summary>支持超过 10 万条的大文件吗？</summary>
            <p>支持！单个文件最高支持 80MB / 60 万条消息，全部在浏览器内存秒级完成计算。超过 20 万条时建议优先在电脑浏览器操作，出图更顺滑。</p>
          </details>
        </div>
      </section>
    </div>
  );
};
