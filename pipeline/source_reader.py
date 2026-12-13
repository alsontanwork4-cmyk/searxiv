"""Read arXiv metadata and extract text from the corresponding PDF version."""

import re
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree

from pypdf import PdfReader
from pypdf.errors import PdfReadError

from pipeline.arxiv import ArxivClient

_API = "https://export.arxiv.org/api/query"
_ID = re.compile(
    r"(?P<id>[0-9]{2}(?:0[1-9]|1[0-2])[.][0-9]{4,5}"
    r"|[a-z-]+(?:[.][A-Z]{2})?/[0-9]{2}(?:0[1-9]|1[0-2])[0-9]{3})"
    r"(?:v(?P<version>[1-9][0-9]*))?"
)


def _atom_entries(
    client: ArxivClient, params: dict[str, str]
) -> list[ElementTree.Element]:
    listing = client.get(_API, params=params)
    try:
        return ElementTree.fromstring(listing).findall("{*}entry")
    except ElementTree.ParseError:
        raise ValueError("arXiv returned unreadable metadata.") from None


def _entry_id(entry: ElementTree.Element) -> str:
    return entry.findtext("{*}id", "").strip().partition("/abs/")[2]


def _entry_text(entry: ElementTree.Element, tag: str) -> str:
    return " ".join(entry.findtext(f"{{*}}{tag}", "").split())


def read_abstracts(
    client: ArxivClient, versions: list[str]
) -> dict[str, dict[str, str]]:
    """Read titles and abstracts without downloading unselected papers."""
    if not versions:
        return {}
    entries = _atom_entries(
        client, {"id_list": ",".join(versions), "max_results": str(len(versions))}
    )
    wanted = set(versions)
    return {
        pinned: {
            "title": _entry_text(entry, "title"),
            "abstract": _entry_text(entry, "summary"),
        }
        for entry in entries
        if (pinned := _entry_id(entry)) in wanted
    }


@dataclass(frozen=True)
class Paper:
    arxiv_id: str
    version: int
    title: str
    authors: tuple[str, ...]
    published: str
    abstract: str
    text: str
    category: str = "cs.AI"

    @property
    def pdf_url(self) -> str:
        return f"https://arxiv.org/pdf/{self.arxiv_id}v{self.version}"

    @property
    def arxiv_url(self) -> str:
        return f"https://arxiv.org/abs/{self.arxiv_id}v{self.version}"


def parse_id(arxiv_id: str) -> re.Match[str]:
    requested = _ID.fullmatch(arxiv_id.strip())
    if requested is None:
        raise ValueError("Enter an arXiv ID with an optional version suffix.")
    return requested


def extract_pdf_text(pdf: bytes) -> str:
    try:
        reader = PdfReader(BytesIO(pdf))
        text = "\n\n".join(page.extract_text() for page in reader.pages)
    except PdfReadError:
        raise ValueError("Could not read the arXiv PDF.") from None
    if not text.strip():
        raise ValueError("The arXiv PDF has no extractable text.")
    return text


def read_paper(
    client: ArxivClient, arxiv_id: str, *, pdf_path: Path | None = None
) -> Paper:
    requested = parse_id(arxiv_id)
    entries = _atom_entries(client, {"id_list": requested[0]})
    if not entries:
        raise ValueError("arXiv did not return a paper for that ID.")
    entry = entries[0]

    returned_id = _entry_id(entry)
    returned = _ID.fullmatch(returned_id)
    if (
        returned is None
        or returned["id"] != requested["id"]
        or returned["version"] is None
        or (requested["version"] and returned[0] != requested[0])
    ):
        raise ValueError(
            "arXiv did not return metadata for the requested paper version."
        )

    title = _entry_text(entry, "title")
    authors = tuple(
        name.text.strip() for name in entry.findall("{*}author/{*}name") if name.text
    )
    abstract = _entry_text(entry, "summary")
    try:
        published = (
            datetime.fromisoformat(entry.findtext("{*}published", ""))
            .date()
            .isoformat()
        )
    except ValueError:
        raise ValueError("arXiv metadata is missing a publication date.") from None
    if not title or not authors or not abstract:
        raise ValueError("arXiv returned incomplete paper metadata.")

    pdf = client.get(f"https://arxiv.org/pdf/{returned[0]}")
    text = extract_pdf_text(pdf)
    if pdf_path is not None:
        pdf_path.write_bytes(pdf)

    category = entry.find("{*}primary_category")
    return Paper(
        returned["id"],
        int(returned["version"]),
        title,
        authors,
        published,
        abstract,
        text,
        category.get("term", "cs.AI") if category is not None else "cs.AI",
    )
