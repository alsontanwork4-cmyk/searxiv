"""A serial, rate-limited HTTP client shared by arXiv listing and source readers."""

import re
from collections.abc import Callable, Generator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from threading import Lock
from time import monotonic, sleep
from types import TracebackType
from typing import Self
from xml.etree import ElementTree

import httpx

_API_HOSTS = {"arxiv.org", "export.arxiv.org", "oaipmh.arxiv.org", "www.arxiv.org"}
_INTERVAL_SECONDS = 3
_CATEGORY = "cs.AI"
_RECENT_URL = "https://arxiv.org/list/cs.AI/recent"
_OAI_URL = "https://oaipmh.arxiv.org/oai"
_PAGE_SIZE = 2000
_LISTING_HEADING = re.compile(
    r"([A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2} \d{4}) "
    r"\((?:continued, )?showing (?:first |next |last )?\d+ of (\d+) entries\s*\)"
)
_LISTING_TOTAL = re.compile(r"Total of (\d+) entries")


class ArxivError(ValueError):
    """An arXiv request could not be completed."""


class ArxivRequestPacer:
    """Serialize arXiv requests and space them from the end of the last response."""

    def __init__(
        self,
        *,
        now: Callable[[], float] = monotonic,
        pause: Callable[[float], None] = sleep,
        interval: int = _INTERVAL_SECONDS,
    ) -> None:
        self.lock = Lock()
        self._now = now
        self._pause = pause
        self._interval = max(interval, _INTERVAL_SECONDS)
        self._next_request_at = now()

    @contextmanager
    def request_interval(self) -> Generator[None]:
        delay = self._next_request_at - self._now()
        if delay > 0:
            self._pause(delay)
        try:
            yield
        finally:
            self._next_request_at = self._now() + self._interval


_LIVE_PACER = ArxivRequestPacer()


@dataclass(frozen=True)
class Paper:
    arxiv_id: str
    version: int
    title: str
    abstract: str
    authors: str
    categories: tuple[str, ...]
    published_date: str
    licence: str | None
    arxiv_url: str
    pdf_url: str


class _RecentListing(HTMLParser):
    def __init__(self, day: date) -> None:
        super().__init__()
        self.day = day
        self.expected: int | None = None
        self.ids: list[str] = []
        self._heading: list[str] | None = None
        self._on_day = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "h3":
            self._heading = []
        if tag == "a" and self._on_day:
            attributes = dict(attrs)
            href = attributes.get("href")
            if (
                attributes.get("title") == "Abstract"
                and href
                and href.startswith("/abs/")
            ):
                self.ids.append(href.removeprefix("/abs/"))

    def handle_data(self, data: str) -> None:
        if self._heading is not None:
            self._heading.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "h3" and self._heading is not None:
            heading = _LISTING_HEADING.fullmatch("".join(self._heading).strip())
            self._heading = None
            self._on_day = (
                heading is not None
                and parsedate_to_datetime(f"{heading[1]} 00:00:00 +0000").date()
                == self.day
            )
            if self._on_day and heading is not None:
                self.expected = int(heading[2])
        if tag == "dl":
            self._on_day = False


def _paper_from_metadata(data: ElementTree.Element) -> Paper:
    arxiv_id = data.findtext("{*}id", "")
    versions = data.findall("{*}version")
    version = int(versions[-1].get("version", "").removeprefix("v"))
    published = parsedate_to_datetime(versions[0].findtext("{*}date", "")).date()
    versioned_id = f"{arxiv_id}v{version}"
    return Paper(
        arxiv_id=arxiv_id,
        version=version,
        title=" ".join(data.findtext("{*}title", "").split()),
        abstract=" ".join(data.findtext("{*}abstract", "").split()),
        authors=" ".join(data.findtext("{*}authors", "").split()),
        categories=tuple(data.findtext("{*}categories", "").split()),
        published_date=published.isoformat(),
        licence=data.findtext("{*}license") or None,
        arxiv_url=f"https://arxiv.org/abs/{versioned_id}",
        pdf_url=f"https://arxiv.org/pdf/{versioned_id}",
    )


