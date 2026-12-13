import sqlite3
import unittest
from contextlib import chdir, closing
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree.ElementTree import fromstring

from pipeline.backfill_catalog import sync


class CatalogTest(unittest.TestCase):
    def test_resume_and_keep_latest_version(self):
        def page(version, token):
            return fromstring(f"""<OAI><ListRecords><record><metadata>
                <arXivRaw xmlns="http://arxiv.org/OAI/arXivRaw/">
                <id>2601.00001</id><version version="v1"><date>Fri, 2 Jan 2026 10:00:00 GMT</date></version>
                <version version="v{version}"/><title>Example</title>
                <authors>Author</authors><categories>cs.LG cs.AI</categories>
                <abstract>Example.</abstract></arXivRaw></metadata></record>
                <resumptionToken>{token}</resumptionToken></ListRecords></OAI>""")

        with (
            TemporaryDirectory() as folder,
            chdir(folder),
            closing(sqlite3.connect(":memory:")) as db,
            patch(
                "pipeline.backfill_catalog.page",
                side_effect=[page(3, "abc"), TimeoutError(), page(2, "")],
            ) as get,
        ):
            with self.assertRaises(TimeoutError):
                sync(db)
            sync(db)
            get.assert_called_with({"verb": "ListRecords", "resumptionToken": "abc"})
            self.assertEqual(
                db.execute("select id,version,categories from papers").fetchall(),
                [("2601.00001", 3, "cs.LG cs.AI")],
            )
