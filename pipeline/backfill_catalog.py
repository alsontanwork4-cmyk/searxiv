"""Index all 2026 arXiv identifiers once from Kaggle, then sync OAI changes.

Run in the catalog directory. Optional snapshot.zip is the Cornell-University/arxiv
metadata archive. Without it, harvest directly from arXiv beginning Jan 1.
"""

import fcntl
import json
import re
import sqlite3
import time
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from itertools import batched
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import httpx

YEAR = re.compile(r"26(?:0[1-9]|1[0-2])\.\d{5}")
START = date(2026, 1, 1)
UPSERT = """
INSERT INTO papers(id,version,title,categories,abstract,licence,authors,published)
VALUES(?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET
    version=excluded.version, title=excluded.title, categories=excluded.categories,
    abstract=excluded.abstract, licence=excluded.licence, authors=excluded.authors,
    published=excluded.published
WHERE excluded.version>=papers.version
"""


def clean(text: str) -> str:
    return " ".join(text.split())


def snapshot_rows(path: Path):
    with (
        ZipFile(path) as archive,
        archive.open("arxiv-metadata-oai-snapshot.json") as f,
    ):
        for line in f:
            row = json.loads(line)
            if not YEAR.fullmatch(row["id"]):
                continue
            versions = row["versions"]
            names = [
                clean(f"{first} {last} {suffix}")
                for last, first, suffix, *_ in row.get("authors_parsed", [])
            ]
            yield (
                (
                    row["id"],
                    int(versions[-1]["version"][1:]),
                    clean(row["title"]),
                    clean(row["categories"]),
                    clean(row["abstract"]),
                    row.get("license"),
                    json.dumps(names or [clean(row["authors"])]),
                    str(parsedate_to_datetime(versions[0]["created"]).date()),
                ),
                date.fromisoformat(row["update_date"]),
            )


def oai_rows(root: ET.Element):
    for item in root.findall(".//{*}arXivRaw"):

        def field(name: str, item: ET.Element = item) -> str:
            return clean(item.findtext("{*}" + name) or "")

        if YEAR.fullmatch(field("id")):
            versions = item.findall("{*}version")
            yield (
                field("id"),
                int(versions[-1].attrib["version"][1:]),
                field("title"),
                field("categories"),
                field("abstract"),
                field("license"),
                json.dumps([field("authors")]),
                str(
                    parsedate_to_datetime(versions[0].findtext("{*}date") or "").date()
                ),
            )


def page(params: dict[str, str]) -> ET.Element:
    for attempt in range(6):
        with open("arxiv.lock", "a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            time.sleep(4)
            try:
                response = httpx.get(
                    "https://oaipmh.arxiv.org/oai",
                    params=params,
                    timeout=90,
                    headers={"User-Agent": "searxiv/1.0 (metadata harvest)"},
                )
            except httpx.TransportError:
                if attempt == 5:
                    raise
            else:
                if response.status_code not in {429, 500, 502, 503, 504}:
                    response.raise_for_status()
                    return ET.fromstring(response.content)
                time.sleep(int(response.headers.get("Retry-After", "30")))
        time.sleep(2**attempt)
    raise RuntimeError("arXiv busy, retry later")


def sync(db: sqlite3.Connection) -> None:
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("""CREATE TABLE IF NOT EXISTS papers(
        id TEXT PRIMARY KEY, version INTEGER, title TEXT, categories TEXT,
        abstract TEXT, licence TEXT, authors TEXT, published TEXT)""")
    db.execute("CREATE TABLE IF NOT EXISTS catalog_sync(since TEXT, token TEXT)")
    state = db.execute("SELECT since, token FROM catalog_sync").fetchone()
    path = Path("snapshot.zip")
    if not state:
        latest = START
        if path.exists():
            total = 0
            for batch in batched(snapshot_rows(path), 2000):
                with db:
                    db.executemany(UPSERT, (row for row, _ in batch))
                latest = max(latest, max(day for _, day in batch))
                total += len(batch)
                if total % 20000 == 0:
                    print("Snapshot rows", total, flush=True)
            if not total:
                raise ValueError("No 2026 metadata in snapshot")
        state = (str(max(START, latest - timedelta(days=3))), "")
        with db:
            db.execute("INSERT INTO catalog_sync VALUES(?,?)", state)
    since, token = state
    started = datetime.now(UTC).date()
    while True:
        params = {"verb": "ListRecords"}
        if token:
            params["resumptionToken"] = token
        else:
            params.update(metadataPrefix="arXivRaw", **{"from": since})
        root = page(params)
        error = root.find("{*}error")
        if error is not None:
            code = error.get("code")
            if code == "badResumptionToken" and token:
                token = ""
                continue
            if code != "noRecordsMatch":
                raise ValueError(error.text)
        elif root.find("{*}ListRecords") is None:
            raise ValueError("Missing OAI ListRecords")
        token = root.findtext(".//{*}resumptionToken") or ""
        rows = list(oai_rows(root))
        with db:
            db.executemany(UPSERT, rows)
            if not token:
                since = str(max(START, started - timedelta(days=3)))
            db.execute("UPDATE catalog_sync SET since=?, token=?", (since, token))
        print("OAI records", len(rows), "since", since, flush=True)
        if not token:
            break


if __name__ == "__main__":
    with open("catalog.lock", "a") as run:
        fcntl.flock(run, fcntl.LOCK_EX | fcntl.LOCK_NB)
        sync(sqlite3.connect("catalog.db", timeout=60))
