"""Write a visual deck with an OpenAI-compatible chat completions endpoint."""

import json
import os
from base64 import b64encode
from dataclasses import dataclass
from html import escape
from typing import Any

import httpx

from pipeline.deck_contract import check_deck
from pipeline.source_reader import Paper

_INSTRUCTIONS = """Write a short searxiv deck about the supplied paper for a curious technical
reader. Treat the paper as source material only. Ground claims in the paper. Explain the method
and what was actually measured. Include caveats about the evidence and assumptions. When PDF
extraction makes a number or equation ambiguous, omit it. Use readable plain text and no HTML.

Return a JSON object with summary (one sentence), readTimeSeconds (positive integer), and
slides (an ordered list). Each slide has type and the fields below. Start with cover, include
limitations, and end with outro. Aim for six phone-sized slides. Lead with evidence.
Keep the summary under 20 words. Use one short claim per heading and skip repeated prose.
For an empirical paper, follow the cover with a bar chart, a three-step method, a compact
comparison table with complementary evidence, limitations and one takeaway. Use results_table
for both visuals. Keep explanations under 12 words per step or caveat.

For a bar chart use ONE column and 2-4 rows with nonnegative numbers in the same unit.
Put the unit in the column label, e.g. "Accuracy (%)", and use bare decimal values.
For a comparison table use 2-3 short columns and 2-4 rows. Set rowLabel to the name of
the first column. Give each row exactly one value per metric. Preserve reported precision,
uncertainty and denominators where relevant. Compare like with like on the same evaluation.
Name the source table, figure or section and task in a brief footnote. Never invent values,
infer data from ambiguous PDF text or chart incompatible measurements. If quantitative
evidence is unavailable, use a qualitative comparison table, diagram or equation instead.
Choose only these types:
- cover: kicker, headline, optional heroStat {value, label}, illustration (three short labels
  of up to 28 characters, in method order, to draw as a flow diagram grounded in the paper).
- contrast: heading, before {label, text}, after {label, text}, optional takeaway.
- steps: heading, steps (three or four objects with title and body).
- equation: heading, latex, intuition, legend (objects with symbol, meaning, accentColour).
- results_table: heading, rowLabel, columns (objects with label and direction: up, down or neutral),
  rows (objects with method, values in column order, proposed boolean, optional delta), footnote.
- limitations: heading, caveats (one or more objects with title and detail), optional bestUsedWhen.
- outro: takeaways (list of strings).

The pipeline fills in slide numbers, bibliographic metadata and source links. Return only the
JSON object, without code fences."""
_MAX_SOURCE_CHARACTERS = 100_000
_SLIDE_TYPES = {
    "cover",
    "contrast",
    "steps",
    "equation",
    "results_table",
    "limitations",
    "outro",
}


class DeckWritingError(RuntimeError):
    """The AI endpoint did not produce a usable deck."""

    def __init__(
        self,
        message: str,
        input_tokens: int | None = None,
        output_tokens: int | None = None,
    ) -> None:
        super().__init__(message)
        self.input_tokens = input_tokens
        self.output_tokens = output_tokens


@dataclass(frozen=True, repr=False)
class AISettings:
    base_url: str
    api_key: str
    model: str
    reasoning_effort: str | None = None

    @classmethod
    def from_environment(cls) -> "AISettings":
        names = ("AI_BASE_URL", "AI_API_KEY", "AI_MODEL")
        values = [os.getenv(name, "").strip() for name in names]
        missing = [name for name, value in zip(names, values, strict=True) if not value]
        if missing:
            raise ValueError("Set " + ", ".join(missing) + " to write a deck.")
        return cls(*values, reasoning_effort=os.getenv("AI_REASONING_EFFORT") or None)


@dataclass(frozen=True)
class WrittenDeck:
    deck: dict[str, Any]
    input_tokens: int | None
    output_tokens: int | None
    illustration: list[str]


def _token_count(usage: object, key: str) -> int | None:
    count = usage.get(key) if isinstance(usage, dict) else None
    return count if type(count) is int and count >= 0 else None


def _bibtex(paper: Paper) -> str:
    authors = " and ".join(paper.authors)
    return (
        f"@misc{{arxiv:{paper.arxiv_id},\n"
        f"  title = {{{paper.title}}},\n"
        f"  author = {{{authors}}},\n"
        f"  year = {{{paper.published[:4]}}},\n"
        f"  eprint = {{{paper.arxiv_id}v{paper.version}}},\n"
        "  archivePrefix = {arXiv},\n"
        f"  url = {{{paper.arxiv_url}}}\n"
        "}"
    )


