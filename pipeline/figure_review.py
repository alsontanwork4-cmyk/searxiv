"""Build the figure review decks and draw illustrations from text notes."""

import json
import textwrap
import tomllib
from html import escape
from io import BytesIO
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from pipeline.arxiv import Paper
from pipeline.deck_contract import check_deck

ILLUSTRATION_LABEL = "Illustration, not from the paper"
DEFAULT_LICENCES = Path(__file__).with_name("figure_licences.toml")
_WIDTH = 720


def licence_key(url: str) -> str:
    return url.removeprefix("http://").removeprefix("https://").rstrip("/")


def reuse_licences(path: Path = DEFAULT_LICENCES) -> set[str]:
    config = tomllib.loads(path.read_text(encoding="utf-8"))
    return {licence_key(url) for url in config["reuse_allowed"]}


def cover_png(labels: list[str]) -> bytes:
    """Draw only original method labels, independent of a paper's figure rights."""
    image = Image.new("RGB", (960, 570), "white")
    draw = ImageDraw.Draw(image)
    ink = "#14161a"
    for i, text in enumerate(labels):
        y = 102 + i * 183
        if i:
            draw.line((480, y - 114, 480, y - 76), fill=ink, width=5)
            draw.polygon([(465, y - 87), (495, y - 87), (480, y - 69)], fill=ink)
        draw.rounded_rectangle(
            (52, y - 59, 908, y + 59), radius=16, fill="#eef0f3", outline=ink, width=4
        )
        draw.ellipse((76, y - 34, 144, y + 34), fill="#ffd21f")
        draw.text(
            (110, y), str(i + 1), fill=ink, font=ImageFont.load_default(38), anchor="mm"
        )
        font = ImageFont.load_default(46)
        text = " ".join(text.split())
        width = draw.textlength(text, font=font)
        if width > 704:
            font = ImageFont.load_default(46 * 704 / width)
        draw.text((521, y), text, fill=ink, font=font, anchor="mm")
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def draw_diagram(
    directory: Path, heading: str, steps: list[list[str]]
) -> tuple[str, float]:
    top = 26
    cards = []
    for title, body in steps:
        lines = textwrap.wrap(body, width=50)
        height = 72 + len(lines) * 32
        if cards:
            cards.append(
                f'<path d="M360 {top - 38}v25m-9 -9 9 9 9 -9" fill="none" stroke="#334155" stroke-width="3"/>'
            )
        cards.append(
            f'<rect x="24" y="{top}" width="672" height="{height}" rx="12" fill="#f1f5f9"/>'
            f'<text x="52" y="{top + 42}" font-size="30" font-weight="700">{escape(title)}</text>'
        )
        cards.extend(
            f'<text x="52" y="{top + 78 + index * 32}" font-size="26">{escape(line)}</text>'
            for index, line in enumerate(lines)
        )
        top += height + 52
    height = top - 26
    image = "illustration.svg"
    (directory / image).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {_WIDTH} {height}" role="img">'
        f"<title>{escape(heading)}. {ILLUSTRATION_LABEL}</title>"
        f'<g font-family="system-ui, sans-serif" fill="#172033">{"".join(cards)}</g></svg>\n',
        encoding="utf-8",
    )
    return image, _WIDTH / height


def write_review(
    paper: Paper,
    choice: dict[str, Any],
    directory: Path,
    figure_slide: dict[str, Any] | None,
) -> None:
    """Write a four-slide deck and a standalone preview from the same figure slide."""
    directory.mkdir(parents=True, exist_ok=True)
    if figure_slide is None:
        image, aspect_ratio = draw_diagram(
            directory, choice["heading"], choice["steps"]
        )
        figure_slide = {
            "figureReference": "Method diagram",
            "image": image,
            "aspectRatio": aspect_ratio,
            "source": {"type": "illustration"},
        }
    caption = choice["caption"]
    if figure_slide["source"]["type"] == "illustration":
        caption = f"{ILLUSTRATION_LABEL}. {caption}"
    figure_slide.update(
        type="figure", number=2, heading=choice["heading"], caption=caption
    )
    deck = {
        "schemaVersion": 1,
        "arxivId": paper.arxiv_id,
        "paperVersion": paper.version,
        "summary": choice["summary"],
        "readTimeSeconds": 45,
        "slides": [
            {
                "type": "cover",
                "number": 1,
                "kicker": "Figure experiment",
                "headline": choice["heading"],
                "originalTitle": paper.title,
                "authors": paper.authors,
                "date": paper.published_date,
                "figure": {
                    "image": figure_slide["image"],
                    "aspectRatio": figure_slide["aspectRatio"],
                    "source": figure_slide["source"],
                    "alt": choice["caption"],
                },
            },
            figure_slide,
            {
                "type": "limitations",
                "number": 3,
                "heading": "Scope",
                "caveats": [
                    {"title": "What the paper studied", "detail": choice["limitation"]}
                ],
            },
            {
                "type": "outro",
                "number": 4,
                "takeaways": [choice["takeaway"]],
                "links": {"arxiv": paper.arxiv_url, "pdf": paper.pdf_url},
                "bibtex": (
                    f"@misc{{arxiv:{paper.arxiv_id}, title={{{paper.title}}}, "
                    f"year={{{paper.published_date[:4]}}}, url={{{paper.arxiv_url}}}}}"
                ),
            },
        ],
    }
    verdict = check_deck(deck)
    if not verdict["valid"]:
        raise ValueError(
            f"Invalid figure deck for {paper.arxiv_id}: {verdict['errors']}"
        )
    (directory / "deck.json").write_text(
        json.dumps(deck, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    source = figure_slide["source"]
    credit = ""
    if source["type"] == "paper":
        credit = (
            f"<p>From the paper · {escape(source['attribution'])} "
            f'· <a href="{escape(source["licence"])}">Licence</a></p>'
        )
    (directory / "index.html").write_text(
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        f"<title>{escape(paper.title)} | searxiv figure experiment</title>"
        "<style>body{font:1rem/1.55 system-ui;max-width:42rem;margin:auto;padding:1rem}"
        "figure{margin:1rem 0}img{display:block;width:100%;height:auto}</style>"
        f'<main><h1>{escape(choice["heading"])}</h1><p><a href="{escape(paper.arxiv_url)}">'
        f"{escape(paper.title)}</a></p><p>{escape(choice['summary'])}</p>"
        f'<figure><img src="{escape(figure_slide["image"])}" alt="{escape(figure_slide["figureReference"])}">'
        f"<figcaption>{escape(caption)}{credit}</figcaption></figure>"
        f"<p>{escape(choice['limitation'])}</p><p>{escape(choice['takeaway'])}</p>"
        f"<p>Review evidence: {escape(choice['evidence'])}</p></main></html>",
        encoding="utf-8",
    )
