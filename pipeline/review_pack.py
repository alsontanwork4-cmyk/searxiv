"""Render the offline index and the owner's editable review form."""

import json
from collections import Counter
from html import escape
from pathlib import Path
from typing import Any

from pipeline.deck_page import review_document


def _reasons(paper: dict[str, Any]) -> str:
    return (
        "<ul>"
        + "".join(f"<li>{escape(reason)}</li>" for reason in paper["reasons"])
        + "</ul>"
    )


def _tokens(count: int | None) -> str:
    return "Unavailable" if count is None else f"{count:,}"


def _numbers_to_check(directory: Path, href: str) -> str:
    evidence = json.loads((directory / "evidence.json").read_text(encoding="utf-8"))
    flagged = [entry for entry in evidence if entry["status"] == "suspicious"]
    if not flagged:
        return "<p>No numbers were flagged.</p>"
    deck = json.loads((directory / "deck.json").read_text(encoding="utf-8"))
    rows = []
    for entry in flagged:
        fields = entry["path"].strip("/").split("/")
        claim = deck
        for field in fields:
            claim = claim[int(field)] if isinstance(claim, list) else claim[field]
        slide = ""
        if fields[0] == "slides":
            number = int(fields[1]) + 1
            slide = f' · <a href="{href}#slide-{number}">Slide {number}</a>'
        rows.append(
            f"<li><strong>{escape(entry['value'])}</strong>{slide} · {escape(str(claim))}</li>"
        )
    return f"<ul>{''.join(rows)}</ul>"


def _deck_entry(output: Path, paper: dict[str, Any]) -> str:
    pinned = paper["versionedId"]
    title = escape(paper["title"])
    link = f'<a href="{escape(paper["arxivUrl"])}">Exact arXiv version ({escape(pinned)})</a>'
    if paper["status"] == "ready":
        slug = escape(paper["directory"])
        href = f"{slug}/index.html"
        offline = (
            f' · <a href="{slug}/paper.pdf">Offline PDF</a>'
            if (output / paper["directory"] / "paper.pdf").is_file()
            else ""
        )
        offline_note = (
            f"<p>Could not restore the offline PDF. {escape(paper['offlinePdfError'])}</p>"
            if "offlinePdfError" in paper
            else ""
        )
        cost = (
            f"Estimated cost USD {escape(paper['costUsd'])}."
            if paper["costUsd"] is not None
            else "Dollar cost unavailable. See the review form."
        )
        detail = f"""<h4>Numbers to check first</h4>
{_numbers_to_check(output / paper["directory"], href)}
<p><a href="{href}">Read deck</a> · {link}{offline}</p>
{offline_note}
<p>Tokens in {_tokens(paper["inputTokens"])} · tokens out {_tokens(paper["outputTokens"])}. {cost}</p>
<p>Figure source is {escape(paper["figureSource"])}. {escape(paper["figureNote"])}</p>
<p><a href="{slug}/evidence.json">Number check evidence</a> ·
<a href="{slug}/run.json">Pipeline timings</a></p>"""
    else:
        detail = (
            f"<p>Deck unavailable. {escape(paper['reason'])}</p><p>{link}</p>"
            f"<p>Tokens in {_tokens(paper['inputTokens'])} · tokens out {_tokens(paper['outputTokens'])}.</p>"
        )
    return f"""<section>
<h3>{title}</h3>
{detail}
<h4>Why selected · {paper["score"]} points</h4>
{_reasons(paper)}
</section>"""


def _nearby_entry(paper: dict[str, Any]) -> str:
    title = escape(paper["title"])
    url = escape(paper["arxivUrl"])
    abstract = (
        f"<p>{escape(paper['abstract'])}</p>"
        if paper.get("abstract")
        else "<p>Abstract unavailable in the pack. See the arXiv paper.</p>"
    )
    return f"""<li><details>
<summary>{title} · {paper["score"]} points</summary>
<p><a href="{url}">Exact arXiv version</a></p>
{abstract}
{_reasons(paper)}
</details></li>"""


