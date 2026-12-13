"""Private, read-only viewer. Run from the backfill directory behind an SSH tunnel."""

import gzip
import json
import re
import sqlite3
from contextlib import closing
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 18726
PAGE_SIZE = 24
PAPER = r"26(?:0[1-9]|1[012])\.[0-9]{5}"
READY = """SELECT id, title FROM jobs JOIN papers USING (id) WHERE state='ready'"""
STYLE = """
body{background:#f4f6fa;color:#17253b;font:16px/1.45 system-ui;margin:auto;max-width:920px;padding:0 14px 3rem;overflow-wrap:anywhere}
h1{font-size:clamp(1.3rem,3vw,1.9rem);line-height:1.2}
a{color:#174a96;text-underline-offset:3px;padding:12px 0}
nav{position:sticky;top:0;display:flex;justify-content:space-between;gap:8px;background:#f4f6fa;flex-wrap:wrap}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:14px}
main a,figure{background:white;padding:12px;border-radius:12px;margin:0;box-shadow:0 1px 4px #19304a14}
main a{font-weight:600;text-decoration:none}main a:hover{text-decoration:underline}
small,figcaption{display:block;color:#43556b;font-size:.85rem;font-weight:400}
img{width:100%;height:auto}progress{width:100%;accent-color:#007150}
"""


def library(db: sqlite3.Connection, page: int) -> str:
    counts = dict(db.execute("SELECT state, count(*) FROM jobs GROUP BY state"))
    ready, total = counts.get("ready", 0), sum(counts.values())
    tagged = db.execute("SELECT count(*) FROM jobs WHERE priority=1").fetchone()[0]
    offset = (page - 1) * PAGE_SIZE
    nav = '<nav><a href="/">Refresh library</a>'
    if page > 1:
        nav += f'<a href="/?page={page - 1}">← Previous</a>'
    if offset + PAGE_SIZE < ready:
        nav += f'<a href="/?page={page + 1}">More papers →</a>'
    cards = "".join(
        f'<a href="/{key}?page={page}"><small>arXiv {key}</small>{escape(title)}</a>'
        for key, title in db.execute(
            READY + " ORDER BY id DESC LIMIT ? OFFSET ?", (PAGE_SIZE, offset)
        )
        if re.fullmatch(PAPER, key)
    )
    return f"""<h1>AI papers · 2026</h1>
<strong>{ready:,} of {total:,} drafts ready</strong> · {counts.get("running", 0):,} generating · {counts.get("pdf", 0):,} waiting for PDFs · {counts.get("retry", 0):,} awaiting retry
<small>{tagged:,} tagged cs.AI, including cross-listings · {total - tagged:,} related category or keyword matches</small>
<progress value="{ready}" max="{max(total, 1)}" aria-label="Drafts ready"></progress>
{nav}</nav><main>{cards or "No drafts on this page yet."}</main>"""


def reader(db: sqlite3.Connection, key: str, page: int) -> str:
    row = db.execute(READY + " AND id=?", (key,)).fetchone()
    if not row:
        raise FileNotFoundError
    path = Path(f"decks/{key}.json")
    raw = (
        path.read_bytes()
        if path.exists()
        else gzip.decompress(path.with_suffix(".json.gz").read_bytes())
    )
    deck = json.loads(raw)["deck"]
    if deck["arxivId"] != key:
        raise ValueError
    version = int(deck["paperVersion"])
    nav = f'<nav><a href="/?page={page}">← Library</a><a href="https://arxiv.org/abs/{key}v{version}">arXiv ↗</a>'
    nxt = db.execute(
        "SELECT id FROM jobs WHERE state='ready' AND id<? ORDER BY id DESC LIMIT 1",
        (key,),
    ).fetchone()
    if nxt and re.fullmatch(PAPER, nxt[0]):
        nav += f'<a href="/{nxt[0]}?page={page}">Next paper →</a>'
    body = f"{nav}</nav><h1>{escape(row[1])}</h1><p>Private AI draft · Check claims against the paper.</p><main>"
    images = []
    for i, slide in enumerate(deck["slides"], 1):
        fig = slide.get("figure", slide)
        image = fig["image"]
        if not image.startswith("data:image/png;base64,"):
            raise ValueError
        reference = escape(slide.get("figureReference") or slide.get("kicker", ""))
        images.append(
            f'<figure><img src="{escape(image)}" alt="{escape(fig["alt"])}">'
            f"<figcaption>{i} · {reference}</figcaption></figure>"
        )
    return body + "".join(images) + "</main>"


class Viewer(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        host = self.headers.get("Host")
        if (
            host not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")
            or (
                self.headers.get("Sec-Fetch-Site") not in (None, "none", "same-origin")
                and self.headers.get("Sec-Fetch-Mode") != "navigate"
            )
            or self.headers.get("Origin") not in (None, f"http://{host}")
        ):
            return self.send_error(403)
        match = re.fullmatch(rf"/({PAPER})?(?:\?page=([1-9][0-9]{{0,5}}))?", self.path)
        if not match:
            return self.send_error(404)
        key, page = match[1], int(match[2] or 1)
        try:
            with closing(sqlite3.connect("file:catalog.db?mode=ro", uri=True)) as db:
                body = reader(db, key, page) if key else library(db, page)
        except FileNotFoundError:
            return self.send_error(404)
        except (
            OSError,
            sqlite3.Error,
            KeyError,
            ValueError,
            TypeError,
            AttributeError,
        ):
            return self.send_error(503)
        content = f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>2026 AI drafts · searxiv</title><style>{STYLE}</style><body>{body}</body></html>""".encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        )
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Viewer).serve_forever()
