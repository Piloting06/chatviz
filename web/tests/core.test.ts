import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { buildReport, type StoryConfig } from '../src/lib/analytics';
import { buildStandaloneInteractiveHtml } from '../src/lib/htmlExport';
import { computeWalletMask, hasEntitlement, verifyLicenseKey, type WalletState } from '../src/lib/license';
import { makeSampleChat, mergeParsedChats, parseChatContent, swapChatSenders } from '../src/lib/parser';
import { buildZip } from '../src/lib/zip';

const KEYGEN = path.resolve(import.meta.dirname, '../../tools/keygen.py');

function mintKey(sku: string): string {
  return execFileSync('python3', [KEYGEN, '--sku', sku, '--count', '1'], { encoding: 'utf-8' }).trim();
}

test('Python ECDSA 签发与浏览器 Web Crypto 离线验真 + 3 档精准权益对照', async () => {
  const liteKey = mintKey('LITE');
  const proKey = mintKey('PRO');
  const giftKey = mintKey('GIFT');

  const lite = await verifyLicenseKey(liteKey);
  assert.equal(lite.sku, 'LITE');
  const wLite: WalletState = { licenses: [lite], mask: computeWalletMask([lite]) };
  assert.equal(hasEntitlement(wLite, 'hd_poster'), true);
  assert.equal(hasEntitlement(wLite, 'moments_6'), true);
  assert.equal(hasEntitlement(wLite, 'interactive_html'), false);
  assert.equal(hasEntitlement(wLite, 'all_themes'), false);
  assert.equal(hasEntitlement(wLite, 'keepsake_pdf'), false);

  // 升级 PRO（¥19.9）：解锁交互 HTML + 全 5 套主题 + 分节单卡 + 自定义页脚，礼盒专属项保持锁定
  const pro = await verifyLicenseKey(proKey);
  const wPro: WalletState = { licenses: [lite, pro], mask: computeWalletMask([lite, pro]) };
  assert.equal(hasEntitlement(wPro, 'interactive_html'), true);
  assert.equal(hasEntitlement(wPro, 'all_themes'), true);
  assert.equal(hasEntitlement(wPro, 'section_cards'), true);
  assert.equal(hasEntitlement(wPro, 'keepsake_pdf'), false);

  // GIFT（¥29.9）典藏礼盒全解锁
  const gift = await verifyLicenseKey(giftKey);
  const wGift: WalletState = { licenses: [gift], mask: computeWalletMask([gift]) };
  assert.equal(hasEntitlement(wGift, 'keepsake_pdf'), true);
  assert.equal(hasEntitlement(wGift, 'vertical_cover'), true);
  assert.equal(hasEntitlement(wGift, 'custom_story'), true);

  // 篡改任意字符必须验真失败
  const tampered = liteKey.slice(0, -1) + (liteKey.endsWith('A') ? 'B' : 'A');
  await assert.rejects(() => verifyLicenseKey(tampered), /校验未通过|损坏|长度/);
});

