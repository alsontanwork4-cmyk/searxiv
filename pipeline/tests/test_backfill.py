import sqlite3
import unittest

from pipeline.backfill import enqueue, fetch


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

    def test_invalid_version_never_fetched(self):
        with self.assertRaises(ValueError):
            fetch("2601.00001v1/../other")
