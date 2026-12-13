"""Submit decks and report run outcomes to the web app."""

import json
from collections.abc import Sequence
from hashlib import sha256
from typing import Any, Literal, NotRequired, TypedDict
from urllib.request import Request, urlopen

from pipeline.verifier import NumberEvidence


class Evidence(TypedDict):
    path: str
    passage: str


class PaperMetadata(TypedDict):
    primaryTopic: str
    abstract: str
    licence: NotRequired[str | None]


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
        charge_id: str | None = None,
        classic: bool = False,
        request_id: int | None = None,
    ) -> dict[str, object]:
        """Return the receipt for this paper version."""
        payload = {
            "deck": deck,
            "evidence": list(evidence),
            "costUsdMicros": cost_usd_micros,
        }
        if paper_metadata is not None:
            payload["paperMetadata"] = paper_metadata
        if charge_id:
            payload["chargeId"] = charge_id
        if classic:
            payload["shelf"] = "classics"
        if request_id is not None:
            payload["requestId"] = request_id
        return self.request("decks", payload)

    def store_figure(self, png: bytes) -> str:
        image = self.request("figures", png)["image"]
        if image != f"/figures/{sha256(png).hexdigest()}.png":
            raise ValueError("Unexpected figure receipt.")
        return image

    def report_run(
        self, run_id: str, outcome: RunOutcome, *, message: str | None = None
    ) -> dict[str, object]:
        """Return the receipt for the reported run outcome."""
        return self.request(
            "runs", {"runId": run_id, "outcome": outcome, "message": message}
        )

    def request(
        self, resource: str, payload: dict[str, Any] | bytes | None = None
    ) -> dict[str, Any]:
        if isinstance(payload, bytes):
            data, mime = payload, "image/png"
        else:
            mime = "application/json"
            data = (
                json.dumps(payload, allow_nan=False).encode()
                if payload is not None
                else None
            )
        request = Request(
            f"{self._base_url}/api/ingest/{resource}",
            data=data,
            headers={"Content-Type": mime, "User-Agent": "searxiv-pipeline/1.0"},
        )
        request.add_unredirected_header("Authorization", f"Bearer {self._token}")
        with urlopen(request, timeout=30) as response:
            return json.load(response)
