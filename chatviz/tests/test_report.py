"""报告这一侧的测试：打码、日期只写到月、关系、反差、出图。全部用编出来的示例聊天，不碰真实数据。"""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from chatviz import analysis as A  # noqa: E402
from chatviz import relations as R  # noqa: E402
from chatviz import report as Rp  # noqa: E402
from chatviz import story as S  # noqa: E402
from chatviz import theme as T  # noqa: E402
from chatviz.moments import _cover, moments  # noqa: E402
from chatviz.sample import make_chat  # noqa: E402

RELATIONS = ("情侣", "朋友", "家人", "同事")


def sample(relation: str = "情侣", days: int = 125):
    return make_chat(days=days, seed=7, together_day=55, start="2026-03-01", relation=relation)


class RedactionTests(unittest.TestCase):
    def test_longest_first_and_one_block_per_character(self):
        redact = Rp.make_redactor(["笨蛋", "大笨蛋", "宝宝"])
        self.assertEqual(redact("你是大笨蛋，也是笨蛋，是宝宝。"), "你是■■■，也是■■，是■■。")
        self.assertIsNone(Rp.make_redactor(["", " ", None]))          # 没有要打的词

    def test_shared_version_masks_private_words_but_not_everyday_ones(self):
        story = Rp.Story(nicknames=["小土豆", "小甜饼"], shift_words=["宝宝", "小土豆"], catchphrases=["离谱", "晚安"])
        ctx = Rp.build_context(sample(), story, share=True)
        self.assertEqual(ctx["redact"]("小土豆宝宝小甜饼离谱晚安我爱你哈哈哈"), "■■■宝宝■■■■■晚安我爱你哈哈哈")

    def test_private_version_masks_only_what_you_asked_for(self):
        chat = sample()
        self.assertIsNone(Rp.build_context(chat, Rp.Story(nicknames=["小土豆"]))["redact"])
        ctx = Rp.build_context(chat, Rp.Story(mask=["宝宝", "小土豆"]))       # 自己点名的词一定打码，哪怕是常见的称呼
        self.assertEqual(ctx["redact"]("宝宝和小土豆"), "■■和■■■")

    def test_masked_words_never_reach_the_page(self):
        story = Rp.Story(nicknames=["小土豆"], mask=["出不去"])
        ctx = Rp.build_context(sample(), story, share=True)
        page = Rp._Page(Rp.WIDTH, ctx["redact"])
        page.text(0, "写在图上的字：小土豆、出不去", 20)
        self.assertEqual(page.items[0][3], "写在图上的字：■■■、■■■")
        for row in ctx["tug"]:
            self.assertNotIn("小土豆", row["label"])
        for item in ctx["catch"]:                                  # 口头禅：要么整词被打码，要么是大家都说的词
            self.assertTrue(set(item["word"]) == {"■"} or item["word"] in Rp.GENERIC, item["word"])


class DateHidingTests(unittest.TestCase):
    STORY = dict(together="2026-04-25", nicknames=["小甜饼"], catchphrases=["离谱"])

    def test_shared_version_only_names_the_month(self):
        import pandas as pd
        ctx = Rp.build_context(sample(), Rp.Story(hide_dates=True, **self.STORY), share=True)
        day = pd.Timestamp("2026-04-25")
        self.assertEqual((S.day_label(ctx, day), S.stamp_label(ctx, day)), ("4 月", "2026 年 4 月"))
        self.assertTrue(any(n["label"] == "4 月 在一起" for n in ctx["_notes"]))
        texts = [S.header(ctx)["dates"], *(n["label"] for n in ctx["_notes"])]
        for key in ("calendar", "goodnight", "volume", "nicknames"):      # 会写到具体日子的几节
            if key in dict(Rp._charts(ctx)):
                texts += [S.section(key, ctx)["headline"], S.section(key, ctx)["note"]]
        for text in texts:
            self.assertNotRegex(text or "", r"(?<![\d.])\d{1,2}\.\d{1,2}(?![\d.]|\s*倍)")   # 没有写成 4.25 这种具体日子
            self.assertNotIn("2026.04", text or "")
        self.assertIn("4 月 在一起", " ".join(n["label"] for n in ctx["_notes"]))

    def test_private_version_keeps_exact_dates(self):
        ctx = Rp.build_context(sample(), Rp.Story(**self.STORY))
        self.assertTrue(any(n["label"] == "4.25 在一起" for n in ctx["_notes"]))
        self.assertTrue(S.header(ctx)["dates"].startswith("2026.03.01"))
        self.assertRegex(S.section("calendar", ctx)["note"], r"\d{1,2}\.\d{1,2}")   # 小注里写着具体日子


