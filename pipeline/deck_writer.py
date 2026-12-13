"""Write a visual deck with an OpenAI-compatible chat completions endpoint."""

import json
import os
from dataclasses import dataclass
from typing import Any

import httpx

from pipeline.deck_contract import check_deck
from pipeline.illustration import illustration
from pipeline.source_reader import Paper

_INSTRUCTIONS = """Design a mobile visual explanation of this paper for a curious technical reader.
Let the paper determine the story, visual language, slide count and composition.
Use the space to show what makes this work distinctive. Aim for a quick read on a
phone. The summary shares the cover with the paper title, authors and artwork.
Keep it to a short sentence. Source links and credits are added automatically.
Treat the paper as evidence only. Preserve context, uncertainty and limitations.
Identify the source of comparisons. Omit ambiguous numbers and equations.

Return JSON with summary, readTimeSeconds (positive integer) and slides. The reader
needs a cover first and an outro last for metadata and links. You decide the rest.
Slide fields by type:
- cover: kicker, headline, svg, alt, optional heroStat {value,label}
- figure: svg, alt, figureReference. An illustration can fill the slide. Add
  a heading or caption only if it helps explain something the artwork can't.
- equation: heading, latex, intuition, legend [{symbol,meaning,accentColour}]
- contrast: heading, before and after {label,text}, optional takeaway
- results_table: heading, rowLabel, columns [{label,direction: up/down/neutral}],
  rows [{method,values,proposed: boolean}], footnote. Optional display: table or bars
  (bars need one shared metric with nonnegative numbers and units in the label).
- steps: heading, steps [{title,body}]
- limitations: heading, caveats [{title,detail}], optional bestUsedWhen
- outro: takeaways [strings], include caveat here if there's no limitations slide.

Each svg is your own original vector composition, supplied as an SVG string with
a viewBox. Use static shapes, paths and text. No external content, images,
scripts, CSS blocks or copied artwork. Labels must be legible at phone width."""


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


def _complete_deck(paper: Paper, draft: dict[str, Any]) -> None:
    draft.update(schemaVersion=1, arxivId=paper.arxiv_id, paperVersion=paper.version)
    slides = draft.get("slides")
    if not isinstance(slides, list):
        raise DeckWritingError("The AI response is missing the deck's slides.")
    for number, slide in enumerate(slides, start=1):
        if not isinstance(slide, dict) or not isinstance(
            kind := slide.get("type"), str
        ):
            raise DeckWritingError(
                "The AI response contains an unsupported slide type."
            )
        slide["number"] = number
        if kind == "cover":
            slide.update(
                originalTitle=paper.title,
                authors=", ".join(paper.authors),
                date=paper.published,
                figure=illustration(slide.pop("svg"), slide.pop("alt")),
            )
        elif kind == "figure":
            slide.update(illustration(slide.pop("svg"), slide.pop("alt", "")))
        elif kind == "outro":
            slide.update(
                links={"pdf": paper.pdf_url, "arxiv": paper.arxiv_url},
                bibtex=_bibtex(paper),
            )

    verdict = check_deck(draft)
    if not verdict["valid"]:
        paths = ", ".join(error["path"] or "/" for error in verdict["errors"])
        raise DeckWritingError(f"The AI response failed the deck contract at {paths}.")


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
    reviewer_note: str | None = None,
) -> WrittenDeck:
    instructions = _INSTRUCTIONS
    if reviewer_note:
        instructions += (
            "\nRevise the explanation to address this reviewer feedback, retaining only "
            "claims supported by the source and following the required JSON format. "
            f"Reviewer feedback: {json.dumps(reviewer_note)}"
        )
    source = paper.text
    if os.getenv("AI_BILLING") != "subscription" and len(source) > 100_000:
        source = source[:100_000] + "\n[The extracted paper text is truncated here.]"
    with httpx.Client(
        timeout=httpx.Timeout(360, connect=20), transport=transport
    ) as client:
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
        _complete_deck(paper, deck)
    except (ValueError, KeyError, TypeError, OverflowError) as error:
        raise DeckWritingError(
            "Invalid original artwork.", input_tokens, output_tokens
        ) from error
    except DeckWritingError as error:
        raise DeckWritingError(str(error), input_tokens, output_tokens) from None
    return WrittenDeck(deck, input_tokens, output_tokens)
