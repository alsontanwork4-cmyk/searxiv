"""Submit weekday picks, requested revisions or a batch of classics for review."""

import argparse
import os
from base64 import b64decode
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import ROUND_CEILING, Decimal
from http.client import HTTPException
from pathlib import Path
from typing import Any
from uuid import uuid4
from xml.etree.ElementTree import ParseError

import httpx
from dotenv import load_dotenv
from pypdf.errors import PyPdfError

from pipeline.arxiv import ArxivClient, ArxivRequestPacer
from pipeline.deck_writer import AISettings, DeckWritingError, write_deck
from pipeline.ingest import IngestClient, RunOutcome
from pipeline.listing import run_listing
from pipeline.prototype import DEFAULT_PRICES, model_price
from pipeline.source_reader import parse_id, read_paper
from pipeline.verifier import check_numbers


@dataclass(frozen=True)
class Pick:
    source: str
    licence: str | None = None
    request_id: int | None = None
    note: str | None = None


def _picks(
    day: date, client: IngestClient, arxiv: ArxivClient, classics: Sequence[str]
) -> Iterator[Pick]:
    if classics:
        yield from [Pick(parse_id(source)[0]) for source in classics]
        return
    if day.weekday() >= 5:
        return
    limit = client.request("selection")["limit"]
    if type(limit) is not int or not 0 <= limit <= 100:
        raise ValueError("Invalid daily selection limit.")
    records = run_listing(day, arxiv, limit=limit).records
    client.request(
        "selection",
        {
            "day": day.isoformat(),
            "records": [
                {
                    "arxivId": row.paper.arxiv_id,
                    "paperVersion": row.paper.version,
                    "title": row.paper.title,
                    "score": row.score,
                    "reasons": row.reasons,
                    "selected": row.selected,
                }
                for row in records
            ],
        },
    )
    for request in client.request("regenerations")["requests"]:
        yield Pick(
            f"{request['arxivId']}v{request['paperVersion']}",
            request_id=request["requestId"],
            note=request["note"],
        )
    for row in records:
        if row.selected:
            yield Pick(f"{row.paper.arxiv_id}v{row.paper.version}", row.paper.licence)


def _positive_setting(name: str) -> int:
    value = int(os.environ[name])
    if value <= 0:
        raise ValueError(f"Set a positive {name}.")
    return value


def _micros(value: Decimal) -> int:
    return int(value.to_integral_value(rounding=ROUND_CEILING))


