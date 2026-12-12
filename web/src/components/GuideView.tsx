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
        <h2 className="guide-title">微信 / QQ 聊天记录怎么导进来？</h2>
        <p className="guide-lead">
          不用把聊天记录发给陌生人代跑。无论你用微信（合并转发文本 / 本地备份的 HTML、CSV、JSON、TXT）、
          QQ 电脑版，还是自己整理的 Excel / CSV 表格，只要把文本粘进来或把文件拖进左侧，就能在浏览器本机离线出图。
        </p>
        <div className="guide-quick-actions">
          <button type="button" className="btn-accent" onClick={onJumpToPaste}>
            微信手机用户：直接粘贴合并转发文本试试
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
        {/* 01 微信 */}
        <article className="guide-card" style={{ borderColor: 'var(--accent-light)' }}>
          <div className="guide-card-head">
            <span className="guide-step-num">01</span>
            <div>
              <h3>微信聊天记录怎么导入？（最常用 · 两种方式）</h3>
              <span className="guide-badge" style={{ background: 'var(--accent-pale)', color: 'var(--accent)' }}>
                免工具粘贴体验 + 支持 HTML / CSV / JSON / TXT
              </span>
            </div>
          </div>
          <ol className="guide-steps">
            <li>
              <b>方式 A · 手机免工具 1 分钟体验（微信官方功能）</b>：打开和对方的微信聊天 → 长按消息点 <b>「多选」</b> → 勾选一段聊天 → 点底部 <b>「合并转发」</b> 发到自己的邮箱（或文件传输助手）→ 复制邮件里的带日期正文，切到左侧 <b>「直接粘贴文字」</b> 粘贴即可自动解析。
            </li>
            <li>
              <b>方式 B · 完整一整年大批量记录</b>：若你已在电脑端用个人本地备份方式整理出 <b>`.html` / `.csv` / `.json` / `.txt`</b> 文件，直接拖进左侧导入框即可自动识别，无需手动改表头（自动兼容 `StrTime / IsSender / StrContent` 等常见导出列名及 HTML 结构）。
            </li>
          </ol>
          <pre className="guide-code">{`————— 2026年9月20日 —————
小林 22:15
今天累死了
阿柚 下午10:16
摸摸头，早点睡`}</pre>
          <div className="guide-tip">
            合规说明：本站仅提供纯浏览器本地离线可视化排版，不提供、不分发任何第三方软件的提取或破解工具。导入后若你我顺序反了，点左侧「互换你我」1 秒翻转。
          </div>
        </article>

        {/* 02 QQ */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">02</span>
            <div>
              <h3>QQ 电脑版（官方自带导出，最省心）</h3>
              <span className="guide-badge">官方原生支持 · 无需任何额外工具</span>
            </div>
          </div>
          <ol className="guide-steps">
            <li>在电脑上登录 QQ，左下角点击 <b>「更多」→「消息管理器」</b>。</li>
            <li>在左侧找到你要做报告的好友，右键他的名字，选择 <b>「导出消息记录」</b>。</li>
            <li>保存类型选择 <b>文本文件（*.txt）</b>，导出后直接把 `.txt` 文件拖进左侧导入框即可自动识别。</li>
          </ol>
          <div className="guide-tip">提示：QQ 导出的多行消息、`[图片]`、`[表情]` 都会自动归类统计，适合校园情侣和铁子直接跑整年记录。</div>
        </article>

        {/* 03 通用 CSV / JSON 模板 */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">03</span>
            <div>
              <h3>通用 CSV / Excel 表格与标准 JSON</h3>
              <span className="guide-badge">自动识别常见列名 · Excel 可编辑</span>
            </div>
          </div>
          <p className="guide-p">
            如果你有其他本地备份表格或整理好的文本，只要包含时间和发送方列即可零配置拖入：
          </p>
          <ul className="guide-bullets">
            <li><b>CSV 自动识别列名</b>：时间（`时间 / StrTime / CreateTime / timestamp`）、发送方（`发送方 / IsSender / isSend / sender`）、类型（`类型 / Type / kind`）、内容（`内容 / StrContent / text`）。</li>
            <li><b>JSON 自动识别结构</b>：支持标准 `chatviz/v1` 对象或消息数组，含 `ts / sender / kind / text / duration` 字段。</li>
          </ul>
          <button type="button" className="btn-ghost" style={{ marginTop: 10 }} onClick={downloadTemplate}>
            下载标准 CSV 模板（Excel 可直接打开）
          </button>
        </article>

        {/* 04 手机直接粘贴 */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">04</span>
            <div>
              <h3>手边没电脑？手机 10 秒粘贴体验</h3>
              <span className="guide-badge">无需文件 · 复制即出图</span>
            </div>
          </div>
          <p className="guide-p">
            点击左侧导入区的 <b>「直接粘贴文字」</b>，把微信合并转发的正文，或按「日期 时间 昵称: 内容」格式整理好的几段话粘贴进去，点「立即本地解析」即可体验全部图表和双人人格签：
          </p>
          <pre className="guide-code">{`2026-09-20 22:15:03 我: 今天累死了
2026-09-20 22:15:11 你: 摸摸头，早点睡
2026-09-20 22:30:00 我: 晚安
2026-09-20 23:18:42 你: 你睡了吗我刚看完一集`}</pre>
        </article>
      </div>

      {/* 安全与零上传自证 */}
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

      {/* FAQ */}
      <section className="guide-faq">
        <h3 style={{ fontFamily: 'var(--serif)', fontSize: 20, margin: '0 0 14px' }}>常见问题</h3>
        <div className="faq-list">
          <details open>
            <summary>为什么网页不能直接一键读取手机/电脑上的微信？</summary>
            <p>一方面浏览器出于隐私沙箱机制本身无权直接读取本机软件数据库；另一方面微信没有官方导出接口，为守住合规底线本站绝不内置或分发解密工具。你可以用微信自带的「多选→合并转发」粘贴体验，或直接拖入自己本机导出的 HTML / CSV / JSON / TXT。</p>
          </details>
          <details>
            <summary>导入后「我」和「对方」说的话反了怎么办？</summary>
            <p>点左侧第 1 块底部的「互换你我」按钮，所有统计数字、人格签、回复速度、先开口、谁更多都会立刻重新计算并翻转。</p>
          </details>
          <details>
            <summary>这 3 个档位（¥9.9 / ¥19.9 / ¥29.9）怎么选？以后能升级吗？</summary>
            <p>只想发朋友圈 6 图和存高清长图选 ¥9.9 轻享版；想给对象发可以点开互动的离线网页报告 + 用 5 套高级配色选 ¥19.9 完整版；想打印成 2026 实体纪念册送礼选 ¥29.9 典藏礼盒版。后续输入更高档位卡密可直接无缝升级。</p>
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
