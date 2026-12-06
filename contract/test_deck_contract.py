import json
import subprocess
import unittest
from pathlib import Path

from pipeline.deck_contract import check_deck

SAMPLES = Path(__file__).with_name("samples")


def sample(name: str) -> object:
    return json.loads((SAMPLES / f"{name}.json").read_text(encoding="utf-8"))


class DeckContractTest(unittest.TestCase):
    def test_all_eight_slide_types_are_valid(self) -> None:
        self.assertEqual(
            check_deck(sample("valid-all-slide-types")), {"valid": True, "errors": []}
        )

    def assert_deck_error(self, name: str, path: str, message: str) -> None:
        verdict = check_deck(sample(name))
        self.assertFalse(verdict["valid"])
        self.assertTrue(
            any(
                error["path"] == path and message in error["message"]
                for error in verdict["errors"]
            ),
            verdict["errors"],
        )

    def test_deck_requires_a_cover_first(self) -> None:
        self.assert_deck_error("invalid-missing-cover", "/slides", "cover")

    def test_deck_requires_an_outro_last(self) -> None:
        self.assert_deck_error("invalid-missing-outro", "/slides", "outro")

    def test_slide_numbers_are_consecutive_from_one(self) -> None:
        self.assert_deck_error("invalid-slide-number", "/slides/1/number", "2")

    def test_illustration_needs_no_paper_licence_or_attribution(self) -> None:
        self.assertEqual(
            check_deck(sample("valid-illustration")), {"valid": True, "errors": []}
        )

    def test_figure_requires_a_source(self) -> None:
        self.assert_deck_error(
            "invalid-figure-missing-source", "/slides/1/source", "required"
        )

    def test_paper_figure_requires_both_licence_and_attribution(self) -> None:
        verdict = check_deck(sample("invalid-paper-figure-missing-credit"))
        self.assertFalse(verdict["valid"])
        self.assertEqual(
            {error["path"] for error in verdict["errors"]},
            {"/slides/1/source/licence", "/slides/1/source/attribution"},
        )

    def test_deck_requires_a_limitations_slide(self) -> None:
        self.assert_deck_error("invalid-missing-limitations", "/slides", "limitations")

    def test_pipeline_and_web_app_agree_on_every_sample(self) -> None:
        paths = sorted(SAMPLES.glob("*.json"))
        candidates = [sample(path.stem) for path in paths]
        web_verdicts = json.loads(
            subprocess.check_output(
                ["node", Path(__file__).with_name("check_samples.js")],
                input=json.dumps(candidates),
                text=True,
            )
        )
        for path, candidate, web in zip(paths, candidates, web_verdicts, strict=True):
            with self.subTest(deck=path.stem):
                pipeline = check_deck(candidate)
                self.assertEqual(pipeline["valid"], path.name.startswith("valid-"))
                self.assertEqual(web["valid"], pipeline["valid"])
                self.assertEqual(
                    {error["path"] for error in web["errors"]},
                    {error["path"] for error in pipeline["errors"]},
                )

    def test_slide_without_a_type_reports_the_missing_type(self) -> None:
        verdict = check_deck(sample("invalid-missing-slide-type"))
        self.assertEqual(
            verdict,
            {
                "valid": False,
                "errors": [
                    {"path": "/slides/0/type", "message": "'type' is required."}
                ],
            },
        )