class RelationTests(unittest.TestCase):
    def test_aliases(self):
        self.assertEqual(R.resolve("闺蜜").key, "朋友")
        self.assertEqual(R.resolve("搭子").key, "朋友")
        self.assertEqual(R.resolve("妈妈").key, "家人")
        self.assertEqual(R.resolve("妈妈").them, "妈妈")
        self.assertEqual(R.resolve("领导").key, "同事")
        self.assertEqual(R.resolve("老师").them, "同事")
        self.assertEqual(R.resolve("师徒").key, "自定义")            # 自己起的名字：按不是情侣处理，怎么称呼照你写的
        self.assertEqual(R.resolve("师徒").them, "师徒")
        self.assertFalse(R.resolve("师徒").romance)
        self.assertTrue(R.resolve("对象").romance)

    def test_every_relation_produces_every_section(self):
        for relation in RELATIONS:
            ctx = Rp.build_context(sample(relation), Rp.Story(relation=relation, together="2026-04-25"))
            self.assertEqual(ctx["relation"], relation)
            charts = dict(Rp._charts(ctx))
            self.assertGreaterEqual(len(charts), 6, relation)
            for key in charts:
                sec = S.section(key, ctx)
                self.assertTrue(sec["kicker"] and isinstance(sec["headline"], str), (relation, key))
                self.assertIsInstance(sec["note"], str)
            hooks = S.hooks(ctx)
            self.assertGreaterEqual(len(hooks), 3, relation)
            self.assertLessEqual(len(hooks), 8)
            for hook in hooks:
                self.assertLessEqual(len(hook), 34, hook)             # 开头的反差一句话不超过 23 个字左右
                self.assertNotIn("\n", hook)
            if not ctx["romance"]:                                    # 不是情侣：没有「我爱你」那一类结论
                self.assertNotIn("我爱你", " ".join(hooks))
                self.assertIsNone(ctx["love_first"])

    def test_event_word_follows_the_relation(self):
        ctx = Rp.build_context(sample("朋友", days=90), Rp.Story(relation="朋友", together="2026-04-10"))
        self.assertEqual(ctx["event"], "认识")
        self.assertIn("认识第", S.header(ctx)["dates"])
        ctx = Rp.build_context(sample("家人", days=90), Rp.Story(relation="家人"))
        self.assertEqual((ctx["event"], ctx["them"]), ("纪念日", "家人"))
        ctx = Rp.build_context(sample("家人", days=90), Rp.Story(relation="妈妈"))   # 写一个家人的称呼也行
        self.assertEqual((ctx["relation"], ctx["them"]), ("家人", "妈妈"))
        self.assertIn("妈妈", S.section("tug", ctx)["headline"])


