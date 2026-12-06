"""Submit decks and report run outcomes to the web app."""

import json
from collections.abc import Sequence
from typing import Literal, TypedDict
from urllib.request import Request, urlopen

from pipeline.verifier import NumberEvidence


class Evidence(TypedDict):
    path: str
    passage: str


class PaperMetadata(TypedDict):
    primaryTopic: str
    abstract: str


type RunOutcome = Literal["succeeded", "failed", "stopped"]


class IngestClient:
    def __init__(self, base_url: str, token: str) -> None:
        self._base_url = base_url.rstrip("/")
        self._token = token

    def submit_deck(
        self,
        deck: object,
        evidence: Sequence[Evidence | NumberEvidence],
        *,
        cost_usd_micros: int,
        paper_metadata: PaperMetadata | None = None,
    ) -> dict[str, object]:
        """Return the receipt for this paper version."""
        payload = {
            "deck": deck,
            "evidence": list(evidence),
            "costUsdMicros": cost_usd_micros,
        }
        if paper_metadata is not None:
            payload["paperMetadata"] = paper_metadata
        return self._post("decks", payload)

    def report_run(
        self, run_id: str, outcome: RunOutcome, *, message: str | None = None
    ) -> dict[str, object]:
        """Return the receipt for the reported run outcome."""
        return self._post(
            "runs", {"runId": run_id, "outcome": outcome, "message": message}
        )

    def _post(self, resource: str, payload: dict[str, object]) -> dict[str, object]:
        request = Request(
            f"{self._base_url}/api/ingest/{resource}",
            data=json.dumps(payload, allow_nan=False).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        request.add_unredirected_header("Authorization", f"Bearer {self._token}")
        with urlopen(request, timeout=30) as response:
            return json.load(response)
