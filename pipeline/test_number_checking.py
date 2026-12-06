"""Replay the Adam prototype at arXiv and AI HTTP boundaries."""

import json
import tempfile
import unittest
from collections.abc import Callable
from functools import partial
from pathlib import Path
from unittest.mock import patch

import httpx

from pipeline.arxiv import ArxivRequestPacer
from pipeline.prototype import run
from pipeline.test_prototype import MODEL, PAPER_ID, replay_ai, replay_arxiv
from pipeline.tests.replay_clock import ReplayClock

EPOCH_PATH = "/slides/4/after/text"
EPOCH_PASSAGE = (
    "after 10 epochs (left) and 100 epochs (right) on the loss (y-axes) "
    "when learning a Variational Auto-"
)


class NumberCheckingTest(unittest.TestCase):
    def setUp(self) -> None:
        self.output = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(
            patch.dict(
                "os.environ",
                AI_BASE_URL="https://ai.example/openai/v1",
                AI_API_KEY="replay-key",
                AI_MODEL=MODEL,
            )
        )

    def replay(
        self, completion: Callable[[httpx.Request], httpx.Response] = replay_ai
    ) -> None:
        clock = ReplayClock()
        run(
            PAPER_ID,
            self.output,
            arxiv_transport=httpx.MockTransport(
                partial(replay_arxiv, pdf_fixture="adam-number-excerpts.pdf")
            ),
            arxiv_pacer=ArxivRequestPacer(now=clock.monotonic, pause=clock.sleep),
            ai_transport=httpx.MockTransport(completion),
        )

    def test_records_the_paper_passage_beside_the_real_deck(self) -> None:
        self.replay()

        evidence = json.loads((self.output / "evidence.json").read_text())
        epochs = [entry for entry in evidence if entry["path"] == EPOCH_PATH]
        self.assertEqual(
            [(entry["value"], entry["status"]) for entry in epochs],
            [("10", "supported"), ("100", "supported")],
        )
        for entry in epochs:
            self.assertIn(EPOCH_PASSAGE, entry["passage"])
        for filename in ("deck.json", "index.html"):
            public_content = (self.output / filename).read_text()
            self.assertNotIn(EPOCH_PASSAGE, public_content)

    def test_a_number_found_elsewhere_is_suspicious_with_the_wrong_unit(self) -> None:
        def wrong_epochs(request: httpx.Request) -> httpx.Response:
            reply = replay_ai(request).json()
            message = reply["choices"][0]["message"]
            message["content"] = message["content"].replace("100 epochs", "4 epochs")
            return httpx.Response(200, json=reply)

        self.replay(wrong_epochs)

        evidence = json.loads((self.output / "evidence.json").read_text())
        self.assertIn(
            {"path": EPOCH_PATH, "value": "4", "status": "suspicious", "passage": None},
            evidence,
        )
        self.assertTrue(
            any(
                entry["path"] == EPOCH_PATH
                and entry["value"] == "10"
                and entry["status"] == "supported"
                for entry in evidence
            )
        )

    def test_reports_numbers_checked_and_unsupported(self) -> None:
        self.replay()

        report = json.loads((self.output / "run.json").read_text())
        self.assertEqual(report.get("numberCheck"), {"checked": 13, "unsupported": 8})

    def test_does_not_use_two_lemmas_as_evidence_for_two_moving_averages(self) -> None:
        self.replay()

        evidence = json.loads((self.output / "evidence.json").read_text())
        self.assertIn(
            {
                "path": "/slides/0/headline",
                "value": "two",
                "status": "suspicious",
                "passage": None,
            },
            evidence,
        )

    def test_checks_spelled_numbers_and_dataset_labels_in_the_recorded_deck(
        self,
    ) -> None:
        self.replay()

        evidence = json.loads((self.output / "evidence.json").read_text())
        by_path = {}
        for entry in evidence:
            by_path.setdefault(entry["path"], []).append(entry)
        self.assertEqual(
            [entry["value"] for entry in by_path.get("/slides/0/headline", [])],
            ["two", "one"],
        )
        self.assertEqual(
            [
                (entry["value"], entry["status"])
                for entry in by_path["/slides/6/takeaways/1"]
            ],
            [("zero", "supported")],
        )
        self.assertIn(
            "biased towards zero", by_path["/slides/6/takeaways/1"][0]["passage"]
        )
        self.assertEqual(
            [
                (entry["value"], entry["status"])
                for entry in by_path["/slides/3/columns/2/label"]
            ],
            [("CIFAR-10", "supported")],
        )
        self.assertNotIn("/slides/0/number", by_path)
        self.assertNotIn("/slides/6/bibtex", by_path)

    def test_checks_numeric_cells_and_preserves_signs_and_percentages(self) -> None:
        def mixed_cells(request: httpx.Request) -> httpx.Response:
            reply = replay_ai(request).json()
            message = reply["choices"][0]["message"]
            draft = json.loads(message["content"])
            rows = draft["slides"][3]["rows"]
            rows[0]["values"] = [0.001, "1e-3", "−0.001"]
            rows[1]["values"] = ["50%", "0.001%", "1,000"]
            message["content"] = json.dumps(draft)
            return httpx.Response(200, json=reply)

        self.replay(mixed_cells)

        evidence = json.loads((self.output / "evidence.json").read_text())
        results = {
            entry["path"]: (entry["value"], entry["status"])
            for entry in evidence
            if entry["path"].startswith("/slides/3/rows/")
        }
        self.assertEqual(
            results,
            {
                "/slides/3/rows/0/values/0": ("0.001", "supported"),
                "/slides/3/rows/0/values/1": ("1e-3", "supported"),
                "/slides/3/rows/0/values/2": ("−0.001", "suspicious"),
                "/slides/3/rows/1/values/0": ("50%", "supported"),
                "/slides/3/rows/1/values/1": ("0.001%", "suspicious"),
                "/slides/3/rows/1/values/2": ("1,000", "supported"),
            },
        )
