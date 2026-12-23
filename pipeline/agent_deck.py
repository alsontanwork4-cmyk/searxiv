"""Let an agent write a deck as plain files, under the same checks as the API writer.

prepare writes paper.json and paper.txt. The agent adds style.css, slide-1.html,
slide-2.html, ... and deck.json. check renders and validates them, then saves
draft.json.gz for the private library plus a PNG preview of each slide.
"""

import argparse
import json
from base64 import b64decode
from pathlib import Path
from typing import Any

from pipeline.backfill_slide import paper_from_row, save_draft
from pipeline.deck_writer import DeckWritingError, complete_deck
from pipeline.verifier import check_numbers


def prepare(row: dict[str, Any], pdf: bytes, folder: Path) -> None:
    paper = paper_from_row(row, pdf)
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    (folder / "paper.json").write_text(json.dumps(row), encoding="utf-8")
    (folder / "paper.txt").write_text(paper.text, encoding="utf-8")


def check(folder: Path, *, model: str, effort: str) -> dict[str, Any]:
    destination = folder / "draft.json.gz"
    destination.unlink(missing_ok=True)
    row = json.loads((folder / "paper.json").read_text(encoding="utf-8"))
    paper = paper_from_row(row, (folder / "paper.txt").read_text(encoding="utf-8"))
    deck = json.loads((folder / "deck.json").read_text(encoding="utf-8"))
    deck.pop("designNote", None)
    deck["css"] = (folder / "style.css").read_text(encoding="utf-8")
    for number, slide in enumerate(deck["slides"], start=1):
        slide["html"] = (folder / f"slide-{number}.html").read_text(encoding="utf-8")
    complete_deck(paper, deck)
    for slide in deck["slides"]:
        image = slide.get("figure", slide)["image"]
        (folder / f"slide-{slide['number']}.png").write_bytes(
            b64decode(image.split(",", 1)[1])
        )
    evidence = check_numbers(deck, paper.text)
    save_draft(row, deck, evidence, destination, model=model, effort=effort)
    return {
        "slides": len(deck["slides"]),
        "unsupportedNumbers": sorted(
            {entry["value"] for entry in evidence if entry["status"] == "suspicious"}
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    start = commands.add_parser("prepare", help="extract a paper for an agent")
    start.add_argument("row", type=Path, help="catalog entry as JSON")
    start.add_argument("pdf", type=Path)
    start.add_argument("folder", type=Path)
    finish = commands.add_parser("check", help="render, validate and save the draft")
    finish.add_argument("folder", type=Path)
    finish.add_argument("--model", required=True)
    finish.add_argument("--effort", required=True)
    args = parser.parse_args()
    try:
        if args.command == "prepare":
            row = json.loads(args.row.read_text(encoding="utf-8"))
            prepare(row, args.pdf.read_bytes(), args.folder)
        else:
            print(json.dumps(check(args.folder, model=args.model, effort=args.effort)))
    except (OSError, ValueError, KeyError, DeckWritingError) as error:
        parser.exit(1, f"NOT SAVED: {error}\n")


if __name__ == "__main__":
    main()
