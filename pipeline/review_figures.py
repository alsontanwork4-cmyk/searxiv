"""Attach only an approved paper figure, keeping the writer's original art otherwise."""

from pathlib import Path
from tarfile import TarError
from typing import Any

from pypdf.errors import PyPdfError

from pipeline.arxiv import ArxivClient, ArxivError
from pipeline.figure_handler import Figure, html_figures, latex_figures
from pipeline.figure_review import licence_key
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
        return (
            "Illustration",
            "Original artwork. No approved paper figure was available.",
        )

    deck["slides"].insert(1, {"type": "figure", **slide})
    for number, item in enumerate(deck["slides"], start=1):
        item["number"] = number
    return source, note
