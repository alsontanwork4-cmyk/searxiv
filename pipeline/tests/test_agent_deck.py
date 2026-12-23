import gzip
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from pipeline.agent_deck import check, prepare
from pipeline.source_reader import extract_pdf_text, plain_name

FIXTURES = Path(__file__).parents[1] / "fixtures"
ROW = {
    "id": "1412.6980",
    "version": 9,
    "title": "Adam",
    "categories": "cs.LG cs.AI",
    "abstract": "Adaptive optimization.",
    "licence": None,
    "authors": '["Diederik P. Kingma", "Jimmy Ba"]',
    "published": "2014-12-22",
}


class AgentDeckTest(unittest.TestCase):
    def write(self, folder: Path, last: str) -> None:
        (folder / "style.css").write_text("p{margin:24px;font:18px sans-serif}")
        (folder / "slide-1.html").write_text("<p>One step size per weight</p>")
        (folder / "slide-2.html").write_text(last)
        (folder / "deck.json").write_text(
            json.dumps(
                {
                    "summary": "Adam adapts each step.",
                    "readTimeSeconds": 40,
                    "slides": [
                        {"alt": "Title", "reference": "Abstract"},
                        {"alt": "Limit", "reference": "Section 6"},
                    ],
                }
            )
        )

    def test_files_written_by_an_agent_become_the_same_private_draft(self):
        with TemporaryDirectory() as name:
            folder = Path(name) / "1412.6980"
            prepare(ROW, (FIXTURES / "adam.pdf").read_bytes(), folder)
            self.assertIn(
                "bias-corrected first moment", (folder / "paper.txt").read_text()
            )
            self.write(
                folder, "<p data-caveat>Tested on 987654 tasks, on small models.</p>"
            )
            report = check(folder, model="claude-sonnet-5-6", effort="high")
            draft = json.loads(gzip.decompress((folder / "draft.json.gz").read_bytes()))
            self.assertEqual(draft["model"], "claude-sonnet-5-6")
            self.assertEqual(draft["effort"], "high")
            cover, outro = draft["deck"]["slides"]
            self.assertEqual(cover["authors"], "Diederik P. Kingma, Jimmy Ba")
            self.assertEqual(outro["type"], "outro")
            self.assertTrue(
                (folder / "slide-2.png").read_bytes().startswith(b"\x89PNG")
            )
            self.assertIn("987654", report["unsupportedNumbers"])

    def test_a_deck_that_breaks_a_rule_is_not_saved(self):
        with TemporaryDirectory() as name:
            folder = Path(name) / "1412.6980"
            prepare(ROW, (FIXTURES / "adam.pdf").read_bytes(), folder)
            self.write(folder, "<p>No limitation is marked.</p>")
            with self.assertRaisesRegex(ValueError, "limitation"):
                check(folder, model="m", effort="high")
            self.assertFalse((folder / "draft.json.gz").exists())
            self.write(folder, "<p data-caveat>" + "Too long. " * 400 + "</p>")
            with self.assertRaisesRegex(ValueError, "slide 2"):
                check(folder, model="m", effort="high")

    def test_catalog_names_and_titles_lose_their_tex_accents(self):
        for tex, plain in (
            (r"360{\deg}-JEPA", "360°-JEPA"),
            (r"Petter Br\"and\'en", "Petter Brändén"),
            (r"Fran\c{c}ois Mart{\'\i}n", "François Martín"),
            (r"\L{}ukasz {\O}stergaard", "Łukasz Østergaard"),
            (r"Learning $\beta$-VAEs at 5\% cost", r"Learning $\beta$-VAEs at 5% cost"),
        ):
            self.assertEqual(plain_name(tex), plain)

    def test_unpaired_surrogates_in_a_pdf_do_not_stop_the_draft(self):
        with patch("pipeline.source_reader.PdfReader") as reader:
            reader.return_value.pages = [
                type("Page", (), {"extract_text": lambda self: "score \ud835 up"})()
            ]
            self.assertEqual(extract_pdf_text(b"").encode().decode(), "score ? up")


if __name__ == "__main__":
    unittest.main()