class ArxivClient:
    def __init__(
        self,
        *,
        transport: httpx.BaseTransport | None = None,
        pacer: ArxivRequestPacer | None = None,
    ) -> None:
        self._pacer = pacer if pacer is not None else _LIVE_PACER
        self._http = httpx.Client(
            headers={"User-Agent": "paper-deck-pipeline/1.0"},
            limits=httpx.Limits(max_connections=1, max_keepalive_connections=1),
            timeout=60,
            transport=transport,
        )

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        _type: type[BaseException] | None,
        _error: BaseException | None,
        _traceback: TracebackType | None,
    ) -> None:
        self._http.close()

    def get(self, url: str, *, params: Mapping[str, str] | None = None) -> bytes:
        """Read a listing or source, applying the interval to redirects as well."""
        request = self._http.build_request("GET", url, params=params)
        with self._pacer.lock:
            for _ in range(6):
                if request.url.scheme != "https" or request.url.host not in _API_HOSTS:
                    raise ArxivError("Expected an HTTPS arXiv URL.")
                try:
                    with self._pacer.request_interval():
                        response = self._http.send(request, follow_redirects=False)
                except httpx.HTTPError:
                    raise ArxivError("Could not reach arXiv.") from None

                if response.next_request is not None:
                    request = response.next_request
                    continue
                if not response.is_success:
                    raise ArxivError(f"arXiv returned HTTP {response.status_code}.")
                return response.content
        raise ArxivError("arXiv returned too many redirects.")

    def metadata(self, arxiv_id: str) -> Paper:
        if not re.fullmatch(r"\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?/\d{7}", arxiv_id):
            raise ValueError("Expected an unversioned arXiv ID.")
        root = self._read_oai(
            {
                "verb": "GetRecord",
                "metadataPrefix": "arXivRaw",
                "identifier": f"oai:arXiv.org:{arxiv_id}",
            }
        )
        record = root.find(".//{*}arXivRaw")
        if record is None or record.findtext("{*}id") != arxiv_id:
            raise ValueError(f"arXiv metadata is missing for {arxiv_id}.")
        return _paper_from_metadata(record)

    def listing(self, day: date) -> list[Paper]:
        paper_ids = self._listed_ids(day)
        wanted = set(paper_ids)
        metadata = self._listing_metadata(day, wanted)
        # OAI datestamps track metadata changes, so a paper can move out of the batch.
        for paper_id in sorted(wanted - metadata.keys()):
            root = self._read_oai(
                {
                    "verb": "GetRecord",
                    "metadataPrefix": "arXivRaw",
                    "identifier": f"oai:arXiv.org:{paper_id}",
                }
            )
            entry = root.find(".//{*}arXivRaw")
            if entry is None or entry.findtext("{*}id") != paper_id:
                raise ValueError(
                    f"arXiv did not return metadata for listed paper {paper_id}."
                )
            metadata[paper_id] = entry
        return [_paper_from_metadata(metadata[paper_id]) for paper_id in paper_ids]

    def _listed_ids(self, day: date) -> list[str]:
        ids: dict[str, None] = {}
        expected = None
        skip = 0
        while True:
            html = self.get(f"{_RECENT_URL}?skip={skip}&show={_PAGE_SIZE}").decode(
                "utf-8"
            )
            page = _RecentListing(day)
            page.feed(html)
            page.close()
            if page.expected is not None:
                if expected is not None and expected != page.expected:
                    break
                expected = page.expected
                ids.update(dict.fromkeys(page.ids))
                if len(ids) == expected:
                    return list(ids)
            total = _LISTING_TOTAL.search(html)
            skip += _PAGE_SIZE
            if total is None or skip >= int(total[1]):
                break
        if expected is None:
            raise ValueError(
                f"arXiv's recent {_CATEGORY} listings do not include {day}."
            )
        raise ValueError(
            f"arXiv listed {len(ids)} of {expected} expected {_CATEGORY} papers for {day}."
        )

    def _listing_metadata(
        self, day: date, wanted: set[str]
    ) -> dict[str, ElementTree.Element]:
        params = {
            "verb": "ListRecords",
            "metadataPrefix": "arXivRaw",
            "set": "cs:cs:AI",
            "from": day.isoformat(),
            "until": day.isoformat(),
        }
        metadata: dict[str, ElementTree.Element] = {}
        tokens: set[str] = set()
        while True:
            root = self._read_oai(params)
            for entry in root.findall(".//{*}arXivRaw"):
                paper_id = entry.findtext("{*}id", "")
                if paper_id in wanted:
                    metadata[paper_id] = entry
            token = root.findtext(".//{*}resumptionToken")
            if not token or wanted <= metadata.keys():
                return metadata
            if token in tokens:
                raise ValueError("arXiv repeated its metadata pagination token.")
            tokens.add(token)
            params = {"verb": "ListRecords", "resumptionToken": token}

    def _read_oai(self, params: dict[str, str]) -> ElementTree.Element:
        return ElementTree.fromstring(self.get(_OAI_URL, params=params))
