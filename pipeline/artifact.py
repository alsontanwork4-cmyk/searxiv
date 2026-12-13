"""Render original HTML slide designs offline. Only the pixels and text leave Chromium."""

import os
from base64 import b64encode
from pathlib import Path
from threading import BoundedSemaphore
from typing import Any

from playwright.sync_api import Error, Page, sync_playwright

# The document has an opaque origin and no access to the app or the network.
_POLICY = "sandbox; default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
_BROWSERS = BoundedSemaphore(3)
_FIT = Path(__file__).with_name("fit-slide.js").read_text(encoding="utf-8")
_BASE = "body{margin:0}*,*::before,*::after{box-sizing:border-box}"


def _load(page: Page, css: str, html: str, number: int) -> None:
    page.route(
        "https://slide.invalid/",
        lambda route: route.fulfill(
            content_type="text/html; charset=utf-8",
            headers={"Content-Security-Policy": _POLICY},
            body=f"<!doctype html><style>{_BASE}{css}</style><body>{html}</body>",
        ),
        times=1,
    )
    page.goto("https://slide.invalid/")
    if page.locator(
        'script, iframe, object, embed, link, meta, form, input, select, button, textarea, [src], [href]:not(svg use[href^="#"])'
    ).count():
        raise ValueError("Slides must be self-contained and static.")
    if not page.evaluate(_FIT):
        raise ValueError(f"Text does not fit on slide {number}.")


def render_artwork(draft: dict[str, Any]) -> list[dict[str, Any]]:
    css = draft.pop("css")
    designs = draft["slides"]
    if not isinstance(css, str) or not isinstance(designs, list) or len(designs) < 2:
        raise ValueError("Expected a stylesheet and at least two slides.")
    slides = []
    caveats = []
    try:
        with _BROWSERS, sync_playwright() as driver:
            browser = driver.chromium.launch(
                channel="chrome" if Path("/usr/bin/google-chrome").exists() else None,
                chromium_sandbox=True,
                env={
                    k: os.environ[k]
                    for k in ("PATH", "HOME", "LANG", "TMPDIR")
                    if k in os.environ
                },
            )
            context = browser.new_context(
                viewport={"width": 360, "height": 450},
                device_scale_factor=3,
                java_script_enabled=False,
                service_workers="block",
                offline=True,
            )
            context.route("**/*", lambda route: route.abort())
            for index, design in enumerate(designs):
                html, alt, reference = (design[k] for k in ("html", "alt", "reference"))
                if not all(
                    isinstance(s, str) and s.strip() for s in (html, alt, reference)
                ):
                    raise ValueError("Expected HTML, alternative text and a source.")
                page = context.new_page()
                page.set_default_timeout(8000)
                _load(page, css, html, index + 1)
                text = page.locator("body").inner_text().strip()
                # Chromium excludes SVG labels from innerText.
                labels = page.locator("svg text").all_text_contents()
                text = "\n".join([text, *labels]).strip()
                if not text:
                    raise ValueError("Missing slide text.")
                for element in page.locator("[data-caveat]").all():
                    if element.is_visible():
                        caveats.append(element.inner_text().strip())
                png = page.screenshot(animations="disabled")
                page.close()
                image = {
                    "image": "data:image/png;base64," + b64encode(png).decode(),
                    "aspectRatio": 0.8,
                    "alt": alt,
                    "transcript": text,
                    "source": {
                        "type": "illustration",
                        "fullSlide": True,
                        "attribution": "AI illustration.",
                    },
                }
                if index == 0:
                    slide = {
                        "type": "cover",
                        "figure": image,
                        "kicker": reference,
                    }
                elif index == len(designs) - 1:
                    if not any(caveats):
                        raise ValueError("The HTML deck needs a visible limitation.")
                    slide = {
                        "type": "outro",
                        "figure": image,
                        "takeaways": [text],
                        "caveat": " ".join(caveats),
                        "figureReference": reference,
                    }
                else:
                    slide = {"type": "figure", **image, "figureReference": reference}
                slides.append(slide)
            browser.close()
    except Error as exc:
        raise ValueError(
            "Could not render the HTML deck in sandboxed Chromium."
        ) from exc
    return slides
