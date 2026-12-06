"""Run the one-paper deck prototype without publishing its output."""

import argparse
import json
import tomllib
from decimal import Decimal
from pathlib import Path

import httpx
from dotenv import load_dotenv

from pipeline.arxiv import ArxivClient, ArxivRequestPacer
from pipeline.deck_page import render_page
from pipeline.deck_writer import AISettings, DeckWritingError, write_deck
from pipeline.source_reader import read_paper
from pipeline.verifier import check_numbers

DEFAULT_PRICES = Path(__file__).with_name("model_prices.toml")


def model_price(path: Path, model: str) -> tuple[Decimal, Decimal] | None:
    try:
        with path.open("rb") as file:
            prices = tomllib.load(file, parse_float=Decimal)["models"]
        rates = prices.get(model)
    except (OSError, ValueError, KeyError, AttributeError):
        raise ValueError("Could not read the model price table.") from None
    if rates is None:
        return None

    def rate(key: str) -> Decimal:
        value = rates.get(key) if isinstance(rates, dict) else None
        if type(value) is int or isinstance(value, Decimal):
            amount = Decimal(value)
            if amount.is_finite() and amount >= 0:
                return amount
        raise ValueError(f"Set {key} to a non-negative USD price.")

    return rate("input_usd_per_million"), rate("output_usd_per_million")


def estimate_cost(
    input_tokens: int | None,
    output_tokens: int | None,
    price: tuple[Decimal, Decimal] | None,
) -> tuple[str | None, str]:
    if price is None:
        return None, "Unknown: no price is configured for the writing model."
    if input_tokens is None or output_tokens is None:
        return None, "Unknown: the AI response did not include both token counts."
    input_rate, output_rate = price
    total = (input_tokens * input_rate + output_tokens * output_rate) / 1_000_000
    return format(total.normalize(), "f"), "Estimated from configured token prices."


def run(
    arxiv_id: str,
    output_dir: Path,
    *,
    prices_path: Path = DEFAULT_PRICES,
    arxiv_transport: httpx.BaseTransport | None = None,
    arxiv_pacer: ArxivRequestPacer | None = None,
    ai_transport: httpx.BaseTransport | None = None,
) -> None:
    settings = AISettings.from_environment()
    price = model_price(prices_path, settings.model)
    with ArxivClient(transport=arxiv_transport, pacer=arxiv_pacer) as arxiv:
        paper = read_paper(arxiv, arxiv_id)
    written = write_deck(paper, settings, transport=ai_transport)
    evidence = check_numbers(written.deck, paper.text)
    cost, cost_note = estimate_cost(written.input_tokens, written.output_tokens, price)
    page = render_page(paper, written.deck)
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "deck.json").write_text(
        json.dumps(written.deck, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    report = {
        "arxivId": paper.arxiv_id,
        "paperVersion": paper.version,
        "inputTokens": written.input_tokens,
        "outputTokens": written.output_tokens,
        "costUsd": cost,
        "costNote": cost_note,
        "numberCheck": {
            "checked": len(evidence),
            "unsupported": sum(entry["status"] == "suspicious" for entry in evidence),
        },
    }
    (output_dir / "run.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    (output_dir / "index.html").write_text(page, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arxiv_id", help="arXiv ID with an optional version suffix")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--prices", type=Path, default=DEFAULT_PRICES)
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env", interpolate=False)
    try:
        run(args.arxiv_id, args.output_dir, prices_path=args.prices)
    except (OSError, ValueError, DeckWritingError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Deck, review page, evidence and run report written to {args.output_dir}")


if __name__ == "__main__":
    main()
