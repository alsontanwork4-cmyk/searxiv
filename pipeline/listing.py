"""Run the prototype that turns one arXiv listing into selection records."""

import argparse
import json
from dataclasses import asdict, dataclass
from datetime import date
from xml.etree.ElementTree import ParseError

import httpx

from pipeline.arxiv import ArxivClient, ArxivRequestPacer
from pipeline.selection import SelectionRecord, select_papers

DEFAULT_LIMIT = 10


@dataclass(frozen=True)
class ListingResult:
    listing_date: str
    records: list[SelectionRecord]
    message: str | None = None


def run_listing(
    day: date, arxiv: ArxivClient, *, limit: int = DEFAULT_LIMIT
) -> ListingResult:
    if limit < 0:
        raise ValueError("The selection limit must be zero or greater.")
    if day.weekday() >= 5:
        return ListingResult(
            day.isoformat(), [], "Nothing new. arXiv has no weekend listing."
        )
    return ListingResult(
        day.isoformat(), select_papers(arxiv.listing(day), limit=limit)
    )


def main(
    argv: list[str] | None = None,
    *,
    arxiv_transport: httpx.BaseTransport | None = None,
    arxiv_pacer: ArxivRequestPacer | None = None,
) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("date", type=date.fromisoformat, metavar="YYYY-MM-DD")
    parser.add_argument(
        "--limit",
        type=int,
        default=DEFAULT_LIMIT,
        help="papers to select (default: 10)",
    )
    args = parser.parse_args(argv)
    try:
        with ArxivClient(transport=arxiv_transport, pacer=arxiv_pacer) as arxiv:
            result = run_listing(args.date, arxiv, limit=args.limit)
    except (OSError, ParseError, ValueError) as error:
        parser.exit(1, f"{parser.prog}: {error}\n")
    print(json.dumps(asdict(result), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
