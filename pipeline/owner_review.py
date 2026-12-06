"""Prepare the owner's review pack from the recorded weekday listing."""

import argparse
import fcntl
import json
from collections.abc import Callable, Generator
from contextlib import contextmanager
from datetime import date
from functools import wraps
from pathlib import Path
from time import monotonic
from typing import Any, Concatenate

import httpx
from dotenv import load_dotenv
from pypdf.errors import PyPdfError

from pipeline.arxiv import ArxivClient, ArxivRequestPacer
from pipeline.deck_contract import check_deck
from pipeline.deck_page import render_page
from pipeline.deck_writer import AISettings, DeckWritingError, WrittenDeck, write_deck
from pipeline.figure_review import reuse_licences
from pipeline.listing import ListingResult, run_listing
from pipeline.prototype import DEFAULT_PRICES, estimate_cost, model_price
from pipeline.review_figures import attach_figure
from pipeline.review_pack import write_pack
from pipeline.selection import SelectionRecord
from pipeline.source_reader import Paper, read_abstracts, read_paper
from pipeline.verifier import check_numbers

_DAY = date(2026, 12, 4)
_FIXTURES = Path(__file__).with_name("tests") / "fixtures"
_CHOICES = Path(__file__).with_name("fixtures") / "owner-review-figures.json"
_MAX_REQUESTS = 14
_OUTPUT = Path(".scratch/paper-deck-app/prototype-review")


