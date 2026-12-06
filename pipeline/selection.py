"""Score new papers for the owner's prototype review."""

import re
from dataclasses import dataclass

from pipeline.arxiv import Paper

_EVALUATION = re.compile(r"\b(?:benchmarks?|baselines?)\b", re.IGNORECASE)
_PERCENTAGE = re.compile(r"\b[0-9]+(?:\.[0-9]+)?\s*\\?%")
_LIMITATION = re.compile(r"\blimitations?\b", re.IGNORECASE)


@dataclass(frozen=True)
class SelectionRecord:
    paper: Paper
    score: int
    reasons: tuple[str, ...]
    selected: bool


def _score(paper: Paper) -> tuple[Paper, int, tuple[str, ...]]:
    signals = (
        (
            paper.categories[:1] == ("cs.AI",),
            2,
            "arXiv lists AI as the primary category.",
        ),
        (
            _EVALUATION.search(paper.abstract),
            2,
            "The abstract mentions a benchmark or baseline.",
        ),
        (_PERCENTAGE.search(paper.abstract), 1, "The abstract reports a percentage."),
        (_LIMITATION.search(paper.abstract), 1, "The abstract mentions a limitation."),
    )
    score = sum(points for matched, points, _ in signals if matched)
    reasons = tuple(
        f"+{points}: {reason}" for matched, points, reason in signals if matched
    )
    return paper, score, reasons or ("No scoring signals matched.",)


def select_papers(papers: list[Paper], *, limit: int) -> list[SelectionRecord]:
    ranked = sorted(map(_score, papers), key=lambda item: (-item[1], item[0].arxiv_id))
    records = []
    for rank, (paper, score, reasons) in enumerate(ranked, start=1):
        selected = rank <= limit
        if selected:
            decision = f"Selected at rank {rank} of {len(ranked)} for {limit} places."
        else:
            decision = f"Outside the {limit} places at rank {rank} of {len(ranked)}."
        records.append(SelectionRecord(paper, score, (*reasons, decision), selected))
    return records
