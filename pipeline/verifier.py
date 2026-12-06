"""Find paper passages for numbers in the deck's editorial content."""

import re
from collections import defaultdict
from collections.abc import Iterator
from decimal import Decimal, InvalidOperation
from typing import Literal, TypedDict

_CARDINALS: dict[str, str] = {
    word: str(value)
    for value, word in enumerate(
        [
            "zero",
            "one",
            "two",
            "three",
            "four",
            "five",
            "six",
            "seven",
            "eight",
            "nine",
            "ten",
            "eleven",
            "twelve",
            "thirteen",
            "fourteen",
            "fifteen",
            "sixteen",
            "seventeen",
            "eighteen",
            "nineteen",
        ]
    )
}
_NUMBER = re.compile(
    r"\b(?P<label>[A-Z][A-Za-z]+-?\d+)\b"
    r"|(?P<digits>(?:(?<![\d.])[+−-]|(?<![^\W_])(?<!\.))"
    r"(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)"
    r"(?:[eE][+−-]?\d+)?)(?!\w|\.\d)(?P<percent>[ \t]*%)?"
    rf"|\b(?P<word>(?i:{'|'.join(_CARDINALS)}))\b"
)
_WORD = re.compile(r"\b[^\W\d_]{3,}\b")
_CLAUSE_END = re.compile(r"[,.;:!?]")
_COMMON_WORDS = {
    "and",
    "are",
    "for",
    "its",
    "per",
    "that",
    "the",
    "this",
    "was",
    "were",
    "with",
}
_UNIT = re.compile(
    r"\s*(?P<unit>%|(?:epochs?|steps?|iterations?|samples?|examples?|parameters?|"
    r"tokens?|layers?|seconds?|minutes?|hours?|percent(?:age points?)?)\b)",
    re.IGNORECASE,
)
_NEXT_NUMBER = re.compile(rf"\s*(?:,|and\b|to\b|[–—])\s*(?:{_NUMBER.pattern})")
_METADATA_FIELDS = {
    "accentColour",
    "arxivId",
    "aspectRatio",
    "authors",
    "bibtex",
    "date",
    "image",
    "links",
    "number",
    "paperVersion",
    "readTimeSeconds",
    "schemaVersion",
    "source",
}


class NumberEvidence(TypedDict):
    path: str
    value: str
    status: Literal["supported", "suspicious"]
    passage: str | None


def _content_fields(value: object, path: str = "") -> Iterator[tuple[str, str]]:
    if isinstance(value, dict):
        for key, child in value.items():
            if key not in _METADATA_FIELDS:
                yield from _content_fields(child, f"{path}/{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from _content_fields(child, f"{path}/{index}")
    elif isinstance(value, str) or type(value) in (int, float):
        yield path, str(value)


def _unit(text: str, number: re.Match[str]) -> str | None:
    # In "10 and 100 epochs", the unit applies to both numbers.
    while not number["percent"] and (another := _NEXT_NUMBER.match(text, number.end())):
        number = another
    if number["percent"]:
        return "%"
    match = _UNIT.match(text, number.end())
    if match is None:
        return None
    unit = match["unit"].casefold().removesuffix("s")
    return "%" if unit == "percent" else unit


def _number_key(match: re.Match[str]) -> Decimal | str:
    value = match[0].casefold()
    if match["label"]:
        return value.replace("-", "")
    digits = match["digits"]
    try:
        return (
            Decimal(digits.replace(",", "").replace("−", "-"))
            if digits
            else Decimal(_CARDINALS[value])
        )
    except InvalidOperation:
        return value


def _words(text: str) -> set[str]:
    return set(_WORD.findall(text.casefold())) - _COMMON_WORDS - _CARDINALS.keys()


def check_numbers(deck: dict[str, object], paper_text: str) -> list[NumberEvidence]:
    """Record each occurrence with a verbatim paper excerpt, if one can be found."""
    passages: dict[Decimal | str, list[tuple[str | None, str, set[str]]]] = defaultdict(
        list
    )
    for line in paper_text.splitlines():
        if matches := list(_NUMBER.finditer(line)):
            words = _words(line)
            for match in matches:
                passages[_number_key(match)].append((_unit(line, match), line, words))

    evidence: list[NumberEvidence] = []
    for path, text in _content_fields(deck):
        words = _words(text)
        for match in _NUMBER.finditer(text):
            unit = _unit(text, match)
            # A spelled count may describe an unrelated noun, as in "two lemmas".
            following = (
                _words(_CLAUSE_END.split(text[match.end() :], maxsplit=1)[0])
                if match["word"]
                else set()
            )
            best = max(
                (
                    (line, context)
                    for candidate_unit, line, context in passages.get(
                        _number_key(match), ()
                    )
                    if (unit is None or unit == candidate_unit)
                    and (not following or not following.isdisjoint(context))
                ),
                key=lambda candidate: len(words & candidate[1]),
                default=None,
            )
            passage = best[0] if best else None
            evidence.append(
                {
                    "path": path,
                    "value": match[0],
                    "status": "supported" if passage is not None else "suspicious",
                    "passage": passage,
                }
            )
    return evidence
