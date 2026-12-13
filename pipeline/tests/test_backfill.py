import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Barrier

from pipeline.backfill import WORKERS, claim, enqueue, fetch


class BackfillTest(unittest.TestCase):
    def test_posting_year_crosslisting_and_repeated_sync(self):
        db = sqlite3.connect(":memory:")
        db.execute(
            "CREATE TABLE papers(id TEXT PRIMARY KEY, categories, title, abstract, published)"
        )
        db.executemany(
            "INSERT INTO papers VALUES(?,?,?,?,?)",
            [
                ("2601.00001", "cs.AI cs.LG", "a", "", "2025-12-31"),
                ("2602.00002", "cs.LG cs.AI", "b", "", "2026-02-01"),
                ("2603.00001", "cs.CV", "c", "", "2026-03-01"),
                ("2604.00001", "math.ST", "d", "artificial intelligence", "2026-04-02"),
                ("2604.00002", "math.ST", "e", "ordinary statistics", "2026-04-02"),
                ("2512.12345", "cs.AI", "f", "", "2025-12-22"),
            ],
        )
        enqueue(db)
        db.execute("UPDATE jobs SET state='ready' WHERE priority=1")
        enqueue(db)
        self.assertEqual(
            db.execute(
                "SELECT priority,state,count(*) FROM jobs GROUP BY priority,state ORDER BY priority"
            ).fetchall(),
            [(1, "ready", 2), (2, "queued", 2)],
        )
        db.close()

    def test_parallel_claims_are_unique(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "catalog.db"
            with closing(sqlite3.connect(path)) as db:
                db.execute("PRAGMA journal_mode=WAL")
                db.execute(
                    "CREATE TABLE papers(id TEXT PRIMARY KEY, categories, title, abstract)"
                )
                db.executemany(
                    "INSERT INTO papers VALUES(?, 'cs.AI','','')",
                    [(f"2601.{i + 1:05}",) for i in range(WORKERS)],
                )
                enqueue(db)
            start = Barrier(WORKERS, timeout=20)

            def take(_: int) -> str:
                with closing(sqlite3.connect(path, timeout=30)) as conn:
                    conn.row_factory = sqlite3.Row
                    start.wait()
                    row = claim(conn)
                    assert row is not None
                    return row["id"]

            with ThreadPoolExecutor(WORKERS) as pool:
                self.assertEqual(len(set(pool.map(take, range(WORKERS)))), WORKERS)
            with closing(sqlite3.connect(path)) as db:
                self.assertIsNone(claim(db))
                self.assertEqual(
                    db.execute(
                        "SELECT COUNT(*) FROM jobs WHERE state='pdf' AND attempts=1"
                    ).fetchone()[0],
                    WORKERS,
                )

    def test_invalid_version_never_fetched(self):
        with self.assertRaises(ValueError):
            fetch("2601.00001v1/../other")
