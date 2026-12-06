"""Attach a credited paper figure or a diagram from the deck's method steps."""

from pathlib import Path
from tarfile import TarError
from typing import Any

from pypdf.errors import PyPdfError

from pipeline.arxiv import ArxivClient, ArxivError
from pipeline.figure_handler import Figure, html_figures, latex_figures
from pipeline.figure_review import ILLUSTRATION_LABEL, draw_diagram, licence_key
from pipeline.source_reader import Paper

_BROWSER_FORMATS = {"SVG", "PNG", "JPEG", "WEBP"}


def _usable(figure: Figure) -> bool:
    return figure.format in _BROWSER_FORMATS and (
        figure.format == "SVG" or figure.width >= 800
    )


def _approved_figure(
    arxiv: ArxivClient, pinned: str, choice: dict[str, str]
) -> tuple[Figure, str] | None:
    reference = choice["reference"]
    html_url = f"https://arxiv.org/html/{pinned}"
    try:
        candidates = html_figures(
            arxiv, html_url, arxiv.get(html_url), reference=reference
        )
        if candidates.figures and _usable(candidates.figures[0]):
            return candidates.figures[0], "arXiv HTML"
    except ArxivError:
        pass

    try:
        candidates = latex_figures(arxiv.get(f"https://arxiv.org/src/{pinned}"))
    except (ArxivError, TarError, PyPdfError, ValueError):
        return None
    latex_reference = choice.get("latexReference", reference)
    for figure in candidates.figures:
        if figure.reference == latex_reference and _usable(figure):
            return figure, "LaTeX source"
    return None


def attach_figure(
    arxiv: ArxivClient,
    paper: Paper,
    deck: dict[str, Any],
    directory: Path,
    *,
    licence: str | None,
    allowed: set[str],
    choice: dict[str, str] | None,
) -> tuple[str, str]:
    directory.mkdir(parents=True, exist_ok=True)
    reuse = licence is not None and licence_key(licence) in allowed
    selected = None
    if reuse and choice is not None:
        selected = _approved_figure(arxiv, f"{paper.arxiv_id}v{paper.version}", choice)
    if selected is not None and choice is not None:
        figure, source = selected
        image = f"figure.{figure.format.lower()}"
        (directory / image).write_bytes(figure.content)
        slide = {
            "heading": choice["heading"],
            "caption": choice["caption"],
            "figureReference": choice["label"],
            "image": image,
            "aspectRatio": figure.width / figure.height,
            "source": {
                "type": "paper",
                "licence": licence,
                "attribution": (
                    f"{', '.join(paper.authors)}, {paper.title}, "
                    f"{choice['label']}. {paper.arxiv_url}"
                ),
            },
        }
        note = "The paper licence is on the prototype allowlist and the figure credits were checked."
    else:
        method = next(
            (slide for slide in deck["slides"] if slide["type"] == "steps"), None
        )
        if method is None:
            raise ValueError(
                "The AI deck omitted the method steps needed for its illustration."
            )
        image, ratio = draw_diagram(
            directory,
            method["heading"],
            [[step["title"], step["body"]] for step in method["steps"]],
        )
        slide = {
            "heading": "Method diagram",
            "caption": f"{ILLUSTRATION_LABEL}. The steps are explained below.",
            "figureReference": "Method diagram based on the paper text",
            "image": image,
            "aspectRatio": ratio,
            "source": {"type": "illustration"},
        }
        source = "Illustration"
        if not reuse:
            note = "The recorded paper licence is outside the prototype allowlist or unknown."
        elif choice is None:
            note = "No figure has a recorded credit check for this paper version."
        else:
            note = "The approved figure was unavailable or too small. A reviewer can check the PDF."

    deck["slides"].insert(1, {"type": "figure", **slide})
    for number, item in enumerate(deck["slides"], start=1):
        item["number"] = number
    return source, note
