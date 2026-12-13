import unittest
from base64 import b64decode
from io import BytesIO
from typing import Any, cast

from PIL import Image

from pipeline.deck_writer import _complete_deck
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
