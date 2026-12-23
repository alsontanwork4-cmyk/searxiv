"""Generate one local review draft from a catalog entry and its versioned PDF."""

import gzip
import json
from collections.abc import Sequence
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any

from pipeline.deck_writer import AISettings, write_deck
from pipeline.source_reader import Paper, extract_pdf_text, plain_name
from pipeline.verifier import NumberEvidence, check_numbers


def paper_from_row(row: dict[str, Any], source: bytes | str) -> Paper:
    return Paper(
        row["id"],
        row["version"],
        plain_name(row["title"]),
        tuple(plain_name(name) for name in json.loads(row["authors"])),
        row["published"],
        row["abstract"],
        extract_pdf_text(source) if isinstance(source, bytes) else source,
        row["categories"].split()[0],
    )


def save_draft(
    row: dict[str, Any],
    deck: dict[str, Any],
    evidence: Sequence[NumberEvidence],
    destination: Path,
    *,
    model: str,
    effort: str | None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
) -> None:
    draft = {
        "deck": deck,
        "evidence": evidence,
        "licence": row["licence"],
        "model": model,
        "effort": effort,
        "inputTokens": input_tokens,
        "outputTokens": output_tokens,
    }
    destination.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with NamedTemporaryFile(dir=destination.parent, delete=False) as tmp:
        path = Path(tmp.name)
        try:
            payload = json.dumps(draft, ensure_ascii=False).encode()
            tmp.write(
                gzip.compress(payload, compresslevel=3)
                if destination.suffix == ".gz"
                else payload
            )
            tmp.close()
            path.replace(destination)
        finally:
            path.unlink(missing_ok=True)


def generate(row: dict[str, Any], pdf: bytes, destination: Path) -> None:
    settings = AISettings.from_environment()
    paper = paper_from_row(row, pdf)
    result = write_deck(
        paper,
        settings,
        reviewer_note=(
            "I find light colors easier to read. I want the visuals to help me see "
            "how the ideas connect even before I read the explanation."
        ),
    )
    save_draft(
        row,
        result.deck,
        check_numbers(result.deck, paper.text),
        destination,
        model=settings.model,
        effort=settings.reasoning_effort,
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
    )
