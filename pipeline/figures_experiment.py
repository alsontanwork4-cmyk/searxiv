"""Compare figures from versioned arXiv sources for the owner's prototype review."""

import argparse
import json
import re
import shutil
import tempfile
import tomllib
from email.utils import parsedate_to_datetime
from pathlib import Path
from tarfile import TarError
from xml.etree import ElementTree

import httpx
from pypdf.errors import LimitReachedError, PdfReadError

from pipeline.arxiv import ArxivClient, ArxivError, Paper
from pipeline.figure_handler import html_figures, latex_figures, pdf_figures
from pipeline.figure_review import write_review

_DEFAULT_LICENCES = Path(__file__).with_name("figure_licences.toml")
_ENDPOINTS = {"latex": "src", "html": "html", "pdf": "pdf"}


def _read_metadata(client: ArxivClient, arxiv_id: str) -> Paper:
    if not re.fullmatch(r"\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?/\d{7}", arxiv_id):
        raise ValueError("Expected an unversioned arXiv ID.")
    body = client.get(
        "https://oaipmh.arxiv.org/oai",
        params={
            "verb": "GetRecord",
            "metadataPrefix": "arXivRaw",
            "identifier": f"oai:arXiv.org:{arxiv_id}",
        },
    )
    record = ElementTree.fromstring(body).find(".//{*}arXivRaw")
    if record is None or record.findtext("{*}id") != arxiv_id:
        raise ValueError(f"arXiv metadata is missing for {arxiv_id}.")
    versions = record.findall("{*}version")
    version = int(versions[-1].get("version", "").removeprefix("v"))
    published = parsedate_to_datetime(versions[0].findtext("{*}date", "")).date()
    pinned = f"{arxiv_id}v{version}"
    return Paper(
        arxiv_id,
        version,
        " ".join(record.findtext("{*}title", "").split()),
        " ".join(record.findtext("{*}abstract", "").split()),
        " ".join(record.findtext("{*}authors", "").split()),
        tuple(record.findtext("{*}categories", "").split()),
        published.isoformat(),
        record.findtext("{*}license", "").strip() or None,
        f"https://arxiv.org/abs/{pinned}",
        f"https://arxiv.org/pdf/{pinned}",
    )


def _licence_key(url: str) -> str:
    return url.removeprefix("http://").removeprefix("https://").rstrip("/")


def _compare_paper(
    client: ArxivClient, paper: Paper, output: Path, reuse: bool, choices: dict | None
) -> dict:
    pinned = f"{paper.arxiv_id}v{paper.version}"
    sources = {}
    local_id = pinned.replace("/", "-")
    for source, endpoint in _ENDPOINTS.items():
        url = f"https://arxiv.org/{endpoint}/{pinned}"
        result = {"url": url, "status": "empty", "images": []}
        sources[source] = result
        try:
            content = client.get(url)
        except ArxivError as error:
            result.update(status="unavailable", detail=str(error))
            continue
        try:
            match source:
                case "latex":
                    sample = latex_figures(content)
                case "html":
                    sample = html_figures(client, url, content)
                case _:
                    sample = pdf_figures(content)
            figures = sample.figures
            result.update(
                candidates=sample.candidates,
                checked=sample.checked,
                assetFailures=sample.checked - len(figures),
            )
            if sample.detail:
                result["detail"] = sample.detail
        except (PdfReadError, LimitReachedError, TarError, ValueError):
            result.update(
                status="unreadable", detail=f"Could not parse the {source} source."
            )
            continue
        if figures:
            result["status"] = "found"
            directory = output / "private" / local_id / source
            directory.mkdir(parents=True, exist_ok=True)
            for number, figure in enumerate(figures, 1):
                path = directory / f"{number:03d}.{figure.format.lower()}"
                path.write_bytes(figure.content)
                result["images"].append(
                    {
                        **figure.measurement(),
                        "localFile": path.relative_to(output).as_posix(),
                    }
                )
    record = {
        "arxivId": paper.arxiv_id,
        "version": paper.version,
        "licence": paper.licence,
        "reuseAllowed": reuse,
        "sources": sources,
    }
    if choices is not None:
        choice = choices.get(pinned)
        if choice is None:
            raise ValueError(f"Missing review notes for {pinned}.")
        directory = output / "review" / local_id
        asset = choice.get("figure")
        slide = None
        if reuse and asset:
            slide = _paper_slide(paper, asset, sources, output, directory)
            if slide is None:
                record["reviewNote"] = (
                    "The approved paper figure was unavailable or unsupported."
                )
        write_review(paper, choice, directory, slide)
        record["deck"] = (directory / "deck.json").relative_to(output).as_posix()
    return record


def _paper_slide(
    paper: Paper, asset: dict, sources: dict, output: Path, directory: Path
) -> dict | None:
    images = sources[asset["source"]]["images"]
    image = next(
        (
            candidate
            for candidate in images
            if candidate["reference"] == asset["reference"]
        ),
        None,
    )
    if image is None or image["format"] not in {"SVG", "PNG", "JPEG", "WEBP"}:
        return None
    path = output / image["localFile"]
    name = f"figure{path.suffix}"
    directory.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, directory / name)
    return {
        "figureReference": asset["label"],
        "image": name,
        "aspectRatio": image["width"] / image["height"],
        "source": {
            "type": "paper",
            "licence": paper.licence,
            "attribution": f"{paper.authors}, {paper.title}, {asset['label']}. {paper.arxiv_url}",
        },
    }


def run(
    arxiv_ids: list[str],
    output: Path,
    *,
    licences: Path = _DEFAULT_LICENCES,
    choices: Path | None = None,
    arxiv_transport: httpx.BaseTransport | None = None,
) -> dict:
    """Measure all three sources for each paper and write a machine-readable report."""
    config = tomllib.loads(licences.read_text(encoding="utf-8"))
    allowed = {_licence_key(url) for url in config["reuse_allowed"]}
    review_choices = (
        json.loads(choices.read_text(encoding="utf-8")) if choices else None
    )
    papers = []
    with ArxivClient(transport=arxiv_transport) as client:
        for arxiv_id in arxiv_ids:
            paper = _read_metadata(client, arxiv_id)
            reuse = paper.licence is not None and _licence_key(paper.licence) in allowed
            papers.append(_compare_paper(client, paper, output, reuse, review_choices))
    summary = {
        source: {
            "attempted": len(papers),
            "found": sum(
                paper["sources"][source]["status"] == "found" for paper in papers
            ),
        }
        for source in _ENDPOINTS
    }
    report = {"papers": papers, "summary": summary}
    output.mkdir(parents=True, exist_ok=True)
    (output / "measurements.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("arxiv_ids", nargs="*", help="unversioned arXiv IDs")
    parser.add_argument(
        "--choices", type=Path, help="versioned figure and illustration review notes"
    )
    parser.add_argument("--licences", type=Path, default=_DEFAULT_LICENCES)
    args = parser.parse_args()
    try:
        ids = args.arxiv_ids
        if not ids and args.choices:
            notes = json.loads(args.choices.read_text(encoding="utf-8"))
            ids = [versioned.rsplit("v", 1)[0] for versioned in notes]
        if not ids:
            parser.error("Supply arXiv IDs or a review manifest with --choices.")
        cache = Path(".claude/cache/figures-experiment")
        cache.mkdir(parents=True, exist_ok=True)
        output = Path(tempfile.mkdtemp(prefix="run-", dir=cache))
        run(ids, output, licences=args.licences, choices=args.choices)
    except (OSError, ValueError, ElementTree.ParseError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Figure measurements and any review decks written to {output}")


if __name__ == "__main__":
    main()
