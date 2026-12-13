"""Private 2026 backfill. Run one process from the catalog directory on Ubuntu."""

import fcntl
import os
import re
import shutil
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from dotenv import load_dotenv

from pipeline.backfill_slide import generate
from pipeline.deck_writer import AISettings

AI = re.compile(
    r"\b(?:AI|artificial intelligence|machine learning|deep learning|reinforcement learning|"
    r"neural net(?:work)?s?|large language models?|LLMs?|generative (?:models?|AI)|"
    r"foundation models?|vision.language models?|multimodal models?|"
    r"natural language processing|computer vision|agentic systems?|graph neural networks?)\b",
    re.IGNORECASE,
)
FIELDS = {"cs.LG", "stat.ML", "cs.CL", "cs.CV", "cs.NE", "cs.MA", "cs.RO"}


def priority(categories: str, title: str, abstract: str) -> int:
    tags = set(categories.split())
    if "cs.AI" in tags:
        return 1
    if tags & FIELDS or AI.search(title + " " + abstract):
        return 2
    return 0


def enqueue(db: sqlite3.Connection) -> None:
    db.executescript("""
    CREATE TABLE IF NOT EXISTS jobs(
        id TEXT PRIMARY KEY, priority INTEGER, state TEXT DEFAULT 'queued',
        attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0, error TEXT, version INTEGER
    );
    CREATE INDEX IF NOT EXISTS due_jobs ON jobs(state,priority,due,id);
    """)
    db.create_function("rank_ai", 3, priority)
    with db:
        db.execute("""INSERT OR IGNORE INTO jobs(id,priority)
          SELECT id, rank_ai(categories,title,abstract) AS rank FROM papers
          WHERE id GLOB '26[01][0-9].[0-9][0-9][0-9][0-9][0-9]' AND id NOT IN (SELECT id FROM jobs) AND rank>0""")


def fetch(key: str) -> bytes:
    if not re.fullmatch(r"26(?:0[1-9]|1[0-2])\.\d{5}v[1-9]\d*", key):
        raise ValueError("Invalid paper version")
    with open("arxiv.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        pause = Path("pdf.pause")
        time.sleep(max(4, pause.stat().st_mtime - time.time() if pause.exists() else 0))
        with httpx.stream(
            "GET",
            f"https://export.arxiv.org/pdf/{key}",
            headers={"User-Agent": "searxiv/1.0 (private research reader)"},
            timeout=90,
        ) as response:
            if response.status_code in (403, 429, 503):
                retry = response.headers.get("retry-after", "")
                until = time.time() + max(900, int(retry) if retry.isdigit() else 0)
                pause.touch()
                os.utime(pause, (until, until))
            response.raise_for_status()
            buf = bytearray()
            for chunk in response.iter_bytes():
                buf.extend(chunk)
                if len(buf) > 128 * 1024**2:
                    raise ValueError("PDF too large")
    if b"%PDF-" not in buf[:1024]:
        raise ValueError("Expected PDF")
    return bytes(buf)


def worker() -> None:
    db = sqlite3.connect("catalog.db", timeout=120)
    db.row_factory = sqlite3.Row
    while True:
        if shutil.disk_usage(".").free < 20 * 1024**3:
            print("Low disk space, paused")
            time.sleep(600)
            continue
        with db:
            job = db.execute("""UPDATE jobs SET state='running', attempts=attempts+1
              WHERE id=(SELECT id FROM jobs WHERE state IN ('queued','retry') AND due<=unixepoch()
                        ORDER BY priority, due=0, due, id LIMIT 1) RETURNING id, attempts""").fetchone()
        if not job:
            time.sleep(60)
            continue
        pid = job["id"]
        row = db.execute("SELECT * FROM papers WHERE id=?", (pid,)).fetchone()
        dest = Path("decks") / (pid + ".json.gz")
        phase = "pdf"
        try:
            if not dest.exists() and not dest.with_suffix("").exists():
                pdf = fetch(f"{pid}v{row['version']}")
                phase = "slides"
                generate(dict(row), pdf, dest)
                del pdf
            with db:
                db.execute(
                    "UPDATE jobs SET state='ready',error=NULL,version=? WHERE id=?",
                    (row["version"], pid),
                )
            print("ready", pid)
        except Exception as e:  # noqa: BLE001 - isolate malformed papers and retry
            reason = f"{phase} {type(e).__name__}"
            if isinstance(e, httpx.HTTPStatusError):
                reason += f" {e.response.status_code}"
            print(pid, reason)
            delay = min(86400, 600 * 3 ** min(5, job["attempts"] - 1))
            with db:
                db.execute(
                    "UPDATE jobs SET state='retry',due=unixepoch()+?,error=? WHERE id=?",
                    (delay, reason, pid),
                )
            time.sleep(20)


def main() -> None:
    load_dotenv("../app/.env", interpolate=False)
    s = AISettings.from_environment()
    if (s.model, s.reasoning_effort, os.getenv("AI_BILLING")) != (
        "gpt-6.3-astra",
        "medium",
        "subscription",
    ):
        raise RuntimeError("Check subscription and model")
    with open("backfill.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        db = sqlite3.connect("catalog.db", timeout=120)
        enqueue(db)
        with db:
            db.execute("UPDATE jobs SET state='queued' WHERE state='running'")
        refresh = time.monotonic() + 3600
        pool = ThreadPoolExecutor(3)
        futures = [pool.submit(worker) for _ in range(3)]
        while True:
            time.sleep(60)
            for f in futures:
                if f.done():
                    print("worker stopped", f.exception())
                    os._exit(1)
            if time.monotonic() >= refresh:
                enqueue(db)
                refresh = time.monotonic() + 3600


if __name__ == "__main__":
    main()
