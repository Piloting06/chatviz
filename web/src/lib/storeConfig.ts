/**
 * ChatViz 商城收款与购买引导配置（统一真源）。
 *
 * 哥在面包多 / 闲鱼 / 小红书上架后，只需把对应商品直达链接填进下方对象，
 * 商城页与解锁弹窗里的「立即购买」按钮就会自动直跳对应收银台，无需改动任何组件代码。
 */

import type { SkuCode } from './license';

export interface StoreChannels {
  /** 面包多：个人最推荐，支持 24 小时自动秒发卡密 */
  mianbaoduo: {
    storeUrl: string;
    skuUrls: Record<SkuCode, string>;
  };
  /** 闲鱼：自带搜索流量，支持平台担保交易 */
  xianyu: {
    storeUrl: string;
    skuUrls: Record<SkuCode, string>;
    searchHint: string;
  };
  /** 小红书店铺 / 主页 */
  xiaohongshu: {
    profileUrl: string;
    handleHint: string;
  };
  /** 作者主页 / 联系兜底（实时可用，避免未上架平台前出现死胡同） */
  authorSiteUrl: string;
  authorLabel: string;
}

export const STORE_CHANNELS: StoreChannels = {
  mianbaoduo: {
    storeUrl: '',
    skuUrls: {
      LITE: '',
      PRO: '',
      GIFT: '',
    },
  },
  xianyu: {
    storeUrl: '',
    skuUrls: {
      LITE: '',
      PRO: '',
      GIFT: '',
    },
    searchHint: 'ChatViz 2026聊天纪念册',
  },
  xiaohongshu: {
    profileUrl: '',
    handleHint: '在小红书搜索「ChatViz 聊天纪念册」',
  },
  authorSiteUrl: 'https://mine.hyfnoir.click',
  authorLabel: '访问作者主页（mine.hyfnoir.click）联系获取卡密',
};

export function resolveBuyLinksForSku(sku: SkuCode) {
  const mbd = STORE_CHANNELS.mianbaoduo.skuUrls[sku] || STORE_CHANNELS.mianbaoduo.storeUrl;
  const xy = STORE_CHANNELS.xianyu.skuUrls[sku] || STORE_CHANNELS.xianyu.storeUrl;
  const xhs = STORE_CHANNELS.xiaohongshu.profileUrl;
  return {
    mianbaoduoUrl: mbd,
    xianyuUrl: xy,
    xiaohongshuUrl: xhs,
    authorUrl: STORE_CHANNELS.authorSiteUrl,
  };
}
