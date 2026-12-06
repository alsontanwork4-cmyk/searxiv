"""Replay figure experiment inputs and check the report and deck outputs."""

import json
import re
import subprocess
import sys
import tarfile
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from typing import TypedDict, Unpack

import httpx
from PIL import Image

from pipeline.arxiv import ArxivRequestPacer
from pipeline.deck_contract import check_deck
from pipeline.figures_experiment import run
from pipeline.tests.replay_clock import ReplayClock

PAPER = "2612.00001"
VERSION = PAPER + "v2"
CC_BY = "https://creativecommons.org/licenses/by/4.0/"
DEFAULT = "http://arxiv.org/licenses/nonexclusive-distrib/1.0/"
REVIEW = {
    "heading": "Check the cache first",
    "caption": "Only a cache miss calls the model.",
    "summary": "A cache check can avoid a repeated model call.",
    "limitation": "The paper only tested repeated requests.",
    "takeaway": "Route cached requests around the model.",
    "evidence": "Method, page 2: check the cache before running the model.",
    "steps": [
        ["Receive a request", "Look for a matching entry."],
        ["Read the cache", "Return the stored answer on a hit."],
        ["Run the model", "A miss triggers inference."],
    ],
}
METADATA = f"""<OAI-PMH><GetRecord><record><metadata><arXivRaw>
<id>{PAPER}</id><version version="v2"><date>Tue, 1 Dec 2026 12:00:00 GMT</date></version>
<title>Selective Caching for Repeated Requests</title>
<authors>The Example Research Group</authors><abstract>Check the cache before running the model.</abstract>
<license>{{licence}}</license>
</arXivRaw></metadata></record></GetRecord></OAI-PMH>"""


def sample_image(format: str, size: tuple[int, int]) -> bytes:
    image = BytesIO()
    Image.new("RGB", size, "red").save(image, format=format)
    return image.getvalue()


class ReplaySettings(TypedDict, total=False):
    licences: Path
    choices: Path


