import json
import unittest
from base64 import b64decode
from io import BytesIO
from typing import Any, cast

import httpx
from PIL import Image

from pipeline.deck_writer import AISettings, _complete_deck, write_deck
from pipeline.illustration import illustration
from pipeline.source_reader import Paper
from pipeline.verifier import check_numbers


class ArtworkTest(unittest.TestCase):
    def test_the_writer_can_draw_a_paper_specific_slide_and_close_with_a_caveat(self):
        svg = '<svg viewBox="0 0 400 200"><circle cx="200" cy="100" r="50" fill="red"/></svg>'
        chart = '<svg viewBox="0 0 300 300"><text x="10" y="30">74%</text></svg>'
        deck: dict[str, Any] = {
            "summary": "A test.",
            "readTimeSeconds": 15,
            "slides": [
                {
                    "type": "cover",
                    "kicker": "Experiment",
                    "headline": "A circle",
                    "svg": svg,
                    "alt": "Red disk",
                },
                {
                    "type": "figure",
                    "alt": "Observed rate.",
                    "svg": chart,
                    "figureReference": "Table A",
                },
                {
                    "type": "outro",
                    "takeaways": ["Results varied."],
                    "caveat": "Small sample.",
                },
            ],
        }
        paper = Paper(
            "2612.12345", 1, "Test", ("Author",), "2026-12-01", "Abstract", "74%"
        )
        _complete_deck(paper, deck)
        cover, figure, _ = cast(list[dict[str, Any]], deck["slides"])
        self.assertEqual(figure["alt"], "Observed rate. · 74%")
        self.assertEqual(figure["aspectRatio"], 1)
        self.assertEqual(cover["figure"]["aspectRatio"], 2)
        self.assertNotIn("svg", figure)
        png = b64decode(cover["figure"]["image"].split(",")[1])
        with Image.open(BytesIO(png)) as im:
            self.assertEqual(im.convert("RGB").getpixel((720, 360)), (255, 0, 0))
        self.assertIn("74%", [e["value"] for e in check_numbers(deck, paper.text)])

    def test_active_content_and_file_references_are_rejected(self):
        for child in [
            '<image href="file:///example"/>',
            "<script/>",
            '<use href="#a"/>',
            '<g onclick="bad()"/>',
        ]:
            with self.subTest(child=child), self.assertRaises(ValueError):
                illustration(f'<svg viewBox="0 0 200 100">{child}</svg>', "Test")

    def test_html_owns_the_whole_slide_and_preserves_visible_numbers(self):
        paper = Paper(
            "2612.12345", 1, "Test", ("Author",), "2026-12-01", "Abstract", "74%"
        )
        deck: dict[str, Any] = {
            "summary": "A test.",
            "readTimeSeconds": 30,
            "css": "body{background:#123456;color:white} main{height:450px;padding:20px}",
            "slides": [
                {
                    "html": "<main><h1>Experiment</h1></main>",
                    "alt": "Title",
                    "reference": "Abstract",
                },
                {
                    "html": "<main><svg><defs><circle id='a' r='1'/></defs><use href='#a'/><text y='30'>74%</text></svg></main>",
                    "alt": "Chart",
                    "reference": "Table A",
                },
                {
                    "html": "<main><p data-caveat>Small sample.</p></main>",
                    "alt": "Note",
                    "reference": "Discussion",
                },
            ],
        }

        def reply(request: httpx.Request) -> httpx.Response:
            messages = json.loads(request.content)["messages"]
            self.assertIn("Previous cover", messages[-1]["content"])
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {**deck, "designNote": "Blue poster"}
                                )
                            }
                        }
                    ]
                },
            )

        result = write_deck(
            paper,
            AISettings("https://ai.invalid", "test", "test"),
            transport=httpx.MockTransport(reply),
            earlier_designs=("Previous cover",),
        )
        self.assertEqual(result.design_note, "Blue poster")
        deck = result.deck
        self.assertNotIn("designNote", deck)
        cover, body, outro = cast(list[dict[str, Any]], deck["slides"])
        self.assertEqual(cover["headline"], paper.title)
        self.assertIn("74%", body["transcript"])
        self.assertNotIn("css", deck)
        self.assertNotIn("html", body)
        self.assertTrue(body["source"]["fullSlide"])
        self.assertEqual(outro["caveat"], "Small sample.")
        self.assertIn("74%", [e["value"] for e in check_numbers(deck, paper.text)])
        for art in (cover["figure"], body, outro["figure"]):
            with Image.open(BytesIO(b64decode(art["image"].split(",")[1]))) as im:
                self.assertEqual(im.size, (1080, 1350))
                self.assertEqual(im.convert("RGB").getpixel((10, 10)), (18, 52, 86))

    def test_html_rejects_scripts_and_clipped_content(self):
        from pipeline.artifact import render_artwork

        for html in (
            "<script>document.body.remove()</script>",
            "<style>p::before{content:'55%'}</style><p>Test</p>",
            "<p style='opacity:0'>Hidden</p>",
            "<p>No limitations here</p>",
            "<div style='position:absolute;top:900px'>Hidden</div>",
        ):
            with self.subTest(html=html), self.assertRaises(ValueError):
                render_artwork(
                    {
                        "css": "",
                        "slides": [
                            {"html": html, "alt": "Chart", "reference": "Source"}
                        ]
                        * 2,
                    }
                )
