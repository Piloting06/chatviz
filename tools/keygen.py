#!/usr/bin/env python3
"""ChatViz 本地批量卡密签发工具（ECDSA P-256 离线签名）。

私钥仅保存在本机 ~/.config/chatviz-studio/signing_private.pem（0600），
网站前端只内嵌公钥，任何人在浏览器断网也能毫秒级验真，且无法伪造高阶权益。

用法示例：
  python3 tools/keygen.py --sku LITE --count 50 --out key-batches/lite-50.txt
  python3 tools/keygen.py --sku PRO --count 100 --out key-batches/pro-100.txt
  python3 tools/keygen.py --sku GIFT --count 30 --out key-batches/gift-30.txt
  python3 tools/keygen.py --sku ADD_HTML --count 20 --out key-batches/add-html-20.txt
  python3 tools/keygen.py --verify "CV26-PRO-..."
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import os
import secrets
import struct
import sys
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils

KEY_DIR = Path.home() / ".config" / "chatviz-studio"
PRIV_PATH = KEY_DIR / "signing_private.pem"

# 9 项原子权益位（必须与 web/src/lib/license.ts 严格一一对应）
BIT_HD_POSTER = 1 << 0       # 1080px 无水印高清竖版长图
BIT_MOMENTS_6 = 1 << 1       # 朋友圈/小红书 6 张脱敏卡片打包
BIT_ALL_THEMES = 1 << 2      # 全 5 套编辑部配色（含 2026 跨年限定鎏金绯红）
BIT_INTERACTIVE_HTML = 1 << 3  # 单文件离线交互式 HTML 报告导出
BIT_SECTION_CARDS = 1 << 4   # 全部 10+ 张分节单卡打包下载
BIT_CUSTOM_CTA = 1 << 5      # 隐藏或自定义页脚 CTA 与隐私词控制
BIT_KEEPSAKE_PDF = 1 << 6    # 2026 跨年纪念册印刷级 A5 排版 PDF
BIT_VERTICAL_COVER = 1 << 7  # 9:16 小红书/抖音竖屏高清封面卡
BIT_CUSTOM_STORY = 1 << 8    # 自定义大事件标注与反差文案编辑

LITE_MASK = BIT_HD_POSTER | BIT_MOMENTS_6
PRO_MASK = LITE_MASK | BIT_ALL_THEMES | BIT_INTERACTIVE_HTML | BIT_SECTION_CARDS | BIT_CUSTOM_CTA
GIFT_MASK = PRO_MASK | BIT_KEEPSAKE_PDF | BIT_VERTICAL_COVER | BIT_CUSTOM_STORY

SKUS = {
    "LITE": (1, LITE_MASK, "轻享纪念版（¥9.9）"),
    "PRO": (2, PRO_MASK, "完整工作室版（¥19.9）"),
    "GIFT": (3, GIFT_MASK, "跨年典藏礼盒版（¥29.9）"),
    "ADD_HTML": (11, BIT_INTERACTIVE_HTML, "单项加购：离线交互 HTML 报告（¥9.9）"),
    "ADD_THEMES": (12, BIT_ALL_THEMES | BIT_CUSTOM_CTA, "单项加购：全 5 套主题 + 去页脚水印（¥6.9）"),
    "ADD_GIFT": (13, BIT_KEEPSAKE_PDF | BIT_VERTICAL_COVER | BIT_CUSTOM_STORY, "单项加购：跨年礼盒排版 + 9:16 封面（¥12.9）"),
}
SKU_BY_ID = {v[0]: (k, v[1], v[2]) for k, v in SKUS.items()}


def load_private_key():
    if not PRIV_PATH.exists():
        raise SystemExit(f"找不到本地签名私钥：{PRIV_PATH}。请先生成密钥对。")
    return serialization.load_pem_private_key(PRIV_PATH.read_bytes(), password=None)


def b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64u_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def issue_key(priv, sku_code: str, serial: int | None = None, ym: int | None = None) -> str:
    sku_code = sku_code.upper()
    if sku_code not in SKUS:
        raise ValueError(f"未知 SKU：{sku_code}，可选：{', '.join(SKUS)}")
    sku_id, mask, _ = SKUS[sku_code]
    serial = secrets.randbits(32) if serial is None else (serial & 0xFFFFFFFF)
    if ym is None:
        now = dt.date.today()
        ym = (now.year % 100) * 100 + now.month
    payload = struct.pack(">BBHIH", 1, sku_id, mask, serial, ym)
    der_sig = priv.sign(payload, ec.ECDSA(hashes.SHA256()))
    r, s = utils.decode_dss_signature(der_sig)
    raw_sig = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    token = b64u_encode(payload + raw_sig)
    return f"CV26-{sku_code.replace('_', '')}-{token}"


def verify_key(pub, key_str: str) -> dict:
    cleaned = "".join(key_str.strip().split())
    parts = cleaned.split("-", 2)
    if len(parts) != 3 or parts[0] != "CV26":
        raise ValueError("卡密格式不正确，应以 CV26- 开头")
    raw = b64u_decode(parts[2])
    if len(raw) != 74:
        raise ValueError(f"卡密长度异常（{len(raw)} 字节）")
    payload, raw_sig = raw[:10], raw[10:]
    r = int.from_bytes(raw_sig[:32], "big")
    s = int.from_bytes(raw_sig[32:], "big")
    der_sig = utils.encode_dss_signature(r, s)
    pub.verify(der_sig, payload, ec.ECDSA(hashes.SHA256()))
    version, sku_id, mask, serial, ym = struct.unpack(">BBHIH", payload)
    sku_code, _, label = SKU_BY_ID.get(sku_id, ("CUSTOM", mask, "自定义权益"))
    return {"version": version, "sku": sku_code, "label": label, "mask": mask, "serial": serial, "ym": ym}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="ChatViz 离线卡密批量签发与核验工具")
    p.add_argument("--sku", choices=list(SKUS.keys()), help="要签发的商品档位或单项加购包")
    p.add_argument("--count", type=int, default=1, help="批量签发数量")
    p.add_argument("--out", help="输出文件路径（每行一个卡密，可直接粘贴到面包多/闲鱼自动发货库）")
    p.add_argument("--verify", help="验证指定卡密是否有效并显示其解锁权益")
    args = p.parse_args(argv)

    priv = load_private_key()
    if args.verify:
        info = verify_key(priv.public_key(), args.verify)
        print(f"✅ 有效卡密 | SKU={info['sku']} ({info['label']}) | 权益掩码=0x{info['mask']:03x} | 编号={info['serial']} | 批次={info['ym']}")
        return 0
    if not args.sku:
        p.print_help()
        return 1

    keys = [issue_key(priv, args.sku) for _ in range(args.count)]
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text("\n".join(keys) + "\n", encoding="utf-8")
        os.chmod(out_path, 0o600)
        print(f"✅ 已签发 {len(keys)} 个 {args.sku}（{SKUS[args.sku][2]}）卡密 → {out_path}（权限 600）")
    else:
        for k in keys:
            print(k)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