test('多格式聊天记录本地解析（JSON / 中文表头 CSV / 纯文本 TXT / 互换你我）', () => {
  const jsonChat = parseChatContent(
    JSON.stringify({
      me: '我',
      them: '你',
      messages: [
        { ts: 1775001600, sender: 'me', kind: 'text', text: '早安', duration: 0 },
        { ts: 1775001615, sender: 'them', kind: 'sticker', text: '', duration: 0 },
      ],
    }),
    'demo.json',
  );
  assert.equal(jsonChat.messages.length, 2);
  assert.equal(jsonChat.messages[0].sender, 'me');
  assert.equal(swapChatSenders(jsonChat).messages[0].sender, 'them');

  const csvChat = parseChatContent(
    '时间,发送方,类型,内容,时长\n2026-09-20 22:00:00,我,text,晚安,0\n2026-09-20 22:01:00,对方,call,通话时长 05:30,0\n',
    'demo.csv',
  );
  assert.equal(csvChat.messages.length, 2);
  assert.equal(csvChat.messages[1].kind, 'call');
  assert.equal(csvChat.messages[1].duration, 330);

  const txtChat = parseChatContent(
    '2026-09-20 21:00:00 我: 吃饭了吗\n2026-09-20 21:00:12 小明: 吃啦\n',
    'demo.txt',
  );
  assert.equal(txtChat.messages.length, 2);
  assert.equal(txtChat.messages[1].sender, 'them');

  // QQ 电脑版官方多行 TXT 导出
  const qqTxt = parseChatContent(
    '消息记录（此消息记录为文本格式）\n================================================================\n' +
      '2026-09-20 22:10:00 小林(123456)\n晚安呀\n' +
      '2026-09-20 22:10:15 阿柚(654321)\n[图片]\n还没睡呢\n',
    'qq-chat.txt',
  );
  assert.equal(qqTxt.messages.length, 2);
  assert.equal(qqTxt.detectedFormat, 'QQ 官方 TXT 导出');
  assert.equal(qqTxt.messages[0].text, '晚安呀');

  // Telegram 官方 result.json
  const tgJson = parseChatContent(
    JSON.stringify({
      name: 'Alice',
      type: 'personal_chat',
      messages: [
        { type: 'message', date_unixtime: '1775001600', from: 'Me', text: '早安' },
        { type: 'message', date_unixtime: '1775001620', from: 'Alice', text: ['早安', { type: 'bold', text: '呀' }] },
      ],
    }),
    'result.json',
  );
  assert.equal(tgJson.messages.length, 2);
  assert.equal(tgJson.detectedFormat, 'Telegram 官方 JSON');
  assert.equal(tgJson.messages[1].text, '早安呀');

  // WhatsApp 官方 TXT + 主流本地导出 CSV 列名（StrTime / IsSender / StrContent / Type）
  const waTxt = parseChatContent(
    '[2026/09/20, 21:00:00] Me: hi\n[2026/09/20, 21:00:08] Bob: hello\n',
    'wa.txt',
  );
  assert.equal(waTxt.messages.length, 2);

  const thirdPartyCsv = parseChatContent(
    'StrTime,IsSender,Type,StrContent\n2026-09-20 20:00:00,1,1,你好呀\n2026-09-20 20:00:10,0,47,[动画表情]\n',
    'export.csv',
  );
  assert.equal(thirdPartyCsv.messages.length, 2);
  assert.equal(thirdPartyCsv.messages[0].sender, 'me');
  assert.equal(thirdPartyCsv.messages[1].kind, 'sticker');

  // 微信合并转发到邮箱 / 复制文本格式
  const wxForward = parseChatContent(
    '小林与阿柚的聊天记录\n————— 2026年9月20日 —————\n小林 22:15\n今天累死了\n阿柚 下午10:16\n摸摸头早点睡\n小林 22:30\n晚安\n',
    'wechat-forward.txt',
  );
  assert.equal(wxForward.messages.length, 3);
  assert.equal(wxForward.detectedFormat, '微信合并转发文本');
  assert.equal(wxForward.messages[2].text, '晚安');

  // 微信本地导出 HTML（块级结构 + 表格结构）
  const wxHtmlBlock = parseChatContent(
    '<!doctype html><html><head><title>聊天记录</title><script>alert(1)</script></head><body>' +
      '<div>2026年9月20日</div><div>小林 22:15</div><div><p>到家了吗</p></div>' +
      '<div>阿柚 22:16</div><div><p>刚进门 &amp; 准备洗澡</p></div></body></html>',
    'wechat-export.html',
  );
  assert.equal(wxHtmlBlock.messages.length, 2);
  assert.equal(wxHtmlBlock.detectedFormat, '微信导出 HTML');
  assert.equal(wxHtmlBlock.messages[1].text, '刚进门 & 准备洗澡');

  const wxHtmlTable = parseChatContent(
    '<html><body><table><tr><th>时间</th><th>发送方</th><th>内容</th></tr>' +
      '<tr><td>2026-09-20 21:00:00</td><td>我</td><td>吃晚饭没</td></tr>' +
      '<tr><td>2026-09-20 21:00:15</td><td>对方</td><td>刚吃饱</td></tr></table></body></html>',
    'wechat-table.html',
  );
  assert.equal(wxHtmlTable.messages.length, 2);
  assert.equal(wxHtmlTable.messages[0].sender, 'me');

  // 微信分批合并转发连续拼接 + 自动发送方对齐 + 去重排序
  const part1 = parseChatContent(
    '————— 2026年9月20日 —————\n小林 22:15\n今天累死了\n阿柚 22:16\n摸摸头早点睡\n',
    'part1.txt',
  );
  const part2 = parseChatContent(
    '————— 2026年9月20日 —————\n阿柚 22:16\n摸摸头早点睡\n小林 22:30\n晚安\n',
    'part2.txt',
  );
  const { merged, added, deduped } = mergeParsedChats(part1, part2, 2);
  assert.equal(merged.messages.length, 3);
  assert.equal(added, 1);
  assert.equal(deduped, 1);
  assert.equal(merged.messages[2].sender, 'me');
  assert.equal(merged.messages[2].text, '晚安');
});

test('多关系分析、脱敏分享与单文件离线 HTML 零外链校验', () => {
  const baseCfg: StoryConfig = {
    relation: '情侣',
    theme: '',
    them: '',
    title: '',
    together: '2026-09-22',
    eventLabel: '',
    nicknames: ['小土豆'],
    catchphrases: ['嘿嘿'],
    shiftWords: ['宝宝', '小土豆'],
    mask: ['绝密暗号'],
    customHooks: [],
    customEvents: [],
    cta: '',
    hideCta: false,
    shareMode: true,
    hideDates: true,
    annual2026: true,
  };

  for (const rel of ['情侣', '朋友', '家人', '同事'] as const) {
    const rep = buildReport(makeSampleChat(rel, 90, 7), { ...baseCfg, relation: rel });
    assert.ok(rep.sectionOrder.length >= 5, `${rel} sections`);
    assert.ok(rep.hooks.length >= 2, `${rel} hooks`);
    assert.ok(rep.personas.me.length >= 2 && rep.personas.them.length >= 2, `${rel} personas`);
  }

  const couple = buildReport(makeSampleChat('情侣', 125, 7), baseCfg);
  const html = buildStandaloneInteractiveHtml(couple);
  assert.ok(html.includes('<!doctype html>'));
  assert.equal(html.includes('小土豆'), false, 'shareMode HTML 源码不应包含未打码专属词');
  assert.equal(html.includes('绝密暗号'), false);
  assert.equal(html.replaceAll('http://www.w3.org/2000/svg', '').includes('http://'), false);
  assert.equal(html.includes('https://'), false);
});

test('零依赖 ZIP 打包器生成标准 PKZIP 字节流', () => {
  const bytes = buildZip([
    { name: '01-cover.txt', data: new TextEncoder().encode('hello') },
    { name: '02-calendar.txt', data: new TextEncoder().encode('world') },
  ]);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4b); // K
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);
  assert.ok(bytes.length > 100);
});