class AnalysisTests(unittest.TestCase):
    def test_clock_grid_and_run(self):
        df = A.with_clock(sample(days=40))
        clock = A.clock_stats(df)
        self.assertEqual(clock["grid"].shape, (7, 24))
        self.assertEqual(int(clock["grid"].sum()), int(A.is_live(df).shape[0]))
        self.assertTrue(0 < clock["top3_share"] <= 1)
        self.assertTrue(0 <= clock["weekend_share"] <= 1)
        run = A.longest_run(df, gap_seconds=5 * 60)
        self.assertGreater(run["n"], 0)
        self.assertLessEqual(run["minutes"], 24 * 40)

    def test_goodnights(self):
        df = A.with_clock(sample())
        nights = A.goodnights(df)
        self.assertTrue({"day", "at", "who", "after", "min"} <= set(nights.columns))
        self.assertTrue((nights["min"] >= 0).all())


class RenderTests(unittest.TestCase):
    """用四种关系的示例聊天各出一遍图：能出、张数对、尺寸对。"""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="render-test-"))

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, True)

    def test_moments_cards(self):
        from PIL import Image

        for relation in RELATIONS:
            with self.subTest(relation=relation):
                story = Rp.Story(relation=relation, together="2026-04-25")
                story.hide_dates = True
                ctx = Rp.build_context(sample(relation, days=70), story, share=True)
                paths = moments(ctx, self.tmp / relation, dpi=72)
                self.assertEqual(len(paths), 6)
                self.assertEqual(paths[0].name, "01-cover.png")
                for path in paths:
                    with Image.open(path) as im:
                        self.assertEqual(im.size, (540, 675), path.name)       # 4:5，任何 dpi 下都一样

    def test_long_report_and_cards(self):
        from PIL import Image

        story = Rp.Story(together="2026-04-25", relation="情侣")
        ctx = Rp.build_context(sample(), story)
        out = Rp.render(ctx, self.tmp / "report.png", dpi=72, cards_dir=self.tmp / "cards")
        with Image.open(out) as im:
            self.assertEqual(im.size[0], 540)                                   # 144dpi 下正好 1080 像素宽
            self.assertGreater(im.size[1], 3000)
        cards = sorted((self.tmp / "cards").glob("*.png"))
        self.assertEqual(len(cards), len(Rp._charts(ctx)) + 1)                  # 每一节一张，加上开头那张
        self.assertEqual(cards[0].name, "01-cover.png")

    def test_context_ready_to_save_has_no_message_text(self):
        chat = sample(days=30)
        ctx = Rp.build_context(chat, Rp.Story(together="2026-04-25"))
        self.assertNotIn("_df", Rp.public_context(ctx))
        first = A.first_use(A.with_clock(chat), "晚安")       # 「谁先说的」只带时间，不带那条消息
        self.assertTrue(first)
        self.assertEqual({key for uses in first.values() for key in uses}, {"t"})


class ThemeAndPolishTests(unittest.TestCase):
    def test_relation_default_themes_and_caption_color_sync(self):
        expected = {"情侣": "樱粉", "朋友": "青墨", "家人": "暖茶", "同事": "靛蓝"}
        for rel, theme_name in expected.items():
            ctx = Rp.build_context(sample(rel, days=70), Rp.Story(relation=rel, together="2026-04-25"))
            self.assertEqual(ctx["theme"], theme_name)
            vol_note = S.section("volume", ctx)["note"]
            self.assertIn(T.THEMES[theme_name]["names"]["them"] + "竖带", vol_note)
        # 显式主题覆盖与别名
        ctx = Rp.build_context(sample("情侣", days=40), Rp.Story(relation="情侣", theme="celadon"))
        self.assertEqual(ctx["theme"], "青墨")
        with self.assertRaises(ValueError):
            T.resolve_theme("不存在的主题")

    def test_use_theme_restores_default_palette(self):
        before = (T.ACTIVE_THEME, T.PINK, T.BLUE, T.PAPER)
        with T.use_theme("靛蓝"):
            self.assertEqual(T.ACTIVE_THEME, "靛蓝")
            self.assertEqual(T.PINK, T.THEMES["靛蓝"]["PINK"])
            self.assertNotEqual(T.PINK, before[1])
        self.assertEqual((T.ACTIVE_THEME, T.PINK, T.BLUE, T.PAPER), before)

    def test_cta_empty_string_hides_footer_cta(self):
        from chatviz import __main__ as cli
        story_default = Rp.Story()
        self.assertIsNone(story_default.cta)
        story_off = Rp.Story(cta="")
        self.assertEqual(story_off.cta, "")
        # CLI 规则：未传 --cta 时保留 story.cta（"" 代表隐藏）
        args = cli.build_parser().parse_args(["moments", "--out-dir", "tmp"])
        resolved = args.cta if args.cta is not None else story_off.cta
        self.assertEqual(resolved, "")
        ctx = Rp.build_context(sample(days=40), story_off, share=True)
        page_hidden = _cover(ctx, 6, "")
        texts = [item[3] for item in page_hidden.items if item[0] == "text"]
        self.assertNotIn("你们的也能做 · 私聊我", texts)

    def test_unified_corner_quotes(self):
        for rel in RELATIONS:
            ctx = Rp.build_context(sample(rel, days=90), Rp.Story(relation=rel, together="2026-04-25"))
            texts = list(S.hooks(ctx))
            for key in dict(Rp._charts(ctx)):
                sec = S.section(key, ctx)
                texts += [sec["headline"], sec["note"]]
            for t in texts:
                self.assertNotIn("“", t)
                self.assertNotIn("”", t)


class HtmlAndGuiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="html-test-"))

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, True)

    def test_html_report_is_self_contained_offline_and_redacted_in_share_mode(self):
        from chatviz.html_report import build_html_payload, render_html

        story = Rp.Story(relation="情侣", together="2026-04-25", nicknames=["小土豆"],
                         catchphrases=["离谱"], mask=["绝密词"], hide_dates=True)
        ctx = Rp.build_context(sample("情侣", days=90), story, share=True)
        payload = build_html_payload(ctx)
        self.assertTrue(payload["meta"]["share"])
        self.assertEqual(payload["meta"]["theme"], "樱粉")
        self.assertEqual(set(payload["themes"].keys()), {"樱粉", "青墨", "暖茶", "靛蓝"})
        self.assertGreaterEqual(len(payload["order"]), 6)

        out = render_html(ctx, self.tmp / "share.html")
        text = out.read_text(encoding="utf-8")
        self.assertIn("<!doctype html>", text)
        # 除了 W3C SVG 命名空间常量，不含任何外部 URL
        self.assertNotIn("http://", text.replace("http://www.w3.org/2000/svg", ""))
        self.assertNotIn("https://", text)
        self.assertNotIn("小土豆", text)
        self.assertNotIn("绝密词", text)
        self.assertNotIn("2026.04.25", text)

    def test_html_report_all_relations(self):
        from chatviz.html_report import render_html

        for rel in RELATIONS:
            with self.subTest(relation=rel):
                ctx = Rp.build_context(sample(rel, days=70), Rp.Story(relation=rel, together="2026-04-25"))
                out = render_html(ctx, self.tmp / f"{rel}.html")
                self.assertGreater(out.stat().st_size, 8000)

    def test_gui_form_helpers_headless(self):
        from chatviz.gui import build_story_from_form, parse_words, story_to_dict

        self.assertEqual(parse_words("宝宝，小笨蛋, 宝宝\n老铁"), ["宝宝", "小笨蛋", "老铁"])
        st = build_story_from_form({
            "relation": "朋友", "theme": "跟随关系", "them": "老王",
            "together": "2026-04-25", "nicknames": "兄弟，大佬", "hide_cta": True,
        })
        self.assertEqual(st.relation, "朋友")
        self.assertIsNone(st.theme)
        self.assertEqual(st.them, "老王")
        self.assertEqual(st.cta, "")
        d = story_to_dict(st)
        self.assertEqual(d["cta"], "")
        self.assertEqual(d["nicknames"], ["兄弟", "大佬"])


if __name__ == "__main__":
    unittest.main()
