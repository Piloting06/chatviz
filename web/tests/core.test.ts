import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { buildReport, type StoryConfig } from '../src/lib/analytics';
import { buildStandaloneInteractiveHtml } from '../src/lib/htmlExport';
import { computeWalletMask, hasEntitlement, verifyLicenseKey, type WalletState } from '../src/lib/license';
import { makeSampleChat, parseChatContent, swapChatSenders } from '../src/lib/parser';
import { buildZip } from '../src/lib/zip';

const KEYGEN = path.resolve(import.meta.dirname, '../../tools/keygen.py');

function mintKey(sku: string): string {
  return execFileSync('python3', [KEYGEN, '--sku', sku, '--count', '1'], { encoding: 'utf-8' }).trim();
}

test('Python ECDSA 签发与浏览器 Web Crypto 离线验真 + 精准权益对照', async () => {
  const liteKey = mintKey('LITE');
  const addHtmlKey = mintKey('ADD_HTML');
  const giftKey = mintKey('GIFT');

  const lite = await verifyLicenseKey(liteKey);
  assert.equal(lite.sku, 'LITE');
  const wLite: WalletState = { licenses: [lite], mask: computeWalletMask([lite]) };
  assert.equal(hasEntitlement(wLite, 'hd_poster'), true);
  assert.equal(hasEntitlement(wLite, 'moments_6'), true);
  assert.equal(hasEntitlement(wLite, 'interactive_html'), false);
  assert.equal(hasEntitlement(wLite, 'all_themes'), false);
  assert.equal(hasEntitlement(wLite, 'keepsake_pdf'), false);

  // 叠加单项加购包 ADD_HTML：只多解锁 interactive_html，其余未买项依然锁定
  const addHtml = await verifyLicenseKey(addHtmlKey);
  const wStack: WalletState = { licenses: [lite, addHtml], mask: computeWalletMask([lite, addHtml]) };
  assert.equal(hasEntitlement(wStack, 'interactive_html'), true);
  assert.equal(hasEntitlement(wStack, 'hd_poster'), true);
  assert.equal(hasEntitlement(wStack, 'keepsake_pdf'), false);

  // GIFT 典藏礼盒解锁全 9 项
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