def _review_form(report: dict[str, Any]) -> str:
    papers = report["papers"]
    ready = [paper for paper in papers if paper["status"] == "ready"]
    sources = Counter(paper["figureSource"] for paper in ready)
    cost_count = sum(paper["costUsd"] is not None for paper in ready)
    flagged = sum(paper["numberCheck"]["unsupported"] for paper in ready)
    cutoff = papers[-1]["score"] if papers else "unavailable"
    sections = []
    for paper in papers:
        pinned = paper["versionedId"]
        links = f"[Exact paper]({paper['arxivUrl']})"
        if paper["status"] == "ready":
            links = f"[Read deck]({paper['directory']}/index.html) · {links}"
            usage = (
                f"Tokens in {_tokens(paper['inputTokens'])} · "
                f"tokens out {_tokens(paper['outputTokens'])}."
            )
        else:
            links += f" · Deck unavailable. {paper['reason']}"
            usage = ""
        sections.append(
            f"### {escape(paper['title'])} ({pinned})\n\n{links}\n\n{usage}\n\n"
            "- Errors found (slide, problem, correction or source passage)\n"
            "- Minutes taken\n"
        )
    return f"""# Prototype review for {report["listingDate"]}

Open the [review index](index.html). Start with the numbers it flags, then compare each slide
with the exact paper. Record every error, including wording that changes a claim, a misleading
figure, or a missing caveat. Record zero errors where applicable. Count the minutes you spend
reading, checking and noting corrections. The current endpoint uses a personal subscription.
A dollar estimate is available for {cost_count} of {len(ready)} ready decks. The index
links to the pipeline timings and shows the estimate when a per-token price is configured.

## Decks

{chr(10).join(sections)}
## Decisions

### Ten decks every weekday

- Evidence — {len(ready)} of {len(papers)} decks are ready. The number check raised {flagged}
  flags for the reviewer to investigate. The spec estimated about an hour for ten. The
  reviewer still needs to measure that time and check claims beyond the flagged numbers.
- Recommendation — Start at ten only if the timed review, including corrections, fits the time
  you can set aside every weekday. Use your available minutes divided by the average minutes per
  deck, rounded down, to choose a lower daily number if needed.
- Your decision and daily number

### Figure sources

- Evidence — The figures experiment found candidates through HTML and LaTeX for nine of ten
  papers each. This pack has {sources["arXiv HTML"]} HTML
  figures, {sources["LaTeX source"]} LaTeX figures and {sources["Illustration"]} text-based
  illustrations. [Figures experiment](../../../docs/figures-experiment.md)
- Recommendation — Use arXiv HTML when the paper licence and figure credits allow it. Try the
  approved LaTeX asset next. Keep a PDF crop as a reviewer option. Use a labelled illustration
  when permission or a suitable asset is missing.
- Your decision

### Where the pipeline runs

- Evidence — The current AI endpoint works only on the owner’s machine. The app and storage are
  planned for Cloudflare. Cloudflare Python Workers use Pyodide, and this PDF pipeline has
  yet to be tested in that runtime. [Cloudflare’s Python package documentation](https://developers.cloudflare.com/workers/languages/python/packages/)
- Recommendation — Run the prototype locally while it relies on this endpoint. For production,
  test the Python job in a Cloudflare Container once it can reach a service endpoint.
  Containers require a paid Workers plan. [Cloudflare Containers](https://developers.cloudflare.com/containers/)
- Your decision

### Selection scoring

- Evidence — The selector scored {report["selectionListed"]} papers. The lowest pick scored
  {cutoff}. The index shows the {len(report["nearby"])} closest papers left out and the same
  scoring reasons for each. Equal scores are ordered by arXiv ID.
- Recommendation — Compare the cutoff picks with the tied or closest abstracts before
  accepting the scoring. If stronger papers were missed, record them and what the rule
  should reward.
- Your decision

Copy your decisions and measured review results to the [spec’s open items](../../../docs/spec.md#open-items).
"""


def write_pack(output: Path, report: dict[str, Any]) -> None:
    entries = "".join(_deck_entry(output, paper) for paper in report["papers"])
    nearby = "".join(_nearby_entry(paper) for paper in report["nearby"])
    ties = (
        report["nearby"]
        and report["papers"][-1]["score"] == report["nearby"][0]["score"]
    )
    explanation = (
        "They tied with the last pick. Equal scores are ordered by arXiv ID."
        if ties
        else "They had the highest score among the papers left out."
    )
    content = f"""<h1>Prototype review</h1>
<p>arXiv AI listing for <time>{report["listingDate"]}</time> · {report["selectionListed"]} papers</p>
<p>Check the flagged numbers first, then read each deck against its exact paper.
Record errors, review time and decisions in the <a href="review.md">review form</a>.
<a href="review-run.json">Run report</a></p>
<h2>Selected papers</h2>
{entries}
<h2>Closest papers left out</h2>
<p>{len(report["nearby"])} papers. {explanation}</p>
<ol>{nearby}</ol>"""
    (output / "index.html").write_text(
        review_document("Prototype review", content), encoding="utf-8"
    )
    path = output / "review.md"
    previous = output / ".review-state" / "review-form.md"
    form = _review_form(report)
    if not path.exists() or (
        previous.exists() and path.read_bytes() == previous.read_bytes()
    ):
        path.write_text(form, encoding="utf-8")
        previous.write_text(form, encoding="utf-8")
