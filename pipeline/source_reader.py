"""Read arXiv metadata and extract text from the corresponding PDF version."""

import re
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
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


@dataclass(frozen=True)
class Paper:
    arxiv_id: str
    version: int
    title: str
    authors: tuple[str, ...]
    published: str
    abstract: str
    text: str

    @property
    def pdf_url(self) -> str:
        return f"https://arxiv.org/pdf/{self.arxiv_id}v{self.version}"

    @property
    def arxiv_url(self) -> str:
        return f"https://arxiv.org/abs/{self.arxiv_id}v{self.version}"


def read_paper(client: ArxivClient, arxiv_id: str) -> Paper:
    requested = _ID.fullmatch(arxiv_id.strip())
    if requested is None:
        raise ValueError("Enter an arXiv ID with an optional version suffix.")

    listing = client.get(_API, params={"id_list": requested[0]})
    try:
        entry = ElementTree.fromstring(listing).find("{*}entry")
    except ElementTree.ParseError:
        raise ValueError("arXiv returned unreadable metadata.") from None
    if entry is None:
        raise ValueError("arXiv did not return a paper for that ID.")

    returned_id = entry.findtext("{*}id", "").strip().partition("/abs/")[2]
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

    title = " ".join(entry.findtext("{*}title", "").split())
    authors = tuple(
        name.text.strip() for name in entry.findall("{*}author/{*}name") if name.text
    )
    abstract = " ".join(entry.findtext("{*}summary", "").split())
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
    try:
        reader = PdfReader(BytesIO(pdf))
        text = "\n\n".join(page.extract_text() for page in reader.pages)
    except PdfReadError:
        raise ValueError("Could not read the arXiv PDF.") from None
    if not text.strip():
        raise ValueError("The arXiv PDF has no extractable text.")

    return Paper(
        returned["id"],
        int(returned["version"]),
        title,
        authors,
        published,
        abstract,
        text,
    )
