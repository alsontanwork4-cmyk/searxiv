"""Measure figure candidates without making a reuse decision."""

import posixpath
import re
import tarfile
from dataclasses import dataclass
from html.parser import HTMLParser
from io import BytesIO
from urllib.parse import urljoin
from xml.etree import ElementTree

from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import LimitReachedError, PdfReadError

from pipeline.arxiv import ArxivClient, ArxivError


@dataclass(frozen=True)
class Figure:
    reference: str
    content: bytes
    format: str
    width: int | float
    height: int | float
    units: str = "px"

    def measurement(self) -> dict:
        return {
            "reference": self.reference,
            "format": self.format,
            "width": self.width,
            "height": self.height,
            "units": self.units,
            "bytes": len(self.content),
            "meetsWidthTarget": self.units == "px" and self.width >= 800,
        }


def measure_image(reference: str, content: bytes) -> Figure | None:
    try:
        with Image.open(BytesIO(content)) as image:
            if image.format:
                width, height = image.size
                image.verify()
                return Figure(reference, content, image.format, width, height)
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        return None
    return None


@dataclass(frozen=True)
class FigureSample:
    figures: list[Figure]
    candidates: int
    checked: int
    detail: str | None = None


def pdf_figures(content: bytes) -> FigureSample:
    """Read embedded raster objects. Their positions and captions are unverified."""
    figures = []
    reader = PdfReader(BytesIO(content))
    candidates = 0
    for number, page in enumerate(reader.pages, 1):
        images = page.images
        keys = images.keys()
        candidates += len(keys)
        for key in keys:
            try:
                image = images[key]
                figure = measure_image(f"Page {number}: {image.name}", image.data)
            except (
                PdfReadError,
                LimitReachedError,
                OSError,
                UnidentifiedImageError,
                ValueError,
            ):
                continue
            if figure:
                figures.append(figure)
    return FigureSample(figures, candidates, candidates)


_FIGURE_ENV = re.compile(
    r"\\begin\{((?:sideways|wrap)?figure\*?)\}(.*?)\\end\{\1\}", re.DOTALL
)
_GRAPHICS = re.compile(r"\\includegraphics\*?\s*(?:\[[^\]]*\]\s*)*\{([^{}]+)\}")
_GRAPHICSPATH = re.compile(r"\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\}")
_EXTENSIONS = (".pdf", ".png", ".jpg", ".jpeg", ".eps", ".svg", ".webp")


def _asset(reference: str, content: bytes) -> Figure | None:
    if content.startswith(b"%PDF-"):
        try:
            bounds = PdfReader(BytesIO(content)).pages[0].mediabox
        except (PdfReadError, IndexError, ValueError):
            return None
        return Figure(
            reference, content, "PDF", float(bounds.width), float(bounds.height), "pt"
        )
    if content.lstrip().startswith(b"%!PS"):
        match = re.search(
            rb"^%%(?:HiRes)?BoundingBox: ([\d. -]+)$", content, re.MULTILINE
        )
        if match:
            left, bottom, right, top = map(float, match[1].split())
            return Figure(reference, content, "EPS", right - left, top - bottom, "pt")
        return None
    if b"<svg" in content[:4096]:
        try:
            view_box = ElementTree.fromstring(content).get("viewBox", "")
            _, _, width, height = map(float, view_box.replace(",", " ").split())
        except (ElementTree.ParseError, ValueError):
            return None
        if width > 0 and height > 0:
            return Figure(reference, content, "SVG", width, height, "viewBox")
        return None
    return measure_image(reference, content)


def latex_figures(content: bytes) -> FigureSample:
    """Read graphics referenced in figure environments without compiling TeX."""
    if content.startswith(b"%PDF-"):
        raise ValueError("The source endpoint returned a PDF instead of LaTeX.")
    with tarfile.open(fileobj=BytesIO(content), mode="r:*") as archive:
        files = {
            posixpath.normpath(member.name): member
            for member in archive.getmembers()
            if member.isfile()
        }
        sources = {
            name: re.sub(
                r"(?<!\\)%[^\n]*",
                "",
                _member(archive, member).decode("utf-8", "replace"),
            )
            for name, member in files.items()
            if name.lower().endswith(".tex")
        }
        paths = [
            path
            for source in sources.values()
            for group in _GRAPHICSPATH.findall(source)
            for path in re.findall(r"\{([^{}]*)\}", group)
        ]
        referenced: dict[str, None] = {}
        for name, source in sources.items():
            for _, figure in _FIGURE_ENV.findall(source):
                for reference in _GRAPHICS.findall(figure):
                    reference = reference.strip().strip('"')
                    variants = [reference, *(reference + ext for ext in _EXTENSIONS)]
                    directories = [posixpath.dirname(name), "", *paths]
                    match = next(
                        (
                            candidate
                            for directory in directories
                            for variant in variants
                            if (
                                candidate := posixpath.normpath(
                                    posixpath.join(directory, variant)
                                )
                            )
                            in files
                        ),
                        None,
                    )
                    if match is not None:
                        referenced[match] = None
        figures = [
            figure
            for name in referenced
            if (figure := _asset(name, _member(archive, files[name]))) is not None
        ]
        detail = None
        if not referenced and any(
            r"\includepdf" in source for source in sources.values()
        ):
            detail = "The LaTeX wrapper embeds a PDF and exposes no figure assets."
        return FigureSample(figures, len(referenced), len(referenced), detail)


def _member(archive: tarfile.TarFile, member: tarfile.TarInfo) -> bytes:
    file = archive.extractfile(member)
    assert file is not None
    with file:
        return file.read()


class _FigureAssets(HTMLParser):
    def __init__(self, url: str) -> None:
        super().__init__()
        self.url = url
        self.figures: list[bool] = []
        self.assets: dict[str, None] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag == "figure":
            figure = "ltx_figure" in (attributes.get("class") or "").split()
            self.figures.append(figure or bool(self.figures and self.figures[-1]))
        if not self.figures or not self.figures[-1]:
            return
        path = None
        if tag == "img":
            path = attributes.get("src")
        if tag == "object" and (attributes.get("type") or "").startswith("image/"):
            path = attributes.get("data")
        if path:
            asset = urljoin(self.url, path)
            if asset.startswith(self.url + "/"):
                self.assets[asset] = None

    def handle_endtag(self, tag: str) -> None:
        if tag == "figure" and self.figures:
            self.figures.pop()


def html_figures(
    client: ArxivClient,
    url: str,
    content: bytes,
    *,
    limit: int = 3,
    reference: str | None = None,
) -> FigureSample:
    """Find graphics in converted figure blocks and sample the first distinct assets."""
    parser = _FigureAssets(url)
    parser.feed(content.decode("utf-8", "replace"))
    parser.close()
    figures = []
    assets = (
        [asset for asset in parser.assets if asset.removeprefix(url + "/") == reference]
        if reference is not None
        else list(parser.assets)[:limit]
    )
    for asset in assets:
        try:
            body = client.get(asset)
        except ArxivError:
            continue
        figure = _asset(asset.removeprefix(url + "/"), body)
        if figure:
            figures.append(figure)
    return FigureSample(figures, len(parser.assets), len(assets))