class FiguresExperimentTest(unittest.TestCase):
    def run_replay(
        self,
        output: Path,
        replies: dict[str, bytes],
        *,
        licence: str = DEFAULT,
        **settings: Unpack[ReplaySettings],
    ) -> dict:
        requests: list[str] = []

        def arxiv(request: httpx.Request) -> httpx.Response:
            self.assertEqual(request.headers["User-Agent"], "paper-deck-pipeline/1.0")
            self.assertNotIn("Authorization", request.headers)
            path = request.url.path
            requests.append(path)
            if path == "/oai":
                self.assertEqual(
                    request.url.params["identifier"], f"oai:arXiv.org:{PAPER}"
                )
                return httpx.Response(200, text=METADATA.format(licence=licence))
            if path in replies:
                return httpx.Response(200, content=replies[path])
            return httpx.Response(404)

        clock = ReplayClock()
        report = run(
            [PAPER],
            output,
            arxiv_transport=httpx.MockTransport(arxiv),
            arxiv_pacer=ArxivRequestPacer(now=clock.monotonic, pause=clock.sleep),
            **settings,
        )
        self.assertCountEqual(
            [
                path
                for path in requests
                if re.fullmatch(r"/(?:oai|(?:src|html|pdf)/[^/]+)", path)
            ],
            ["/oai", f"/src/{VERSION}", f"/html/{VERSION}", f"/pdf/{VERSION}"],
        )
        return report

    def test_pdf_images_are_measured_even_when_other_sources_are_missing(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            report = self.run_replay(
                Path(temporary), {f"/pdf/{VERSION}": sample_image("PDF", (900, 400))}
            )
        (paper,) = report["papers"]
        self.assertEqual(paper["version"], 2)
        self.assertEqual(paper["licence"], DEFAULT)
        self.assertFalse(paper["reuseAllowed"])
        self.assertEqual(paper["sources"]["latex"]["status"], "unavailable")
        self.assertEqual(paper["sources"]["html"]["status"], "unavailable")
        pdf = paper["sources"]["pdf"]
        self.assertEqual(pdf["status"], "found")
        self.assertEqual(len(pdf["images"]), 1)
        self.assertEqual(pdf["images"][0]["width"], 900)
        self.assertEqual(pdf["images"][0]["height"], 400)
        self.assertEqual(pdf["images"][0]["format"], "JPEG")
        self.assertEqual(report["summary"]["pdf"]["found"], 1)
        self.assertEqual(report["summary"]["pdf"]["attempted"], 1)

    def test_latex_finds_the_referenced_asset_but_skips_unreferenced_images(
        self,
    ) -> None:
        source = BytesIO()
        files = {
            "./paper.tex": (
                b"\\graphicspath{{./art/}}\n\\begin{figure*}\\includegraphics[width=3in]{tradeoff}"
                b"\n% \\includegraphics{unused.png}\n\\end{figure*}"
            ),
            "art/tradeoff.png": sample_image("PNG", (1200, 600)),
            "art/unused.png": sample_image("PNG", (300, 200)),
        }
        with tarfile.open(fileobj=source, mode="w:gz") as archive:
            for name, content in files.items():
                member = tarfile.TarInfo(name)
                member.size = len(content)
                archive.addfile(member, BytesIO(content))
        with tempfile.TemporaryDirectory() as temporary:
            report = self.run_replay(
                Path(temporary), {f"/src/{VERSION}": source.getvalue()}
            )
        latex = report["papers"][0]["sources"]["latex"]
        self.assertEqual(latex["status"], "found")
        (figure,) = latex["images"]
        self.assertEqual(figure["reference"], "art/tradeoff.png")
        self.assertEqual(
            (figure["format"], figure["width"], figure["height"]), ("PNG", 1200, 600)
        )
        self.assertTrue(figure["meetsWidthTarget"])

    def test_html_fetches_figures_through_arxiv_and_reports_failed_assets(self) -> None:
        page = f"""<img src="{VERSION}/logo.png">
        <figure class="ltx_figure" id="S1.F1">
          <figure class="ltx_figure_panel">
            <object type="image/svg+xml" data="{VERSION}/plot.svg"></object>
          </figure>
          <img src="{VERSION}/missing.png">
        </figure>
        <figure class="ltx_table"><img src="{VERSION}/table.png"></figure>"""
        with tempfile.TemporaryDirectory() as temporary:
            report = self.run_replay(
                Path(temporary),
                {
                    f"/html/{VERSION}": page.encode(),
                    f"/html/{VERSION}/plot.svg": b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><path d="M0 0 600 300"/></svg>',
                },
                licence="http://creativecommons.org/licenses/by/4.0",
            )
        (paper,) = report["papers"]
        self.assertTrue(paper["reuseAllowed"])
        html = paper["sources"]["html"]
        self.assertEqual(html["status"], "found")
        self.assertEqual(html["candidates"], 2)
        self.assertEqual(html["checked"], 2)
        self.assertEqual(html["assetFailures"], 1)
        (figure,) = html["images"]
        self.assertEqual(
            (figure["format"], figure["width"], figure["height"]), ("SVG", 600, 300)
        )
        self.assertEqual(figure["units"], "viewBox")

    def test_restricted_paper_uses_a_text_illustration_and_keeps_its_assets_private(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            choices = output / "choices.json"
            choices.write_text(json.dumps({VERSION: REVIEW}), encoding="utf-8")
            licences = output / "licences.toml"
            licences.write_text("reuse_allowed = []", encoding="utf-8")
            report = self.run_replay(
                output,
                {f"/pdf/{VERSION}": sample_image("PDF", (900, 400))},
                licence=CC_BY,
                licences=licences,
                choices=choices,
            )
            (paper,) = report["papers"]
            deck_path = output / paper["deck"]
            deck = json.loads(deck_path.read_text())
            figure = deck["slides"][1]
            self.assertEqual(check_deck(deck), {"valid": True, "errors": []})
            self.assertEqual(figure["source"], {"type": "illustration"})
            self.assertIn("Illustration, not from the paper", figure["caption"])
            svg = (deck_path.parent / figure["image"]).read_text()
            self.assertIn("A miss triggers inference.", svg)
            self.assertIn("Read the cache", svg)
            page = (deck_path.parent / "index.html").read_text()
            self.assertIn("Illustration, not from the paper", page)
            (pdf_figure,) = paper["sources"]["pdf"]["images"]
            self.assertTrue(pdf_figure["localFile"].startswith("private/"))
            self.assertTrue((output / pdf_figure["localFile"]).is_file())
            self.assertNotIn(pdf_figure["localFile"], json.dumps(deck))

    def test_approved_paper_figure_has_licence_and_attribution(self) -> None:
        image = sample_image("PNG", (1200, 600))
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            choices = output / "choices.json"
            choice = {
                **REVIEW,
                "figure": {
                    "source": "html",
                    "reference": "tradeoff.png",
                    "label": "Figure 1",
                },
            }
            choices.write_text(json.dumps({VERSION: choice}), encoding="utf-8")
            report = self.run_replay(
                output,
                {
                    f"/html/{VERSION}": f'<figure class="ltx_figure"><img src="{VERSION}/tradeoff.png"></figure>'.encode(),
                    f"/html/{VERSION}/tradeoff.png": image,
                },
                licence=CC_BY,
                choices=choices,
            )
            (paper,) = report["papers"]
            self.assertTrue(paper["reuseAllowed"])
            deck_path = output / paper["deck"]
            deck = json.loads(deck_path.read_text())
            figure = deck["slides"][1]
            self.assertEqual(check_deck(deck), {"valid": True, "errors": []})
            self.assertEqual(
                deck["slides"][0]["figure"],
                {
                    "image": figure["image"],
                    "aspectRatio": figure["aspectRatio"],
                    "source": figure["source"],
                    "alt": REVIEW["caption"],
                },
            )
            self.assertEqual(figure["source"]["type"], "paper")
            self.assertEqual(figure["source"]["licence"], CC_BY)
            self.assertIn("The Example Research Group", figure["source"]["attribution"])
            self.assertIn(
                f"https://arxiv.org/abs/{VERSION}", figure["source"]["attribution"]
            )
            self.assertEqual(figure["figureReference"], "Figure 1")
            self.assertEqual(figure["aspectRatio"], 2)
            self.assertEqual((deck_path.parent / figure["image"]).read_bytes(), image)

    def test_experiment_command_accepts_a_review_manifest(self) -> None:
        result = subprocess.run(
            [sys.executable, "-m", "pipeline.figures_experiment", "--help"],
            check=True,
            capture_output=True,
            text=True,
        )
        self.assertIn("--choices", result.stdout)
        self.assertIn("--licences", result.stdout)
        self.assertIn("arxiv_ids", result.stdout)

    def test_recorded_adam_source_wrapper_is_reported_without_a_latex_figure(
        self,
    ) -> None:
        root = Path(__file__).resolve().parent
        metadata = (root / "fixtures/figures-experiment/adam-metadata.xml").read_bytes()
        pdf = (root.parent / "fixtures/adam.pdf").read_bytes()
        # The captured archive's figure-relevant TeX line and existing redacted PDF excerpt.
        archive = BytesIO()
        files = {
            "arxiv.tex": b"\\includepdf[pages=1-last]{0_adam_main.pdf}",
            "0_adam_main.pdf": pdf,
        }
        with tarfile.open(fileobj=archive, mode="w:gz") as tar:
            for name, content in files.items():
                member = tarfile.TarInfo(name)
                member.size = len(content)
                tar.addfile(member, BytesIO(content))
        responses = {
            "/oai": metadata,
            "/src/1412.6980v9": archive.getvalue(),
            "/pdf/1412.6980v9": pdf,
            "/html/1412.6980v9": b'<article class="ltx_document"><p>See pages 1-last of 0_adam_main.pdf</p></article>',
        }

        def arxiv(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=responses[request.url.path])

        clock = ReplayClock()
        with tempfile.TemporaryDirectory() as temporary:
            report = run(
                ["1412.6980"],
                Path(temporary),
                arxiv_transport=httpx.MockTransport(arxiv),
                arxiv_pacer=ArxivRequestPacer(now=clock.monotonic, pause=clock.sleep),
            )
        (paper,) = report["papers"]
        self.assertEqual(paper["licence"], DEFAULT)
        self.assertEqual(paper["version"], 9)
        self.assertEqual(paper["sources"]["latex"]["status"], "empty")
        self.assertIn("embeds a PDF", paper["sources"]["latex"]["detail"])

    def test_missing_approved_asset_keeps_the_measurements_and_uses_an_illustration(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            choices = output / "choices.json"
            choice = {
                **REVIEW,
                "figure": {
                    "source": "html",
                    "reference": "tradeoff.png",
                    "label": "Figure 1",
                },
            }
            choices.write_text(json.dumps({VERSION: choice}), encoding="utf-8")
            report = self.run_replay(output, {}, licence=CC_BY, choices=choices)
            (paper,) = report["papers"]
            self.assertTrue(paper["reuseAllowed"])
            self.assertEqual(paper["sources"]["html"]["status"], "unavailable")
            deck = json.loads((output / paper["deck"]).read_text())
            self.assertEqual(deck["slides"][1]["source"], {"type": "illustration"})
            self.assertIn("unavailable", paper["reviewNote"])
            self.assertTrue((output / "measurements.json").is_file())
