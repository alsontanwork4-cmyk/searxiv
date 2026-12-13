"""Exercise one pipeline run with arXiv and chat completions replayed at HTTP."""

import json
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from functools import partial
from itertools import pairwise
from pathlib import Path
from unittest.mock import patch

import httpx

from pipeline.arxiv import ArxivClient, ArxivRequestPacer
from pipeline.deck_contract import check_deck
from pipeline.listing import run_listing
from pipeline.prototype import run
from pipeline.tests.replay_clock import ReplayClock

FIXTURES = Path(__file__).with_name("fixtures")
PAPER_ID = "1412.6980v9"
MODEL = "deck-replay"


def replay_arxiv(
    request: httpx.Request, *, pdf_fixture: str = "adam.pdf"
) -> httpx.Response:
    assert request.headers["User-Agent"] == "paper-deck-pipeline/1.0"
    assert "Authorization" not in request.headers
    if (
        request.url.host == "export.arxiv.org"
        and request.url.path == "/api/query"
        and request.url.params["id_list"] == PAPER_ID
    ):
        return httpx.Response(200, content=(FIXTURES / "adam.atom").read_bytes())
    if request.url == httpx.URL(f"https://arxiv.org/pdf/{PAPER_ID}"):
        return httpx.Response(200, content=(FIXTURES / pdf_fixture).read_bytes())
    raise AssertionError(f"Unexpected arXiv request to {request.url}")


def replay_ai(
    request: httpx.Request, *, fixture: str = "adam-recorded-completion.json"
) -> httpx.Response:
    assert request.url == httpx.URL("https://ai.example/openai/v1/chat/completions")
    assert request.method == "POST"
    assert request.headers["Authorization"] == "Bearer replay-key"
    payload = json.loads(request.content)
    assert payload["model"] == MODEL
    paper = payload["messages"][-1]["content"]
    assert "Adam: A Method for Stochastic Optimization" in paper
    assert "bias-corrected first moment estimate" in paper
    return httpx.Response(200, content=(FIXTURES / fixture).read_bytes())


