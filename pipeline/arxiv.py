"""A serial, rate-limited HTTP client shared by arXiv listing and source readers."""

from collections.abc import Mapping
from threading import Lock
from time import monotonic, sleep
from types import TracebackType
from typing import Self

import httpx

_API_HOSTS = {"arxiv.org", "export.arxiv.org", "www.arxiv.org"}
_INTERVAL_SECONDS = 3


class ArxivError(ValueError):
    """An arXiv request could not be completed."""


class ArxivClient:
    def __init__(self, *, transport: httpx.BaseTransport | None = None) -> None:
        self._http = httpx.Client(
            headers={"User-Agent": "searxiv-pipeline/1.0"},
            limits=httpx.Limits(max_connections=1, max_keepalive_connections=1),
            timeout=30,
            transport=transport,
        )
        self._lock = Lock()
        self._next_request = 0.0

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
        with self._lock:
            for _ in range(6):
                if request.url.scheme != "https" or request.url.host not in _API_HOSTS:
                    raise ArxivError("Expected an HTTPS arXiv URL.")
                delay = self._next_request - monotonic()
                if delay > 0:
                    sleep(delay)
                try:
                    response = self._http.send(request, follow_redirects=False)
                except httpx.HTTPError:
                    raise ArxivError("Could not reach arXiv.") from None
                finally:
                    self._next_request = monotonic() + _INTERVAL_SECONDS

                if response.next_request is not None:
                    request = response.next_request
                    continue
                if not response.is_success:
                    raise ArxivError(f"arXiv returned HTTP {response.status_code}.")
                return response.content
        raise ArxivError("arXiv returned too many redirects.")
