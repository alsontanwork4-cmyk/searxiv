"""Render a validated text deck as a standalone review page."""

from html import escape
from typing import Any

from pipeline.source_reader import Paper


def _paragraph(value: object) -> str:
    return f"<p>{escape(str(value))}</p>" if value is not None else ""


def _items(items: list[dict[str, Any]], tag: str, body_key: str) -> str:
    content = "".join(
        f"<li><strong>{escape(item['title'])}</strong>{_paragraph(item[body_key])}</li>"
        for item in items
    )
    return f"<{tag}>{content}</{tag}>"


def _results(slide: dict[str, Any], heading_id: str) -> str:
    directions = {"up": "higher is better", "down": "lower is better", "neutral": ""}
    headers = [f'<th scope="col">{escape(slide.get("rowLabel", "Method"))}</th>']
    rows = slide["rows"]
    has_delta = any("delta" in row for row in rows)
    for column in slide["columns"]:
        direction = directions[column["direction"]]
        hint = f" ({direction})" if direction else ""
        headers.append(f'<th scope="col">{escape(column["label"])}{hint}</th>')
    if has_delta:
        headers.append('<th scope="col">Delta</th>')

    table_rows = []
    width = len(slide["columns"])
    for row in rows:
        proposed = " (proposed)" if row["proposed"] else ""
        method = f'<th scope="row">{escape(row["method"])}{proposed}</th>'
        values = (row["values"] + ["—"] * width)[:width]
        if has_delta:
            values.append(row.get("delta", "—"))
        cells = "".join(f"<td>{escape(str(value))}</td>" for value in values)
        table_rows.append(f"<tr>{method}{cells}</tr>")
    return (
        f'<div class="table" role="region" aria-labelledby="{heading_id}" tabindex="0">'
        f"<table><thead><tr>{''.join(headers)}</tr></thead>"
        f"<tbody>{''.join(table_rows)}</tbody></table></div>{_paragraph(slide['footnote'])}"
    )


def _slide(slide: dict[str, Any]) -> str:
    heading_id = f"slide-{slide['number']}"
    figure = slide if slide["type"] == "figure" else slide.get("figure")
    if figure and figure["source"].get("fullSlide"):
        reference = escape(slide.get("figureReference", ""))
        return (
            f'<section id="{heading_id}"><figure><img src="{escape(figure["image"])}" '
            f'alt="{escape(figure["alt"])}"><figcaption>AI illustration · {reference}</figcaption></figure></section>'
        )
    if slide["type"] == "outro":
        takeaways = "".join(f"<li>{escape(item)}</li>" for item in slide["takeaways"])
        return (
            f'<section><h2 id="{heading_id}">Takeaways</h2><ul>{takeaways}</ul>'
            + _paragraph(slide.get("caveat"))
            + "<details><summary>BibTeX citation</summary>"
            f"<pre>{escape(slide['bibtex'])}</pre></details></section>"
        )

    match slide["type"]:
        case "figure":
            source = slide["source"]
            credit = _paragraph(source.get("attribution"))
            if source["type"] == "paper":
                credit = (
                    f"<p>From the paper · {escape(source['attribution'])} "
                    f'· <a href="{escape(source["licence"])}">Licence</a></p>'
                )
            body = (
                f'<figure><img src="{escape(slide["image"])}" alt="{escape(slide.get("alt", slide["figureReference"]))}">'
                f"<figcaption>{escape(slide.get('caption', ''))}{credit}</figcaption></figure>"
            )
        case "contrast":
            body = "".join(
                f"<h3>{escape(slide[side]['label'])}</h3>{_paragraph(slide[side]['text'])}"
                for side in ("before", "after")
            ) + _paragraph(slide.get("takeaway"))
        case "steps":
            body = _items(slide["steps"], "ol", "body")
        case "equation":
            legend = "".join(
                f"<dt><code>{escape(item['symbol'])}</code></dt>"
                f"<dd>{escape(item['meaning'])}</dd>"
                for item in slide["legend"]
            )
            body = (
                f"<pre>{escape(slide['latex'])}</pre>{_paragraph(slide['intuition'])}"
                f"<dl>{legend}</dl>"
            )
        case "results_table":
            body = _results(slide, heading_id)
        case "limitations":
            body = _items(slide["caveats"], "ul", "detail") + _paragraph(
                slide.get("bestUsedWhen")
            )
        case _:
            raise ValueError("The deck contains an unsupported review slide.")
    return f'<section><h2 id="{heading_id}">{escape(slide.get("heading") or slide["figureReference"])}</h2>{body}</section>'


def render_page(paper: Paper, deck: dict[str, Any], *, local_pdf: bool = False) -> str:
    cover, *slides = deck["slides"]
    original_title = escape(paper.title)
    headline = escape(cover["headline"])
    hero = cover.get("heroStat")
    hero_line = _paragraph(f"{hero['value']} {hero['label']}") if hero else ""
    local_pdf_link = ' · <a href="paper.pdf">Offline PDF</a>' if local_pdf else ""
    content = f"""<header>
<p>{escape(cover["kicker"])}</p>
<h1 id="slide-1">{headline}</h1>
{_paragraph(deck["summary"])}
{hero_line}
<figure><img src="{escape(cover["figure"]["image"])}" alt="{escape(cover["figure"].get("alt", ""))}">
<figcaption>{escape(cover["figure"]["source"].get("attribution", ""))}</figcaption></figure>
<p><cite>{original_title}</cite><br>
{escape(cover["authors"])} · <time datetime="{cover["date"]}">{cover["date"]}</time></p>
<p><a href="{escape(paper.arxiv_url)}">arXiv paper</a> ·
<a href="{escape(paper.pdf_url)}">PDF on arXiv</a>{local_pdf_link}</p>
<details><summary>Paper abstract</summary>{_paragraph(paper.abstract)}</details>
</header>
{"".join(_slide(slide) for slide in slides)}
"""
    return review_document(paper.title, content)


def review_document(title: str, content: str) -> str:
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} | searxiv</title>
<style>
  body {{ font: 1.0625rem/1.6 system-ui, sans-serif; color: #222; background: #fff;
         max-width: 44rem; padding: 1rem; margin: auto; overflow-wrap: anywhere; }}
  h1, h2, h3 {{ line-height: 1.2; }}
  section {{ border-top: 1px solid #ddd; padding-block: .75rem; }}
  figure {{ margin-inline: 0; }}
  figure img {{ display: block; max-width: 100%; height: auto; }}
  li {{ margin-block: .5rem; }}
  pre {{ white-space: pre-wrap; }}
  .table {{ overflow-x: auto; }}
  table {{ border-collapse: collapse; text-align: left; }}
  th, td {{ padding: .375rem .625rem; border: 1px solid #ddd; }}
  a {{ color: #174ea6; }}
</style>
</head>
<body>
<main>
{content}
</main>
</body>
</html>
"""