def run(
    day: date,
    client: IngestClient,
    *,
    classics: Sequence[str] = (),
    prices_path: Path = DEFAULT_PRICES,
    arxiv_transport: httpx.BaseTransport | None = None,
    arxiv_pacer: ArxivRequestPacer | None = None,
    ai_transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    prefix = "classics" if classics else f"weekday:{day}"
    run_id = f"{prefix}:{uuid4()}"
    outcome: RunOutcome = "succeeded"
    submitted = 0
    design_notes: list[str] = []
    settings = None
    price = None
    reserve = limit = None
    billing = os.getenv("AI_BILLING") or "metered"
    step = "loading the selection"
    message = ""
    try:
        # The web listing and PDF host request a longer interval than the API.
        with ArxivClient(
            transport=arxiv_transport,
            pacer=arxiv_pacer or ArxivRequestPacer(interval=15),
        ) as arxiv:
            for pick in _picks(day, client, arxiv, classics):
                step = "checking for an existing deck"
                source = parse_id(pick.source)
                if (
                    pick.request_id is None
                    and client.request(
                        "exists",
                        {
                            "arxivId": source["id"],
                            "paperVersion": None
                            if classics
                            else int(source["version"]),
                        },
                    )["exists"]
                ):
                    continue
                step = "checking the model price, context window and daily budget"
                if settings is None:
                    settings = AISettings.from_environment()
                    if billing == "metered":
                        price = model_price(prices_path, settings.model)
                        if not price or max(price) == 0:
                            raise ValueError("A priced model is required.")
                        # USD per million tokens equals microdollars per token.
                        reserve = _micros(
                            max(price) * _positive_setting("AI_CONTEXT_TOKENS")
                        )
                        limit = _positive_setting("DAILY_LIMIT_USD_MICROS")
                    elif billing != "subscription":
                        raise ValueError("Unknown billing mode.")
                step = "reading the source paper"
                paper = read_paper(arxiv, pick.source)
                licence = pick.licence
                if classics:
                    metadata = arxiv.metadata(paper.arxiv_id)
                    if metadata.version == paper.version:
                        licence = metadata.licence
                step = "reserving the maximum cost"
                reservation = client.request(
                    "charges",
                    {
                        "arxivId": paper.arxiv_id,
                        "paperVersion": paper.version,
                        "requestId": pick.request_id,
                        "billing": billing,
                        "model": settings.model,
                        "effort": settings.reasoning_effort,
                        "reserveUsdMicros": reserve,
                        "dailyLimitUsdMicros": limit,
                    },
                )
                if reservation.get("exhausted"):
                    outcome = "failed"
                    message = "Regeneration attempts exhausted. Previous draft returned for review."
                    continue
                if reservation.get("stopped"):
                    outcome = "stopped"
                    message = "The next request would exceed the daily spending limit."
                    break
                charge = reservation["chargeId"]
                step = "writing the deck"
                try:
                    result = write_deck(
                        paper,
                        settings,
                        transport=ai_transport,
                        reviewer_note=pick.note,
                        earlier_designs=tuple(design_notes),
                    )
                except DeckWritingError as error:
                    result = error
                cost = 0
                if price is not None:
                    if result.input_tokens is None or result.output_tokens is None:
                        raise ValueError("Unknown usage. Keep the reservation.")
                    cost = _micros(
                        result.input_tokens * price[0] + result.output_tokens * price[1]
                    )
                step = "recording the AI cost"
                client.request(
                    "charges/settle",
                    {
                        "chargeId": charge,
                        "costUsdMicros": cost,
                        "inputTokens": result.input_tokens,
                        "outputTokens": result.output_tokens,
                    },
                )
                if isinstance(result, DeckWritingError):
                    step = "validating the generated deck"
                    raise result
                step = "storing original illustrations"
                for slide in result.deck["slides"]:
                    figure = slide if slide["type"] == "figure" else slide.get("figure")
                    if figure:
                        png = b64decode(figure["image"].split(",", 1)[1], validate=True)
                        figure["image"] = client.store_figure(png)
                step = "checking evidence and submitting for review"
                client.submit_deck(
                    result.deck,
                    check_numbers(result.deck, paper.text),
                    cost_usd_micros=cost,
                    charge_id=charge,
                    classic=bool(classics),
                    request_id=pick.request_id,
                    paper_metadata={
                        "primaryTopic": paper.category.removeprefix("cs."),
                        "abstract": paper.abstract,
                        "licence": licence,
                    },
                )
                if result.design_note:
                    design_notes.append(result.design_note)
                submitted += 1
                if reserve is not None and cost > reserve:
                    outcome = "stopped"
                    message = "Reported usage exceeded the configured context budget."
                    break
    except (
        ArithmeticError,
        DeckWritingError,
        HTTPException,
        LookupError,
        OSError,
        ParseError,
        PyPdfError,
        TypeError,
        ValueError,
    ) as error:
        # Upstream exceptions can contain private text or URLs. Report only the stage.
        outcome = "failed"
        message = f"Failed while {step} ({type(error).__name__})."
    return client.report_run(
        run_id, outcome, message=f"{submitted} submitted for review. {message}".strip()
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prices", type=Path, default=DEFAULT_PRICES)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--day", type=date.fromisoformat, default=datetime.now(UTC).date()
    )
    mode.add_argument("--classics", nargs="+", default=())
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env", interpolate=False)
    try:
        client = IngestClient(
            os.environ["SEARXIV_URL"], os.environ["PIPELINE_INGEST_TOKEN"]
        )
        report = run(args.day, client, classics=args.classics, prices_path=args.prices)
    except (HTTPException, LookupError, OSError, ValueError) as error:
        parser.exit(1, f"Could not report to ingest ({type(error).__name__}).\n")
    print(report["outcome"], report["message"])
    if report["outcome"] != "succeeded":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
