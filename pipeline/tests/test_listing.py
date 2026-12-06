import io
import json
import unittest
from collections.abc import Callable
from contextlib import redirect_stdout
from datetime import date
from pathlib import Path
from xml.etree import ElementTree

import httpx

from pipeline.arxiv import ArxivClient, ArxivRequestPacer
from pipeline.listing import main, run_listing
from pipeline.tests.replay_clock import ReplayClock

FRIDAY = date(2026, 12, 4)
RECENT_URL = "https://arxiv.org/list/cs.AI/recent?skip=0&show=2000"
METADATA_URL = (
    "https://oaipmh.arxiv.org/oai?verb=ListRecords&metadataPrefix=arXivRaw"
    "&set=cs%3Acs%3AAI&from=2026-12-04&until=2026-12-04"
)
FIXTURES = Path(__file__).parent / "fixtures"
RESPONSES = {
    RECENT_URL: "arxiv-cs-ai-recent.html",
    METADATA_URL: "arxiv-cs-ai-2026-12-04-oai.xml",
}


def replay_arxiv(url: str) -> bytes:
    return (FIXTURES / RESPONSES[url]).read_bytes()


def replay_transport(read: Callable[[str], bytes]) -> httpx.MockTransport:
    def respond(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=read(str(request.url)))

    return httpx.MockTransport(respond)


