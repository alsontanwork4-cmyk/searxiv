"""Replay the recorded day and its paper and AI responses at the HTTP edge."""

import json
import tarfile
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from typing import Any
from unittest.mock import patch
from xml.etree import ElementTree

import httpx

from pipeline.arxiv import ArxivRequestPacer
from pipeline.deck_contract import check_deck
from pipeline.owner_review import run
from pipeline.test_prototype import FIXTURES, MODEL
from pipeline.tests.replay_clock import ReplayClock
from pipeline.tests.test_figures_experiment import sample_image

FIRST = "2612.05292v1"
PICKS = [
    FIRST,
    "2612.05668v1",
    "2612.06141v1",
    "2612.04464v1",
    "2612.04538v1",
    "2612.04598v1",
    "2612.04820v1",
    "2612.04831v1",
    "2612.04936v1",
    "2612.05074v1",
]


class OwnerReviewTest(unittest.TestCase):
    def setUp(self) -> None:
        self.output = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(
            patch.dict(
                "os.environ",
                AI_BASE_URL="https://ai.example/v1",
                AI_API_KEY="replay-key",
                AI_MODEL=MODEL,
            )
        )
        self.clock = ReplayClock()
        self.pdf_requests: list[str] = []
        self.ai_requests = 0
        self.ai_unavailable = False
        self.invalid_deck = False
        self.unavailable_pdfs: set[str] = set()
        self.figure_requests: list[str] = []
        self.figure_replies: dict[str, httpx.Response] = {}
        self.figures = self.output / "figure-choices.json"
        self.figures.write_text("{}")

    def arxiv(self, request: httpx.Request) -> httpx.Response:
        self.assertEqual(request.headers["User-Agent"], "paper-deck-pipeline/1.0")
        self.assertNotIn("Authorization", request.headers)
        if request.url.path == "/api/query":
            pinned = request.url.params["id_list"]
            if "," in pinned:
                self.assertIn("2612.05143v1", pinned.split(","))
                self.assertNotIn(FIRST, pinned.split(","))
                feed = ElementTree.Element("feed")
                atom_root = ElementTree.fromstring(
                    (FIXTURES / "adam.atom").read_bytes()
                )
                for other in pinned.split(","):
                    template = atom_root.find("{*}entry")
                    assert template is not None
                    entry = ElementTree.fromstring(
                        ElementTree.tostring(template).replace(
                            b"1412.6980v9", other.encode()
                        )
                    )
                    title = entry.find("{*}title")
                    assert title is not None
                    title.text = "Closest paper " + other
                    feed.append(entry)
                return httpx.Response(200, content=ElementTree.tostring(feed))
            self.assertIn(pinned, PICKS)
            atom = (FIXTURES / "adam.atom").read_bytes()
            return httpx.Response(
                200, content=atom.replace(b"1412.6980v9", pinned.encode())
            )
        if request.url.path.startswith("/pdf/"):
            pinned = request.url.path.removeprefix("/pdf/")
            self.pdf_requests.append(pinned)
            if pinned in self.unavailable_pdfs:
                return httpx.Response(503)
            return httpx.Response(
                200, content=(FIXTURES / "adam-number-excerpts.pdf").read_bytes()
            )
        if request.url.path.startswith(("/html/", "/src/")):
            self.figure_requests.append(request.url.path)
            return self.figure_replies.get(request.url.path, httpx.Response(404))
        self.fail(f"Unexpected arXiv request: {request.url.path}")

    def ai(self, request: httpx.Request) -> httpx.Response:
        self.assertEqual(request.url.path, "/v1/chat/completions")
        self.assertEqual(request.headers["Authorization"], "Bearer replay-key")
        self.assertIn("bias-corrected first moment estimate", request.read().decode())
        self.ai_requests += 1
        self.clock.sleep(2)
        if self.ai_unavailable:
            return httpx.Response(503)
        if self.invalid_deck:
            reply = json.loads(
                (FIXTURES / "adam-recorded-completion.json").read_bytes()
            )
            reply["choices"][0]["message"]["content"] = '{"summary": "Missing slides"}'
            return httpx.Response(200, json=reply)
        return httpx.Response(
            200, content=(FIXTURES / "adam-recorded-completion.json").read_bytes()
        )

    def replay(self) -> dict:
        return run(
            self.output,
            choices_path=self.figures,
            arxiv_transport=httpx.MockTransport(self.arxiv),
            arxiv_pacer=ArxivRequestPacer(
                now=self.clock.monotonic, pause=self.clock.sleep
            ),
            ai_transport=httpx.MockTransport(self.ai),
            now=self.clock.monotonic,
        )

    def test_writes_a_checked_deck_for_each_pick_and_measures_the_work(self) -> None:
        report = self.replay()

        self.assertEqual(report["listingDate"], "2026-12-04")
        self.assertEqual(self.pdf_requests, PICKS)
        self.assertEqual(self.ai_requests, 10)
        first = report["papers"][0]
        self.assertEqual(first["status"], "ready")
        self.assertEqual(first["inputTokens"], 14_002)
        self.assertEqual(first["outputTokens"], 1_237)
        self.assertEqual(first["seconds"]["fetchPaper"], 3)
        self.assertEqual(first["seconds"]["writeDeck"], 2)
        self.assertEqual(first["numberCheck"], {"checked": 13, "unsupported": 8})
        directory = self.output / FIRST
        deck = json.loads((directory / "deck.json").read_text())
        self.assertEqual(check_deck(deck), {"valid": True, "errors": []})
        self.assertEqual(
            deck["slides"][-1]["links"]["arxiv"], f"https://arxiv.org/abs/{FIRST}"
        )
        self.assertIn("Takeaways", (directory / "index.html").read_text())

    def test_reports_a_failed_paper_and_resumes_without_regenerating_ready_decks(
        self,
    ) -> None:
        self.unavailable_pdfs.add(FIRST)

        first = self.replay()

        self.assertEqual(first["papers"][0]["status"], "failed")
        self.assertEqual(first["papers"][0]["failedStep"], "fetchPaper")
        self.assertIn("HTTP 503", first["papers"][0]["reason"])
        self.assertEqual(first["papers"][-1]["status"], "ready")
        self.assertEqual(self.ai_requests, 9)
        last_deck = (self.output / PICKS[-1] / "deck.json").read_bytes()
        self.unavailable_pdfs.clear()
        self.pdf_requests.clear()

        resumed = self.replay()

        self.assertEqual(self.ai_requests, 10)
        self.assertEqual(self.pdf_requests, [FIRST])
        self.assertTrue(all(paper["status"] == "ready" for paper in resumed["papers"]))
        self.assertEqual(resumed["papers"][-1], first["papers"][-1])
        self.assertEqual(
            (self.output / PICKS[-1] / "deck.json").read_bytes(), last_deck
        )

    def test_generation_limit_counts_failed_requests_across_retries(self) -> None:
        self.ai_unavailable = True

        first = self.replay()
        retry = self.replay()
        stopped = self.replay()

        self.assertEqual(self.ai_requests, 14)
        self.assertEqual(first["generationRequests"], 10)
        self.assertIn("HTTP 503", first["papers"][0]["reason"])
        self.assertEqual(retry["generationRequests"], 4)
        self.assertEqual(stopped["generationRequests"], 0)
        self.assertEqual(stopped["generationRequestsTotal"], 14)
        self.assertIn("generation request limit", stopped["papers"][0]["reason"])

    def test_uses_an_approved_credited_figure_and_draws_a_restricted_one_from_the_deck(
        self,
    ) -> None:
        restricted = "2612.06141v1"
        choice = {
            "heading": "How the update works",
            "caption": "The diagram shows the proposed update.",
            "label": "Figure 1",
            "reference": "plot.svg",
        }
        self.figures.write_text(json.dumps({FIRST: choice, restricted: choice}))
        self.figure_replies = {
            f"/html/{FIRST}": httpx.Response(
                200,
                text=f'<figure class="ltx_figure"><img src="{FIRST}/plot.svg"></figure>',
            ),
            f"/html/{FIRST}/plot.svg": httpx.Response(
                200,
                text='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 300"><path d="M0 0 600 300"/></svg>',
            ),
        }

        report = self.replay()

        self.assertEqual(
            self.figure_requests, [f"/html/{FIRST}", f"/html/{FIRST}/plot.svg"]
        )
        self.assertEqual(report["papers"][0]["figureSource"], "arXiv HTML")
        self.assertIn("attachFigure", report["papers"][0]["seconds"])
        approved = self.figure_slide(FIRST)
        self.assertEqual(approved["source"]["type"], "paper")
        self.assertIn(
            "creativecommons.org/licenses/by/4.0", approved["source"]["licence"]
        )
        self.assertIn(
            f"https://arxiv.org/abs/{FIRST}", approved["source"]["attribution"]
        )
        self.assertIn(
            "From the paper", (self.output / FIRST / "index.html").read_text()
        )

        self.assertEqual(report["papers"][2]["figureSource"], "Illustration")
        illustration = self.figure_slide(restricted)
        self.assertEqual(illustration["source"], {"type": "illustration"})
        self.assertIn("Illustration, not from the paper", illustration["caption"])
        self.assertIn(
            "gradient", (self.output / restricted / illustration["image"]).read_text()
        )

    def test_uses_the_approved_latex_figure_when_html_is_unavailable(self) -> None:
        self.figures.write_text(
            json.dumps(
                {
                    FIRST: {
                        "heading": "How the update works",
                        "caption": "The diagram shows the proposed update.",
                        "label": "Figure 1",
                        "reference": "plot.svg",
                        "latexReference": "figures/plot.png",
                    }
                }
            )
        )
        source = BytesIO()
        image = sample_image("PNG", (1000, 600))
        with tarfile.open(fileobj=source, mode="w:gz") as archive:
            for name, content in {
                "main.tex": rb"\begin{figure}\includegraphics{figures/plot.png}\end{figure}",
                "figures/plot.png": image,
            }.items():
                file = tarfile.TarInfo(name)
                file.size = len(content)
                archive.addfile(file, BytesIO(content))
        self.figure_replies[f"/src/{FIRST}"] = httpx.Response(
            200, content=source.getvalue()
        )

        report = self.replay()

        self.assertEqual(self.figure_requests, [f"/html/{FIRST}", f"/src/{FIRST}"])
        self.assertEqual(report["papers"][0]["figureSource"], "LaTeX source")
        slide = self.figure_slide(FIRST)
        self.assertEqual(slide["source"]["type"], "paper")
        self.assertEqual((self.output / FIRST / slide["image"]).read_bytes(), image)

    def figure_slide(self, version: str) -> dict[str, Any]:
        deck = json.loads((self.output / version / "deck.json").read_text())
        self.assertEqual(check_deck(deck), {"valid": True, "errors": []})
        return next(slide for slide in deck["slides"] if slide["type"] == "figure")

    def test_pack_can_open_the_exact_paper_pdf_locally(self) -> None:
        self.replay()

        directory = self.output / FIRST
        self.assertEqual(
            (directory / "paper.pdf").read_bytes(),
            (FIXTURES / "adam-number-excerpts.pdf").read_bytes(),
        )
        self.assertIn('href="paper.pdf"', (directory / "index.html").read_text())

    def test_index_and_form_show_flags_first_and_explain_the_cutoff(self) -> None:
        self.unavailable_pdfs.add("2612.05074v1")

        self.replay()

        index = (self.output / "index.html").read_text()
        self.assertIn(f'href="{FIRST}/index.html"', index)
        self.assertIn(f'href="https://arxiv.org/abs/{FIRST}"', index)
        self.assertIn(f'href="{FIRST}/paper.pdf"', index)
        self.assertLess(
            index.index("Numbers to check first"), index.index("Why selected")
        )
        self.assertIn("Slide 1", index)
        self.assertIn("14,002", index)
        self.assertIn("HTTP 503", index)
        self.assertIn("17 papers", index)
        self.assertIn("Closest paper 2612.05143v1", index)
        self.assertIn('href="https://arxiv.org/abs/2612.06134v1"', index)
        self.assertNotIn('href="2612.05074v1/index.html"', index)

        form = (self.output / "review.md").read_text()
        self.assertEqual(form.count("Errors found"), 10)
        self.assertEqual(form.count("Minutes taken"), 10)
        self.assertIn("Ten decks every weekday", form)
        self.assertIn("Figure sources", form)
        self.assertIn("Where the pipeline runs", form)
        self.assertIn("Selection scoring", form)
        self.assertIn("owner’s machine", form)

    def test_records_tokens_returned_for_an_unusable_deck(self) -> None:
        self.invalid_deck = True

        report = self.replay()

        self.assertEqual(report["generationRequests"], 10)
        self.assertEqual(report["papers"][0]["status"], "failed")
        self.assertIn("missing the deck's slides", report["papers"][0]["reason"])
        self.assertEqual(report["papers"][0]["inputTokens"], 14_002)
        self.assertEqual(report["papers"][0]["outputTokens"], 1_237)

    def test_rerun_restores_a_local_pdf_and_leaves_review_notes_in_place(self) -> None:
        self.replay()
        form = self.output / "review.md"
        notes = form.read_text() + "\nReview notes from the owner.\n"
        form.write_text(notes)
        pdf = self.output / FIRST / "paper.pdf"
        pdf.unlink()
        self.pdf_requests.clear()

        with patch.dict("os.environ", AI_BASE_URL="", AI_API_KEY="", AI_MODEL=""):
            replay = self.replay()

        self.assertEqual(self.pdf_requests, [FIRST])
        self.assertEqual(self.ai_requests, 10)
        self.assertEqual(replay["generationRequests"], 0)
        self.assertEqual(form.read_text(), notes)
        self.assertTrue(pdf.is_file())
