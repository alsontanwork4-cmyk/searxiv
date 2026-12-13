import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx

from pipeline.backfill_slide import generate

FIXTURES = Path(__file__).parents[1] / "fixtures"


class BackfillSlideTest(unittest.TestCase):
    def test_private_draft_from_local_pdf_survives_failed_retry(self):
        row = {
            "id": "1412.6980",
            "version": 9,
            "title": "Adam",
            "categories": "cs.LG cs.AI",
            "abstract": "Adaptive optimization.",
            "licence": None,
            "authors": '["Diederik P. Kingma", "Jimmy Ba"]',
            "published": "2014-12-22",
        }
        reply = (FIXTURES / "adam-recorded-completion.json").read_bytes()
        with (
            TemporaryDirectory() as folder,
            patch.dict(
                os.environ,
                AI_BASE_URL="https://ai.invalid",
                AI_API_KEY="fake",
                AI_MODEL="test",
            ),
            patch.object(
                httpx.Client, "post", return_value=httpx.Response(200, content=reply)
            ) as post,
        ):
            output = Path(folder) / "private" / "draft.json"
            generate(row, (FIXTURES / "adam.pdf").read_bytes(), output)
            self.assertIn(
                "bias-corrected first moment estimate",
                post.call_args.kwargs["json"]["messages"][-1]["content"],
            )
            draft = json.loads(output.read_bytes())
            cover = draft["deck"]["slides"][0]
            self.assertEqual(cover["authors"], "Diederik P. Kingma, Jimmy Ba")
            self.assertTrue(
                cover["figure"]["image"].startswith("data:image/png;base64,")
            )
            self.assertTrue(draft["evidence"])
            self.assertEqual(output.stat().st_mode & 0o077, 0)
            with self.assertRaises(ValueError):
                generate(row, b"", output)
            post.assert_called_once()
            self.assertEqual(json.loads(output.read_bytes()), draft)