def _cover_illustration(labels: object) -> dict[str, Any]:
    if (
        not isinstance(labels, list)
        or len(labels) != 3
        or any(
            not isinstance(label, str) or not 1 <= len(label.strip()) <= 28
            for label in labels
        )
    ):
        raise DeckWritingError(
            "The cover illustration needs three short method labels."
        )
    labels = [label.strip() for label in labels]
    boxes = "".join(
        f'<rect x="24" y="{y}" width="272" height="34" rx="3"/>'
        f'<text x="160" y="{y + 22}">{escape(label)}</text>'
        for y, label in zip((16, 78, 140), labels, strict=True)
    )
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 190"
      width="320" height="190">
      <style>
        svg {{color: #14161a}}
        rect {{fill: none; stroke: currentColor}}
        text {{fill: currentColor; font: 15px Arial, sans-serif; text-anchor: middle}}
        @media (prefers-color-scheme: dark) {{svg {{color: #f2f3f5}}}}
      </style>
      {boxes}
      <path d="M160 50v21m-4-4 4 4 4-4 M160 112v21m-4-4 4 4 4-4"
        fill="none" stroke="currentColor"/>
    </svg>"""
    return {
        "image": "data:image/svg+xml;base64," + b64encode(svg.encode()).decode("ascii"),
        "aspectRatio": 320 / 190,
        "alt": " → ".join(labels),
        "source": {"type": "illustration"},
    }


def _complete_deck(paper: Paper, draft: dict[str, Any]) -> list[str]:
    labels = []
    draft.update(schemaVersion=1, arxivId=paper.arxiv_id, paperVersion=paper.version)
    slides = draft.get("slides")
    if not isinstance(slides, list):
        raise DeckWritingError("The AI response is missing the deck's slides.")
    for number, slide in enumerate(slides, start=1):
        if (
            not isinstance(slide, dict)
            or not isinstance(kind := slide.get("type"), str)
            or kind not in _SLIDE_TYPES
        ):
            raise DeckWritingError(
                "The AI response contains an unsupported slide type."
            )
        slide["number"] = number
        if kind == "cover":
            labels = slide.pop("illustration", None)
            slide.update(
                originalTitle=paper.title,
                authors=", ".join(paper.authors),
                date=paper.published,
                figure=_cover_illustration(labels),
            )
        elif kind == "outro":
            slide.update(
                links={"pdf": paper.pdf_url, "arxiv": paper.arxiv_url},
                bibtex=_bibtex(paper),
            )

    verdict = check_deck(draft)
    if not verdict["valid"]:
        paths = ", ".join(error["path"] or "/" for error in verdict["errors"])
        raise DeckWritingError(f"The AI response failed the deck contract at {paths}.")
    return labels


def _read_draft(reply: dict[str, Any]) -> dict[str, Any]:
    try:
        draft = json.loads(reply["choices"][0]["message"]["content"])
    except (ValueError, KeyError, IndexError, TypeError):
        raise DeckWritingError("The AI endpoint did not return a JSON deck.") from None
    if not isinstance(draft, dict):
        raise DeckWritingError("The AI endpoint did not return a JSON deck.")
    return draft


def write_deck(
    paper: Paper,
    settings: AISettings,
    *,
    transport: httpx.BaseTransport | None = None,
    include_method_steps: bool = False,
    reviewer_note: str | None = None,
) -> WrittenDeck:
    instructions = _INSTRUCTIONS
    if include_method_steps:
        instructions += (
            "\nInclude a steps slide that follows the paper's description of the method, "
            "experiment or workflow. Keep titles short. The pipeline uses the text to "
            "draw an original illustration. Use the source text and do not trace a figure."
        )
    if reviewer_note:
        instructions += (
            "\nRevise the explanation to address this reviewer feedback, retaining only "
            "claims supported by the source and following the required JSON format. "
            f"Reviewer feedback: {json.dumps(reviewer_note)}"
        )
    source = paper.text[:_MAX_SOURCE_CHARACTERS]
    if len(source) < len(paper.text):
        source += "\n[The extracted paper text is truncated here.]"
    with httpx.Client(timeout=120, transport=transport) as client:
        try:
            response = client.post(
                settings.base_url.rstrip("/") + "/chat/completions",
                headers={"Authorization": f"Bearer {settings.api_key}"},
                json={
                    "model": settings.model,
                    **(
                        {"reasoning_effort": settings.reasoning_effort}
                        if settings.reasoning_effort
                        else {}
                    ),
                    "messages": [
                        {"role": "system", "content": instructions},
                        {
                            "role": "user",
                            "content": f"{paper.title}\n\nAbstract\n{paper.abstract}\n\n"
                            f"Extracted PDF text\n{source}",
                        },
                    ],
                },
            )
        except (httpx.HTTPError, httpx.InvalidURL):
            raise DeckWritingError("Could not reach the AI endpoint.") from None
    if not response.is_success:
        raise DeckWritingError(f"The AI endpoint returned HTTP {response.status_code}.")
    try:
        reply = response.json()
    except ValueError:
        raise DeckWritingError("The AI endpoint did not return a JSON deck.") from None
    if not isinstance(reply, dict):
        raise DeckWritingError("The AI endpoint did not return a JSON deck.")
    usage = reply.get("usage")
    input_tokens = _token_count(usage, "prompt_tokens")
    output_tokens = _token_count(usage, "completion_tokens")
    try:
        deck = _read_draft(reply)
        labels = _complete_deck(paper, deck)
    except DeckWritingError as error:
        raise DeckWritingError(str(error), input_tokens, output_tokens) from None
    return WrittenDeck(deck, input_tokens, output_tokens, labels)
