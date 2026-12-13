import gzip
import json
import sqlite3
import threading
import unittest
from contextlib import chdir, closing
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from pipeline.backfill_view import PORT, ThreadingHTTPServer, Viewer


class ViewerTest(unittest.TestCase):
    def test_private_gallery(self):
        with TemporaryDirectory() as folder, chdir(folder):
            with closing(sqlite3.connect("catalog.db")) as db:
                db.executescript("""
                CREATE TABLE jobs(id TEXT PRIMARY KEY,state TEXT,priority INTEGER);
                CREATE TABLE papers(id TEXT PRIMARY KEY,title TEXT);
                INSERT INTO jobs VALUES ('2601.00001','queued',2), ('2601.00002','ready',1), ('2601.00003','ready',1);
                INSERT INTO papers SELECT id,'<script>' FROM jobs;
                """)
            deck = {
                "arxivId": "2601.00003",
                "paperVersion": 2,
                "slides": [
                    {
                        "figure": {
                            "image": "data:image/png;base64,AA==",
                            "alt": '"><img>',
                        }
                    }
                ],
            }
            Path("decks").mkdir()
            Path("decks/2601.00003.json.gz").write_bytes(
                gzip.compress(json.dumps({"deck": deck}).encode())
            )
            with (
                ThreadingHTTPServer(("127.0.0.1", 0), Viewer) as server,
                patch.object(Viewer, "log_request"),
                patch("pipeline.backfill_view.PAGE_SIZE", 1),
            ):
                thread = threading.Thread(target=server.serve_forever)
                thread.start()

                def fetch(path, status=200, **headers):
                    with closing(
                        HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                    ) as conn:
                        conn.request(
                            "GET",
                            path,
                            headers={"Host": f"127.0.0.1:{PORT}", **headers},
                        )
                        res = conn.getresponse()
                        self.assertEqual(res.status, status)
                        return res.read().decode()

                try:
                    index = fetch("/")
                    self.assertIn("2 of 3", index)
                    self.assertIn("2 tagged cs.AI", index)
                    self.assertIn("&lt;script&gt;", index)
                    self.assertIn("More papers", index)
                    self.assertIn("2601.00002", fetch("/?page=2"))
                    article = fetch("/2601.00003?page=1")
                    self.assertIn("2601.00003v2", article)
                    self.assertIn("Next paper", article)
                    self.assertEqual(article.count("<img"), 1)
                    fetch("/2601.00001", 404)
                    fetch("/../catalog.db", 404)
                    fetch("/", 403, Host="other.example")
                    fetch("/", 403, Origin="https://other.example")
                    fetch("/", 403, **{"Sec-Fetch-Site": "cross-site"})
                finally:
                    server.shutdown()
                    thread.join()
