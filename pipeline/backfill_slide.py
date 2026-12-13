"""Generate one local review draft from a catalog entry and its versioned PDF."""

import gzip
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any

from pipeline.deck_writer import AISettings, write_deck
from pipeline.source_reader import Paper, extract_pdf_text
from pipeline.verifier import check_numbers


def generate(row: dict[str, Any], pdf: bytes, destination: Path) -> None:
    settings = AISettings.from_environment()
    paper = Paper(
        row["id"],
        row["version"],
        row["title"],
        tuple(json.loads(row["authors"])),
        row["published"],
        row["abstract"],
        extract_pdf_text(pdf),
        row["categories"].split()[0],
    )
    result = write_deck(
        paper,
        settings,
        reviewer_note=(
            "I find light colors easier to read. I want the visuals to help me see "
            "how the ideas connect even before I read the explanation."
        ),
    )
    draft = {
        "deck": result.deck,
        "evidence": check_numbers(result.deck, paper.text),
        "licence": row["licence"],
        "model": settings.model,
        "effort": settings.reasoning_effort,
        "inputTokens": result.input_tokens,
        "outputTokens": result.output_tokens,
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
