"""Validate a decoded JSON deck before submitting it to the web app."""

import json
from collections.abc import Iterator
from pathlib import Path
from typing import TypedDict

from jsonschema import Draft202012Validator, ValidationError, validators


class DeckError(TypedDict):
    path: str
    message: str


class DeckVerdict(TypedDict):
    valid: bool
    errors: list[DeckError]


def _required_fields(
    _validator: object, fields: list[str], instance: object, _schema: object
) -> Iterator[ValidationError]:
    if isinstance(instance, dict):
        for field in fields:
            if field not in instance:
                yield ValidationError(f"'{field}' is required.", path=[field])


_schema_path = Path(__file__).resolve().parents[1] / "contract" / "deck.schema.json"
_schema = json.loads(_schema_path.read_text(encoding="utf-8"))
_validator = validators.extend(Draft202012Validator, {"required": _required_fields})(
    _schema
)
_sequence = _schema["properties"]["slides"]["x-slideSequence"]


def check_deck(candidate: object) -> DeckVerdict:
    """Return the verdict and reasons with JSON Pointer paths."""
    errors: list[DeckError] = []
    for error in _validator.iter_errors(candidate):
        path = "".join(
            "/" + str(part).replace("~", "~0").replace("/", "~1") for part in error.path
        )
        errors.append({"path": path, "message": error.message})
    if not errors and isinstance(candidate, dict):
        slides = candidate["slides"]
        first_type = _sequence["firstType"]
        if not slides or slides[0]["type"] != first_type:
            errors.append(
                {
                    "path": "/slides",
                    "message": f"A deck must start with a {first_type} slide.",
                }
            )
        last_type = _sequence["lastType"]
        if not slides or slides[-1]["type"] != last_type:
            errors.append(
                {
                    "path": "/slides",
                    "message": f"A deck must end with an {last_type} slide.",
                }
            )
        required_type = _sequence["requiredType"]
        if not (slides and slides[-1].get("caveat")) and all(
            slide["type"] != required_type for slide in slides
        ):
            errors.append(
                {
                    "path": "/slides",
                    "message": f"A deck must include a {required_type} slide or a caveat in the outro.",
                }
            )
        for index, slide in enumerate(slides):
            number = _sequence["firstNumber"] + index
            if slide["number"] != number:
                errors.append(
                    {
                        "path": f"/slides/{index}/number",
                        "message": f"Expected slide number {number}.",
                    }
                )
    return {"valid": not errors, "errors": errors}
