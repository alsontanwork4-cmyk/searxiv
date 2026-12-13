"""Turn original model-drawn artwork into static images for the existing viewer."""

import math
from base64 import b64encode
from xml.etree import ElementTree as ET

from resvg_py import svg_to_bytes


def illustration(svg: str, alt: str) -> dict[str, object]:
    if (
        not isinstance(svg, str)
        or len(svg) > 100_000
        or "<!DOCTYPE" in svg
        or "<!ENTITY" in svg
    ):
        raise ValueError("Expected a small, self-contained SVG.")
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as exc:
        raise ValueError("Invalid SVG markup.") from exc
    if root.tag not in ("svg", "{http://www.w3.org/2000/svg}svg"):
        raise ValueError("Expected an SVG root.")
    # No embedded files, resource references, active content or recursive effects.
    for node in root.iter():
        if node.tag.rsplit("}", 1)[-1] not in {
            "svg",
            "g",
            "title",
            "desc",
            "path",
            "rect",
            "line",
            "circle",
            "ellipse",
            "polyline",
            "polygon",
            "text",
            "tspan",
            "defs",
            "linearGradient",
            "radialGradient",
            "stop",
            "clipPath",
            "marker",
        } or any(k.endswith("href") or k.startswith("on") for k in node.attrib):
            raise ValueError("Use self-contained SVG shapes and text.")
    _, _, w, h = map(float, root.get("viewBox", "").replace(",", " ").split())
    if not (0 < w <= 10000 and 0 < h <= 10000 and 0.1 <= w / h <= 10):
        raise ValueError("Invalid SVG dimensions.")
    width, height = (math.ceil(1440 * (side / max(w, h))) for side in (w, h))
    root.attrib.pop("style", None)
    root.set("width", str(width))
    root.set("height", str(height))
    if root.tag == "svg":
        root.set("xmlns", "http://www.w3.org/2000/svg")
    png = svg_to_bytes(
        svg_string=ET.tostring(root, encoding="unicode"), background="#fff"
    )
    labels = [
        "".join(n.itertext()).strip()
        for n in root.iter()
        if n.tag.rsplit("}", 1)[-1] == "text"
    ]
    return {
        "image": "data:image/png;base64," + b64encode(png).decode(),
        "aspectRatio": width / height,
        "alt": " · ".join(filter(None, [alt, *labels])),
        "source": {"type": "illustration", "attribution": "AI illustration."},
    }
