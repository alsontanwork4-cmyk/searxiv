import json
import subprocess
import unittest
from pathlib import Path

from pipeline.deck_contract import check_deck

CONTRACT = Path(__file__).parent


class CoverFigureTest(unittest.TestCase):
    def test_both_checkers_explain_why_a_cover_without_a_figure_is_invalid(
        self,
    ) -> None:
        payload = (CONTRACT / "samples/invalid-cover-missing-figure.json").read_text()
        web_verdict = json.loads(
            subprocess.check_output(
                ["node", CONTRACT / "check_samples.js"], input=f"[{payload}]", text=True
            )
        )[0]
        for verdict in (check_deck(json.loads(payload)), web_verdict):
            self.assertEqual(
                verdict,
                {
                    "valid": False,
                    "errors": [
                        {
                            "path": "/slides/0/figure",
                            "message": "'figure' is required.",
                        }
                    ],
                },
            )
