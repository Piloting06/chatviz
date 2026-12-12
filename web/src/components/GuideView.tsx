import React, { useState } from 'react';
import { downloadBytes } from '../lib/canvasExport';
import { HELPER_SCRIPT_FILENAME, HELPER_SCRIPT_SOURCE } from '../lib/helperScript';
import { SAMPLE_CSV_TEMPLATE } from '../lib/parser';

interface Props {
  onJumpToPaste: () => void;
  onJumpToUpload: () => void;
  onLoadDemo: (rel: '情侣' | '朋友' | '家人' | '同事') => void;
}

export const GuideView: React.FC<Props> = ({ onJumpToPaste, onJumpToUpload, onLoadDemo }) => {
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const downloadTemplate = () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const body = new TextEncoder().encode(SAMPLE_CSV_TEMPLATE);
    const merged = new Uint8Array(bom.length + body.length);
    merged.set(bom, 0);
    merged.set(body, bom.length);
    downloadBytes(merged, 'chatviz-标准导入模板.csv', 'text/csv;charset=utf-8');
  };

  const downloadHelperScript = () => {
    const bytes = new TextEncoder().encode(HELPER_SCRIPT_SOURCE);
    downloadBytes(bytes, HELPER_SCRIPT_FILENAME, 'text/x-python;charset=utf-8');
  };

  const copyRunCommand = async () => {
    const cmd = `python3 ${HELPER_SCRIPT_FILENAME}`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2200);
    } catch {
      setCopiedCmd(false);
    }
  };

  return (
    <div className="guide-page">
      {/* 一眼看懂 3 步怎么玩 */}
      <div className="guide-hero">
        <span className="guide-eyebrow">新手 1 分钟看懂</span>
        <h2 className="guide-title">怎么把微信 / QQ 聊天记录做成纪念册？</h2>
        <p className="guide-lead">
          全程在你自己的手机或电脑里完成，<b>不会上传任何聊天内容</b>。
          不管你是微信分几次粘贴、一次拖进多个文件，还是用下面的纯本地整理脚本打包，3 步就能出图。
        </p>

        <div className="guide-3steps">
          <div className="g3-item">
            <b>① 拿到聊天文字或文件</b>
            <span>微信合并转发 / 本地导出文件 / QQ 导出 TXT</span>
          </div>
          <div className="g3-arrow">→</div>
          <div className="g3-item">
            <b>② 粘贴或拖进首页</b>
            <span>支持一次拖多个文件、或分批连续拼接去重</span>
          </div>
          <div className="g3-arrow">→</div>
          <div className="g3-item">
            <b>③ 免费看效果再存图</b>
            <span>先看长图和朋友圈六图满意，再按需解锁高清</span>
          </div>
        </div>

        <div className="guide-quick-actions">
          <button type="button" className="btn-accent" onClick={onJumpToPaste}>
            去首页粘贴微信文字试试
          </button>
          <button type="button" className="btn-ghost" onClick={onJumpToUpload}>
            去首页拖入多个文件
          </button>
          <button type="button" className="btn-ghost" onClick={() => onLoadDemo('情侣')}>
            先看内置示例效果
          </button>
        </div>
      </div>

      <div className="guide-grid">
        {/* 01 微信：手机连续拼接 + 多文件直拖 */}
        <article className="guide-card" style={{ borderColor: 'var(--accent-light)' }}>
          <div className="guide-card-head">
            <span className="guide-step-num">01</span>
            <div>
              <h3>微信聊天记录（推荐：免装软件，支持分批拼接）</h3>
              <span className="guide-badge" style={{ background: 'var(--accent-pale)', color: 'var(--accent)' }}>
                手机电脑通用 · 自动排序去重
              </span>
            </div>
          </div>
          <ol className="guide-steps">
            <li>
              <b>手机直接拼（零软件）</b>：打开和对方的微信聊天 → 长按消息点 <b>「多选」</b> → 勾选一段聊天 → 点底部 <b>「合并转发」</b> 发到自己邮箱或文件传输助手 → 复制里面的正文。
            </li>
            <li>
              <b>一次选不完一整年？可以分批拼！</b>回到首页切到 <b>「粘贴微信文字」</b>，粘完第 1 段后，再粘第 2 段、第 3 段点 <b>「追加拼进当前记录」</b>，网页会自动按时间排好并去掉重复消息。
            </li>
            <li>
              <b>手里已有电脑导出的文件？</b>直接把 <b>`.html` / `.csv` / `.txt` / `.json`</b>（支持一次框选十几个文件！）一起拖进首页上传框，自动合并生成。
            </li>
          </ol>
          <pre className="guide-code">{`————— 2026年9月20日 —————
小林 22:15
今天累死了
阿柚 下午10:16
摸摸头，早点睡`}</pre>
          <div className="guide-tip">
            如果导入后发现「我」和「对方」说的话反了，点首页卡片里的 <b>「人物反了？点我互换」</b> 1 秒就翻回来了。
          </div>
        </article>

        {/* 02 纯本地文件合并脚本（零联网、零读微信内存） */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">02</span>
            <div>
              <h3>电脑批量整理脚本（纯本地合规小助手）</h3>
              <span className="guide-badge">零联网 · 不碰微信本体 · 透明开源单文件</span>
            </div>
          </div>
          <p className="guide-p">
            如果你手头攒了十几二十个零散的聊天记录文件（比如每个月一份 `.txt` / `.html` / `.csv`），可以下载这个纯本地 Python 小脚本，一键把整个文件夹合并成一份干净的 `chatviz-已合并.json` 再拖进网页：
          </p>
          <ol className="guide-steps">
            <li>把你的聊天文件全部放进同一个文件夹。</li>
            <li>点下方下载脚本，在终端里运行 <code>python3 {HELPER_SCRIPT_FILENAME}</code>，把文件夹拖进终端按回车。</li>
            <li>同目录会自动生成 <b>`chatviz-已合并.json`</b>，拖进首页即可秒出整年纪念册。</li>
          </ol>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <button type="button" className="btn-accent" onClick={downloadHelperScript}>
              下载本地合并脚本（.py）
            </button>
            <button type="button" className="btn-ghost" onClick={copyRunCommand}>
              {copiedCmd ? '已复制运行命令 ✓' : '复制运行命令'}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setShowScriptCode((v) => !v)}>
              {showScriptCode ? '收起脚本源码' : '展开查看全部源码'}
            </button>
          </div>
          {showScriptCode && (
            <pre className="guide-code" style={{ maxHeight: 280, overflowY: 'auto' }}>
              {HELPER_SCRIPT_SOURCE}
            </pre>
          )}
          <div className="guide-tip">
            为什么不做“自动读取微信内存/破解数据库”的脚本？因为那样既触碰微信本地加密合规红线，又会被杀毒软件当木马拦截。本脚本<b>只整理你主动放进文件夹的文件</b>，不含任何网络模块，源码全透明可自查。
          </div>
        </article>

        {/* 03 QQ 电脑版 */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">03</span>
            <div>
              <h3>QQ 电脑版（官方自带导出，最省心）</h3>
              <span className="guide-badge">原生功能 · 一键出整年 TXT</span>
            </div>
          </div>
          <ol className="guide-steps">
            <li>电脑登录 QQ，左下角点 <b>「更多」→「消息管理器」</b>。</li>
            <li>找到想做纪念册的好友，右键选择 <b>「导出消息记录」</b>。</li>
            <li>保存类型选 <b>文本文件（*.txt）</b>，直接拖进首页就能自动识别文字、图片和表情。</li>
          </ol>
        </article>

        {/* 04 Excel / CSV 模板 */}
        <article className="guide-card">
          <div className="guide-card-head">
            <span className="guide-step-num">04</span>
            <div>
              <h3>Excel / CSV 表格导入（万能兜底）</h3>
              <span className="guide-badge">自动识别中英文列名</span>
            </div>
          </div>
          <p className="guide-p">
            无论你用什么表格记录，只要包含「时间、发送方、内容」这三列，直接把 `.csv` 拖进首页就会自动识别，不需要改表头。
          </p>
          <button type="button" className="btn-ghost" style={{ marginTop: 6 }} onClick={downloadTemplate}>
            下载标准 CSV 模板（Excel 可直接打开）
          </button>
        </article>
      </div>

      {/* 安全与零上传自证 */}
      <section className="guide-trust-box">
        <div className="guide-card-head" style={{ marginBottom: 10 }}>
          <span className="guide-step-num" style={{ background: '#E7F4F0', color: '#215E51' }}>安心</span>
          <div>
            <h3>不放心隐私？用最笨的办法亲自验证</h3>
            <span className="guide-badge" style={{ background: '#E7F4F0', color: '#215E51' }}>断网照样用 · 零上传</span>
          </div>
        </div>
        <div className="guide-trust-grid">
          <div>
            <strong>1. 打开网页后直接断网</strong>
            <p>把电脑 Wi-Fi 关掉、或者手机开飞行模式，再拖进聊天记录生成长图和朋友圈六图——全程丝滑出图，100% 在你设备本地算完。</p>
          </div>
          <div>
            <strong>2. 浏览器内核级禁连外网</strong>
            <p>本站不仅没有上传接口，还通过服务器安全规则让浏览器直接封死了页面外发数据的能力，从根源杜绝偷传聊天记录。</p>
          </div>
          <div>
            <strong>3. 发圈前自动帮你打码</strong>
            <p>「朋友圈六图」默认把专属称呼和敏感词自动替换成 <code>■</code>，日期只写到月份，放心晒图不露隐私。</p>
          </div>
        </div>
      </section>

      {/* 常见问题 */}
      <section className="guide-faq">
        <h3 style={{ fontFamily: 'var(--serif)', fontSize: 20, margin: '0 0 14px' }}>常见疑问</h3>
        <div className="faq-list">
          <details open>
            <summary>免费版和 ¥9.9 / ¥19.9 / ¥29.9 到底差在哪？</summary>
            <p>
              <b>免费版</b>可以导入真实聊天记录、完整看长图和人格签，也能存一张带水印预览图；
              <b>¥9.9 轻享版</b>去掉水印并解锁朋友圈 6 张高清脱敏图；
              <b>¥19.9 完整版</b>多出全 5 套主题配色、发给对方点开互动的网页版、以及 10+ 张拆开的单图；
              <b>¥29.9 典藏礼盒版</b>再多出小红书 9:16 竖屏封面、可打印装订的 A5 实体纪念册和自定义大事件。
            </p>
          </details>
          <details>
            <summary>一次买断之后能用几次？换份聊天记录还能用吗？</summary>
            <p>永久有效、不限次数！卡密激活在当前浏览器里，你可以给对象、闺蜜、爸妈反复导入生成，不会按次扣费。</p>
          </details>
          <details>
            <summary>大文件会卡吗？最多支持多少条消息？</summary>
            <p>单个或合并后支持到 80MB / 60 万条消息。如果超过 20 万条，建议用电脑浏览器操作，出图更流畅。</p>
          </details>
        </div>
      </section>
    </div>
  );
};