class PrototypeTest(unittest.TestCase):
    def test_pipeline_command_exposes_the_paper_and_output_arguments(self) -> None:
        help_text = subprocess.run(
            [sys.executable, "-m", "pipeline.prototype", "--help"],
            capture_output=True,
            check=True,
            text=True,
        ).stdout
        self.assertIn("arxiv_id", help_text)
        self.assertIn("--output-dir", help_text)
        self.assertIn("--prices", help_text)

    def test_one_paper_produces_a_contract_deck(self) -> None:
        clock = ReplayClock()
        requests: list[float] = []

        def arxiv(request: httpx.Request) -> httpx.Response:
            requests.append(clock.monotonic())
            return replay_arxiv(request)

        with (
            tempfile.TemporaryDirectory() as temporary,
            patch.dict(
                "os.environ",
                AI_BASE_URL="https://ai.example/openai/v1/",
                AI_API_KEY="replay-key",
                AI_MODEL=MODEL,
            ),
        ):
            output = Path(temporary)
            run(
                PAPER_ID,
                output,
                arxiv_transport=httpx.MockTransport(arxiv),
                arxiv_pacer=ArxivRequestPacer(now=clock.monotonic, pause=clock.sleep),
                ai_transport=httpx.MockTransport(replay_ai),
            )
            deck = json.loads((output / "deck.json").read_text(encoding="utf-8"))
            usage = json.loads((output / "run.json").read_text(encoding="utf-8"))
            page = (output / "index.html").read_text(encoding="utf-8")

        first, second = requests
        self.assertGreaterEqual(second - first, 3)
        self.assertEqual(usage["inputTokens"], 14_002)
        self.assertEqual(usage["outputTokens"], 1_237)
        self.assertIsNone(usage["costUsd"])
        self.assertIn("no price is configured", usage["costNote"])
        self.assertIn("<main", page)
        self.assertIn('href="https://arxiv.org/abs/1412.6980v9"', page)
        self.assertIn('href="https://arxiv.org/pdf/1412.6980v9"', page)
        self.assertIn("Adam: A Method for Stochastic Optimization", page)
        self.assertIn("What the evidence does and does not show", page)
        self.assertIn("How Adam turns a noisy gradient into a step", page)
        self.assertIn("A smoothed gradient, scaled coordinate by coordinate", page)
        self.assertIn("The training-loss winner depended on the task", page)
        self.assertIn("The bias correction mattered most early on", page)
        self.assertIn("Takeaways", page)

        self.assertEqual(check_deck(deck), {"valid": True, "errors": []})
        self.assertEqual(deck["arxivId"], "1412.6980")
        self.assertEqual(deck["paperVersion"], 9)
        self.assertEqual(
            deck["slides"][0]["originalTitle"],
            "Adam: A Method for Stochastic Optimization",
        )
        figure = deck["slides"][0]["figure"]
        self.assertEqual(
            figure["source"],
            {"type": "illustration", "attribution": "AI illustration."},
        )
        self.assertTrue(figure["image"].startswith("data:image/png;base64,"))
        self.assertEqual(figure["aspectRatio"], 320 / 190)
        self.assertEqual(
            figure["alt"],
            "Sample a gradient → Track direction and scale → Correct the initial bias",
        )
        self.assertIn("limitations", [slide["type"] for slide in deck["slides"]])
        self.assertNotIn("figure", [slide["type"] for slide in deck["slides"]])
        self.assertEqual(
            deck["slides"][-1]["links"]["pdf"], f"https://arxiv.org/pdf/{PAPER_ID}"
        )

    def test_listing_and_deck_runs_share_the_arxiv_request_interval(self) -> None:
        clock = ReplayClock()
        listing_fixtures = Path(__file__).parent / "tests" / "fixtures"
        listing_replies = {
            "/list/cs.AI/recent": "arxiv-cs-ai-recent.html",
            "/oai": "arxiv-cs-ai-2026-12-04-oai.xml",
        }
        requests: list[tuple[str, float]] = []

        def arxiv(request: httpx.Request) -> httpx.Response:
            requests.append((request.url.path, clock.monotonic()))
            self.assertEqual(request.headers["User-Agent"], "paper-deck-pipeline/1.0")
            fixture = listing_replies.get(request.url.path)
            if fixture is not None:
                return httpx.Response(
                    200, content=(listing_fixtures / fixture).read_bytes()
                )
            return replay_arxiv(request)

        with (
            tempfile.TemporaryDirectory() as temporary,
            patch.dict(
                "os.environ",
                AI_BASE_URL="https://ai.example/openai/v1",
                AI_API_KEY="replay-key",
                AI_MODEL=MODEL,
            ),
        ):
            pacer = ArxivRequestPacer(now=clock.monotonic, pause=clock.sleep)
            with ArxivClient(
                transport=httpx.MockTransport(arxiv), pacer=pacer
            ) as client:
                listing = run_listing(date(2026, 12, 4), client)
            run(
                PAPER_ID,
                Path(temporary),
                arxiv_transport=httpx.MockTransport(arxiv),
                arxiv_pacer=pacer,
                ai_transport=httpx.MockTransport(replay_ai),
            )

        self.assertEqual(len(listing.records), 285)
        self.assertEqual(
            [path for path, _ in requests],
            ["/list/cs.AI/recent", "/oai", "/api/query", f"/pdf/{PAPER_ID}"],
        )
        for (previous_path, previous), (path, started) in pairwise(requests):
            with self.subTest(previous=previous_path, next=path):
                self.assertGreaterEqual(started - previous, 3)

    def test_cost_uses_input_and_output_prices_for_the_configured_model(self) -> None:
        clock = ReplayClock()
        with (
            tempfile.TemporaryDirectory() as temporary,
            patch.dict(
                "os.environ",
                AI_BASE_URL="https://ai.example/openai/v1",
                AI_API_KEY="replay-key",
                AI_MODEL=MODEL,
            ),
        ):
            output = Path(temporary)
            prices = output / "prices.toml"
            prices.write_text(
                '[models."deck-replay"]\n'
                "input_usd_per_million = 2.50\n"
                "output_usd_per_million = 10\n",
                encoding="utf-8",
            )
            run(
                PAPER_ID,
                output,
                prices_path=prices,
                arxiv_transport=httpx.MockTransport(replay_arxiv),
                arxiv_pacer=ArxivRequestPacer(now=clock.monotonic, pause=clock.sleep),
                ai_transport=httpx.MockTransport(
                    partial(replay_ai, fixture="adam-worked-completion.json")
                ),
            )
            usage = json.loads((output / "run.json").read_text(encoding="utf-8"))
            page = (output / "index.html").read_text(encoding="utf-8")

        self.assertEqual(usage["costUsd"], "0.006")
        self.assertIn("&lt;script&gt;example&lt;/script&gt;", page)
        self.assertNotIn("<script>", page)