class ListingTest(unittest.TestCase):
    def setUp(self) -> None:
        self.clock = ReplayClock()
        self.pacer = ArxivRequestPacer(now=self.clock.monotonic, pause=self.clock.sleep)

    def test_run_joins_a_full_weekday_listing_to_its_metadata_and_licences(
        self,
    ) -> None:
        with ArxivClient(
            transport=replay_transport(replay_arxiv), pacer=self.pacer
        ) as client:
            result = run_listing(FRIDAY, client)

        self.assertEqual(result.listing_date, "2026-12-04")
        self.assertEqual(len(result.records), 285)
        papers = {record.paper.arxiv_id: record.paper for record in result.records}
        self.assertEqual(len(papers), 285)
        self.assertTrue(all(paper.licence for paper in papers.values()))

        paper = papers["2612.06285"]
        self.assertEqual(
            paper.title, "FireAnt: Efficient on-device agentic phone control"
        )
        self.assertEqual(paper.authors, "[redacted]")
        self.assertEqual(paper.categories, ("cs.AI",))
        self.assertTrue(paper.abstract)
        self.assertEqual(paper.version, 1)
        self.assertEqual(paper.published_date, "2026-12-03")
        self.assertEqual(paper.licence, "http://creativecommons.org/licenses/by/4.0/")
        self.assertEqual(paper.pdf_url, "https://arxiv.org/pdf/2612.06285v1")
        self.assertEqual(
            papers["2612.04372"].licence,
            "http://arxiv.org/licenses/nonexclusive-distrib/1.0/",
        )

    def test_scores_and_explains_every_paper_and_selects_ten_by_default(self) -> None:
        with ArxivClient(
            transport=replay_transport(replay_arxiv), pacer=self.pacer
        ) as client:
            result = run_listing(FRIDAY, client)
        selected = [record for record in result.records if record.selected]
        self.assertEqual(len(selected), 10)
        self.assertEqual(
            [record.paper.arxiv_id for record in selected[:4]],
            ["2612.05292", "2612.05668", "2612.06141", "2612.04464"],
        )
        self.assertTrue(all(record.reasons for record in result.records))
        records = {record.paper.arxiv_id: record for record in result.records}

        winner = records["2612.04464"]
        self.assertEqual(winner.score, 5)
        self.assertIn("+2: arXiv lists AI as the primary category.", winner.reasons)
        self.assertIn(
            "+2: The abstract mentions a benchmark or baseline.", winner.reasons
        )
        self.assertIn("+1: The abstract reports a percentage.", winner.reasons)
        self.assertIn("Selected at rank 4 of 285 for 10 places.", winner.reasons)

        other = records["2612.04369"]
        self.assertEqual(other.score, 0)
        self.assertFalse(other.selected)
        self.assertIn("No scoring signals matched.", other.reasons)
        self.assertTrue(other.reasons[-1].startswith("Outside the 10 places at rank "))

    def test_selection_limit_changes_the_cutoff_and_keeps_all_records(self) -> None:
        for limit, winners in ((2, ["2612.05292", "2612.05668"]), (0, [])):
            with (
                self.subTest(limit=limit),
                ArxivClient(
                    transport=replay_transport(replay_arxiv), pacer=self.pacer
                ) as client,
            ):
                result = run_listing(FRIDAY, client, limit=limit)

                self.assertEqual(len(result.records), 285)
                self.assertEqual(
                    [r.paper.arxiv_id for r in result.records if r.selected], winners
                )

    def test_weekend_reports_nothing_new_without_contacting_arxiv(self) -> None:
        def unexpected_request(url: str) -> bytes:
            self.fail(f"Weekend made an arXiv request to {url}")

        with ArxivClient(
            transport=replay_transport(unexpected_request), pacer=self.pacer
        ) as client:
            result = run_listing(date(2026, 12, 5), client)

        self.assertEqual(result.listing_date, "2026-12-05")
        self.assertEqual(result.records, [])
        self.assertEqual(result.message, "Nothing new. arXiv has no weekend listing.")

    def test_replay_returns_identical_records_when_arxiv_reorders_the_listing(
        self,
    ) -> None:
        with ArxivClient(
            transport=replay_transport(replay_arxiv), pacer=self.pacer
        ) as client:
            first = run_listing(FRIDAY, client)

        def reordered_listing(url: str) -> bytes:
            response = replay_arxiv(url)
            if url == RECENT_URL:
                heading, entries = response.split(b"</h3>\n", maxsplit=1)
                friday, rest = entries.split(b"</dl>\n", maxsplit=1)
                response = (
                    heading
                    + b"</h3>\n"
                    + b"\n".join(reversed(friday.splitlines()))
                    + b"\n</dl>\n"
                    + rest
                )
            return response

        with ArxivClient(
            transport=replay_transport(reordered_listing), pacer=self.pacer
        ) as client:
            second = run_listing(FRIDAY, client)

        self.assertEqual(second, first)

    def test_command_emits_records_and_spaces_requests_to_arxiv(self) -> None:
        requests: list[tuple[httpx.Request, float]] = []

        def respond(request: httpx.Request) -> httpx.Response:
            requests.append((request, self.clock.monotonic()))
            return httpx.Response(200, content=replay_arxiv(str(request.url)))

        stdout = io.StringIO()
        with redirect_stdout(stdout):
            main(
                ["2026-12-04", "--limit", "2"],
                arxiv_transport=httpx.MockTransport(respond),
                arxiv_pacer=self.pacer,
            )

        report = json.loads(stdout.getvalue())
        self.assertEqual(report["listing_date"], "2026-12-04")
        self.assertEqual(
            [r["paper"]["arxiv_id"] for r in report["records"] if r["selected"]],
            ["2612.05292", "2612.05668"],
        )
        self.assertEqual(len(report["records"]), 285)

        self.assertEqual([str(request.url) for request, _ in requests], list(RESPONSES))
        self.assertGreaterEqual(requests[1][1] - requests[0][1], 3)
        for request, _ in requests:
            self.assertEqual(request.headers["User-Agent"], "paper-deck-pipeline/1.0")
            self.assertNotIn("Authorization", request.headers)

    def test_run_follows_the_metadata_feeds_next_page(self) -> None:
        page = ElementTree.fromstring(replay_arxiv(METADATA_URL))
        records = page.find("./{*}ListRecords")
        assert records is not None
        last_record = records[-1]
        records.remove(last_record)
        ElementTree.SubElement(records, "resumptionToken").text = "next%3Dpage"
        next_page = ElementTree.Element(page.tag)
        ElementTree.SubElement(next_page, records.tag).append(last_record)
        replies = {
            RECENT_URL: replay_arxiv(RECENT_URL),
            METADATA_URL: ElementTree.tostring(page),
            "https://oaipmh.arxiv.org/oai?verb=ListRecords&resumptionToken=next%253Dpage": ElementTree.tostring(
                next_page
            ),
        }

        with ArxivClient(
            transport=replay_transport(replies.__getitem__), pacer=self.pacer
        ) as client:
            result = run_listing(FRIDAY, client)

        self.assertEqual(len(result.records), 285)
        self.assertIn(
            "2612.06322", {record.paper.arxiv_id for record in result.records}
        )

    def test_run_recovers_a_listed_paper_whose_metadata_has_a_newer_datestamp(
        self,
    ) -> None:
        page = ElementTree.fromstring(replay_arxiv(METADATA_URL))
        records = page.find("./{*}ListRecords")
        assert records is not None
        moved_record = next(
            record
            for record in records
            if record.findtext(".//{*}arXivRaw/{*}id") == "2612.06285"
        )
        records.remove(moved_record)
        single_paper = ElementTree.Element(page.tag)
        ElementTree.SubElement(single_paper, "GetRecord").append(moved_record)
        replies = {
            RECENT_URL: replay_arxiv(RECENT_URL),
            METADATA_URL: ElementTree.tostring(page),
            (
                "https://oaipmh.arxiv.org/oai?verb=GetRecord&metadataPrefix=arXivRaw"
                "&identifier=oai%3AarXiv.org%3A2612.06285"
            ): ElementTree.tostring(single_paper),
        }

        with ArxivClient(
            transport=replay_transport(replies.__getitem__), pacer=self.pacer
        ) as client:
            result = run_listing(FRIDAY, client)

        self.assertEqual(len(result.records), 285)
        paper = next(
            r.paper for r in result.records if r.paper.arxiv_id == "2612.06285"
        )
        self.assertEqual(paper.licence, "http://creativecommons.org/licenses/by/4.0/")

    def test_run_collects_the_requested_day_across_listing_pages(self) -> None:
        friday = replay_arxiv(RECENT_URL).split(b"</h3>\n", 1)[1].split(b"</dl>", 1)[0]
        first, rest = friday.split(b"\n", 1)
        replies = {
            RECENT_URL: (
                b'<div class="paging">Total of 2100 entries</div><dl id="articles">'
                b"<h3>Fri, 4 Dec 2026 (showing first 1 of 285 entries )</h3>"
                + first
                + b"</dl>"
            ),
            "https://arxiv.org/list/cs.AI/recent?skip=2000&show=2000": (
                b'<dl id="articles">'
                b"<h3>Fri, 4 Dec 2026 (continued, showing last 284 of 285 entries )</h3>"
                + rest
                + b"</dl>"
            ),
            METADATA_URL: replay_arxiv(METADATA_URL),
        }

        with ArxivClient(
            transport=replay_transport(replies.__getitem__), pacer=self.pacer
        ) as client:
            result = run_listing(FRIDAY, client)

        self.assertEqual(len(result.records), 285)
        self.assertIn(
            "2612.06285", {record.paper.arxiv_id for record in result.records}
        )
