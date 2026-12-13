"""Exercise the scheduled job against the running local Worker with recorded sources."""

import json
import os
import sys
from datetime import date
from itertools import pairwise
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx

from pipeline.arxiv import ArxivRequestPacer
from pipeline.daily import run
from pipeline.ingest import IngestClient
from pipeline.test_prototype import FIXTURES, MODEL, replay_ai
from pipeline.tests.replay_clock import ReplayClock
from pipeline.tests.test_listing import FRIDAY, RESPONSES, replay_arxiv

clock = ReplayClock()
times: list[float] = []
prompts: list[str] = []
omit_usage = False


def source(request: httpx.Request) -> httpx.Response:
    times.append(clock.monotonic())
    assert "Authorization" not in request.headers
    if str(request.url) in RESPONSES:
        data = replay_arxiv(str(request.url))
    elif request.url.path == "/oai":
        paper = request.url.params["identifier"].removeprefix("oai:arXiv.org:")
        fixture = (
            Path(__file__).parent / "fixtures/figures-experiment/adam-metadata.xml"
        )
        data = fixture.read_bytes().replace(b"1412.6980", paper.encode())
    elif request.url.path == "/api/query":
        pinned = request.url.params["id_list"]
        if pinned == "1412.6980":
            pinned += "v9"
        data = (
            (FIXTURES / "adam.atom")
            .read_bytes()
            .replace(b"1412.6980v9", pinned.encode())
        )
    else:
        assert request.url.path.startswith("/pdf/")
        data = (FIXTURES / "adam-number-excerpts.pdf").read_bytes()
    return httpx.Response(200, content=data)


def ai(request: httpx.Request) -> httpx.Response:
    prompts.append(request.read().decode())
    if os.getenv("AI_BILLING") == "subscription":
        assert json.loads(request.content)["reasoning_effort"] == "medium"
    reply = replay_ai(request)
    if omit_usage:
        body = reply.json()
        del body["usage"]
        return httpx.Response(200, json=body)
    return reply


def replay(client: IngestClient, prices: Path, day: date = FRIDAY, *ids: str) -> dict:
    return run(
        day,
        client,
        classics=ids,
        prices_path=prices,
        arxiv_transport=httpx.MockTransport(source),
        arxiv_pacer=ArxivRequestPacer(
            now=clock.monotonic, pause=clock.sleep, interval=15
        ),
        ai_transport=httpx.MockTransport(ai),
    )


if __name__ == "__main__":
    client = IngestClient(sys.argv[1], sys.argv[2])
    os.environ.update(
        AI_MODEL=MODEL,
        AI_BILLING="metered",
        AI_BASE_URL="https://ai.example/openai/v1",
        AI_API_KEY="replay-key",
        AI_CONTEXT_TOKENS="20000",
        DAILY_LIMIT_USD_MICROS="500000",
    )
    with TemporaryDirectory() as directory:
        prices = Path(directory) / "prices.toml"
        prices.write_text(
            f'[models."{MODEL}"]\ninput_usd_per_million=1\noutput_usd_per_million=2\n'
        )
        if len(sys.argv) > 3:
            report = replay(client, prices)
            assert report["outcome"] == "succeeded", report
            assert any(sys.argv[3] in prompt for prompt in prompts)
        else:
            assert replay(client, prices, date(2026, 12, 5))["outcome"] == "succeeded"
            assert not times and not prompts
            report = replay(client, prices)
            assert report["outcome"] == "succeeded", report
            assert len(prompts) == 10
            assert all(end - start >= 15 for start, end in pairwise(times))
            assert replay(client, prices)["outcome"] == "succeeded"
            assert len(prompts) == 10
            assert (
                replay(client, prices, FRIDAY, "1412.6980", "1412.6980v9")["outcome"]
                == "succeeded"
            )
            assert len(prompts) == 11
            os.environ["DAILY_LIMIT_USD_MICROS"] = "230000"
            report = replay(client, prices, FRIDAY, "1412.6981v1", "1412.6982v1")
            assert report["outcome"] == "stopped", report
            assert len(prompts) == 12
            # Unknown usage must keep the full hold across the next invocation.
            omit_usage = True
            os.environ["DAILY_LIMIT_USD_MICROS"] = "250000"
            assert replay(client, prices, FRIDAY, "1412.6984v1")["outcome"] == "failed"
            assert replay(client, prices, FRIDAY, "1412.6985v1")["outcome"] == "stopped"
            assert len(prompts) == 13
            prices.write_text("[models]\n")
            assert replay(client, prices, FRIDAY, "1412.6983v1")["outcome"] == "failed"
            assert len(prompts) == 13
            omit_usage = False
            os.environ.update(AI_BILLING="subscription", AI_REASONING_EFFORT="medium")
            del os.environ["DAILY_LIMIT_USD_MICROS"]
            del os.environ["AI_CONTEXT_TOKENS"]
            report = replay(client, prices, FRIDAY, "1412.6986v1")
            assert report["outcome"] == "succeeded", report
            assert len(prompts) == 14