def _recorded_listing() -> ListingResult:
    def respond(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/list/cs.AI/recent":
            filename = "arxiv-cs-ai-recent.html"
        elif request.url.path == "/oai":
            filename = f"arxiv-cs-ai-{_DAY}-oai.xml"
        else:
            raise ValueError("The recorded listing does not contain that request.")
        return httpx.Response(200, content=(_FIXTURES / filename).read_bytes())

    # The listing is read from disk. Only the shared live client needs to wait.
    with ArxivClient(
        transport=httpx.MockTransport(respond),
        pacer=ArxivRequestPacer(now=lambda: 0, pause=lambda _: None),
    ) as arxiv:
        return run_listing(_DAY, arxiv)


def _write_json(path: Path, value: object) -> None:
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    temporary.replace(path)


class GenerationBudget:
    def __init__(self, path: Path) -> None:
        self.path = path
        try:
            total = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            total = 0
        if type(total) is not int or not 0 <= total <= _MAX_REQUESTS:
            raise ValueError("Could not read the saved generation request count.")
        self.previous = self.total = total

    def reserve(self) -> None:
        if self.total >= _MAX_REQUESTS:
            raise DeckWritingError("The generation request limit has been reached.")
        _write_json(self.path, self.total + 1)
        self.total += 1


def _one_review_at_a_time[**P, T](
    function: Callable[Concatenate[Path, P], T],
) -> Callable[Concatenate[Path, P], T]:
    @wraps(function)
    def locked(output: Path, /, *args: P.args, **kwargs: P.kwargs) -> T:
        state = output / ".review-state"
        state.mkdir(parents=True, exist_ok=True)
        with (state / "lock").open("a", encoding="utf-8") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            return function(output, *args, **kwargs)

    return locked


class Timings:
    def __init__(self, now: Callable[[], float]) -> None:
        self.now = now
        self.seconds: dict[str, float] = {}

    @contextmanager
    def step(self, name: str) -> Generator[None]:
        start = self.now()
        try:
            yield
        finally:
            self.seconds[name] = round(
                self.seconds.get(name, 0) + self.now() - start, 3
            )


def _completed(directory: Path, identity: dict[str, Any]) -> dict | None:
    try:
        report = json.loads((directory / "run.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if (
        isinstance(report, dict)
        and report.get("status") == "ready"
        and all(report.get(key) == value for key, value in identity.items())
        and all(
            (directory / name).is_file()
            for name in ("deck.json", "evidence.json", "index.html")
        )
    ):
        return report
    return None


def _prepare_deck(
    arxiv: ArxivClient,
    record: SelectionRecord,
    directory: Path,
    write: Callable[[Paper], WrittenDeck],
    timings: Timings,
    allowed: set[str],
    choices: dict[str, dict[str, str]],
    report: dict[str, Any],
) -> None:
    pinned = f"{record.paper.arxiv_id}v{record.paper.version}"
    with timings.step("fetchPaper"):
        directory.mkdir(parents=True, exist_ok=True)
        paper = read_paper(arxiv, pinned, pdf_path=directory / "paper.pdf")
        report["title"] = paper.title
    with timings.step("writeDeck"):
        written = write(paper)
        report.update(
            inputTokens=written.input_tokens, outputTokens=written.output_tokens
        )
    with timings.step("attachFigure"):
        figure_source, figure_note = attach_figure(
            arxiv,
            paper,
            written.deck,
            directory,
            licence=record.paper.licence,
            allowed=allowed,
            choice=choices.get(pinned),
        )
    with timings.step("checkContract"):
        if not check_deck(written.deck)["valid"]:
            raise ValueError("The finished deck failed the deck contract.")
    with timings.step("checkNumbers"):
        evidence = check_numbers(written.deck, paper.text)
    with timings.step("writeReviewFiles"):
        _write_json(directory / "deck.json", written.deck)
        _write_json(directory / "evidence.json", evidence)
        (directory / "index.html").write_text(
            render_page(paper, written.deck, local_pdf=True), encoding="utf-8"
        )
    report.update(
        figureSource=figure_source,
        figureNote=figure_note,
        numberCheck={
            "checked": len(evidence),
            "unsupported": sum(entry["status"] == "suspicious" for entry in evidence),
        },
    )


def _failure_reason(error: Exception) -> str:
    if isinstance(error, (ValueError, DeckWritingError)):
        return str(error)
    if isinstance(error, PyPdfError):
        return "The arXiv PDF could not be read."
    if isinstance(error, OSError):
        return "Could not write the local review files."
    return f"Could not complete this step ({type(error).__name__})."


def _selection_details(record: SelectionRecord) -> dict[str, Any]:
    paper = record.paper
    pinned = f"{paper.arxiv_id}v{paper.version}"
    return {
        "versionedId": pinned,
        "directory": pinned.replace("/", "-"),
        "arxivUrl": paper.arxiv_url,
        "title": paper.title if paper.title != "[redacted]" else pinned,
        "score": record.score,
        "reasons": record.reasons,
    }


def _closest_papers(
    arxiv: ArxivClient, listing: ListingResult, cache: Path
) -> list[dict[str, Any]]:
    left_out = [record for record in listing.records if not record.selected]
    if not left_out:
        return []
    closest = [
        _selection_details(record)
        for record in left_out
        if record.score == left_out[0].score
    ]
    try:
        abstracts = json.loads(cache.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        abstracts = {}
    missing = [
        paper["versionedId"]
        for paper in closest
        if paper["versionedId"] not in abstracts
    ]
    if missing:
        try:
            abstracts.update(read_abstracts(arxiv, missing))
        except ValueError:
            pass
        _write_json(cache, abstracts)
    for paper in closest:
        paper.update(
            {
                key: value
                for key, value in abstracts.get(paper["versionedId"], {}).items()
                if value
            }
        )
    return closest


def _restore_pdf(arxiv: ArxivClient, path: Path, url: str) -> str | None:
    if path.is_file():
        return None
    try:
        pdf = arxiv.get(url)
        if not pdf.startswith(b"%PDF-"):
            return "arXiv did not return a PDF."
        path.write_bytes(pdf)
    except (OSError, ValueError) as error:
        return _failure_reason(error)
    return None


@_one_review_at_a_time
def run(
    output: Path,
    *,
    prices_path: Path = DEFAULT_PRICES,
    choices_path: Path = _CHOICES,
    arxiv_transport: httpx.BaseTransport | None = None,
    arxiv_pacer: ArxivRequestPacer | None = None,
    ai_transport: httpx.BaseTransport | None = None,
    now: Callable[[], float] = monotonic,
    on_paper: Callable[[dict[str, Any]], None] | None = None,
) -> dict[str, Any]:
    timings = Timings(now)
    with timings.step("selectPapers"):
        listing = _recorded_listing()
    budget = GenerationBudget(output / ".review-state" / "generation-requests.json")
    allowed = reuse_licences()
    choices = json.loads(choices_path.read_text(encoding="utf-8"))
    settings = None
    price = None

    def write(paper: Paper) -> WrittenDeck:
        nonlocal settings, price
        if settings is None:
            configured = AISettings.from_environment()
            price = model_price(prices_path, configured.model)
            settings = configured
        budget.reserve()
        return write_deck(
            paper, settings, transport=ai_transport, include_method_steps=True
        )

    reports = []
    with ArxivClient(transport=arxiv_transport, pacer=arxiv_pacer) as arxiv:
        for record in listing.records:
            if not record.selected:
                continue
            details = _selection_details(record)
            selection = record.paper
            directory = output / details["directory"]
            identity = {
                "arxivId": selection.arxiv_id,
                "paperVersion": selection.version,
            }
            finished = _completed(directory, identity)
            if finished is not None:
                with timings.step("restoreOfflinePdf"):
                    offline_error = _restore_pdf(
                        arxiv, directory / "paper.pdf", selection.pdf_url
                    )
                cached = {**details, **finished}
                if offline_error is not None:
                    cached["offlinePdfError"] = offline_error
                reports.append(cached)
                if on_paper is not None:
                    on_paper(finished)
                continue
            deck_timings = Timings(now)
            report: dict[str, Any] = {
                **identity,
                "seconds": deck_timings.seconds,
                "inputTokens": None,
                "outputTokens": None,
            }
            try:
                _prepare_deck(
                    arxiv,
                    record,
                    directory,
                    write,
                    deck_timings,
                    allowed,
                    choices,
                    report,
                )
                report["status"] = "ready"
            except (
                ValueError,
                DeckWritingError,
                PyPdfError,
                OSError,
                LookupError,
                OverflowError,
            ) as error:
                report.update(
                    status="failed",
                    failedStep=next(reversed(deck_timings.seconds), "prepareDeck"),
                    reason=_failure_reason(error),
                )
                if isinstance(error, DeckWritingError):
                    report.update(
                        inputTokens=error.input_tokens, outputTokens=error.output_tokens
                    )
            cost, cost_note = estimate_cost(
                report["inputTokens"], report["outputTokens"], price
            )
            report.update(costUsd=cost, costNote=cost_note)
            if report["status"] == "ready":
                try:
                    _write_json(directory / "run.json", report)
                except OSError as error:
                    report.update(
                        status="failed",
                        failedStep="writeReviewFiles",
                        reason=_failure_reason(error),
                    )
            reports.append({**details, **report})
            if on_paper is not None:
                on_paper(report)
        with timings.step("readClosestAbstracts"):
            nearby = _closest_papers(
                arxiv, listing, output / ".review-state" / "nearby.json"
            )
    summary = {
        "listingDate": listing.listing_date,
        "selectionListed": len(listing.records),
        "seconds": timings.seconds,
        "generationRequests": budget.total - budget.previous,
        "generationRequestsTotal": budget.total,
        "generationRequestLimit": _MAX_REQUESTS,
        "papers": reports,
        "nearby": nearby,
    }
    with timings.step("writeReviewPack"):
        write_pack(output, summary)
    _write_json(output / "review-run.json", summary)
    return summary


def _show_paper(report: dict[str, Any]) -> None:
    pinned = f"{report['arxivId']}v{report['paperVersion']}"
    reason = f" ({report['reason']})" if report["status"] == "failed" else ""
    print(f"{pinned} {report['status']}{reason}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prices", type=Path, default=DEFAULT_PRICES)
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env", interpolate=False)
    try:
        report = run(_OUTPUT, prices_path=args.prices, on_paper=_show_paper)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    ready = sum(paper["status"] == "ready" for paper in report["papers"])
    print(f"{ready}/{len(report['papers'])} decks ready in {_OUTPUT}")
    print(
        f"Generation requests this run: {report['generationRequests']} "
        f"({report['generationRequestsTotal']}/{_MAX_REQUESTS} reserved in total)."
    )


if __name__ == "__main__":
    main()
