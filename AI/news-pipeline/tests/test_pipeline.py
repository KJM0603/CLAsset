from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

from classet_news.clustering import canonicalize_url, cluster_articles
from classet_news.contract import ContractError, IssueDataUnavailable
from classet_news.publisher import publish_snapshot
from classet_news.query import build_issue_response


FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"


def load_fixture(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


class PublishingTests(unittest.TestCase):
    def test_publish_rejects_unverifiable_fact_and_hides_internal_fields(self):
        snapshot, report = publish_snapshot(load_fixture("draft-issues.json"))

        self.assertEqual(4, report["publishedCount"])
        self.assertEqual(1, report["rejectedCount"])
        self.assertIn("quote not found", report["rejected"][0]["errors"][0])
        self.assertEqual([101, 102, 103, 104], sorted(issue["issueId"] for issue in snapshot["issues"]))
        first = snapshot["issues"][0]
        self.assertNotIn("economicBridge", first)
        self.assertNotIn("deduplication", first)
        self.assertNotIn("content", first["sources"][0])
        self.assertNotIn("evidence", first["confirmedFacts"][0])
        self.assertEqual("PUBLISHED", first["verification"]["status"])

    def test_archive_disclosure_reaches_the_public_issue(self):
        # A body recovered from an archive is weaker evidence than a live
        # fetch.  The public issue strips internal fields aggressively, so the
        # disclosure has to be asserted or it silently disappears and a reader
        # cannot tell the two apart.
        draft = load_fixture("draft-issues.json")
        retrieval = {
            "method": "ARCHIVE_SNAPSHOT", "archive": "WEB_ARCHIVE",
            "snapshotUrl": "https://web.archive.org/web/20200518103007id_/https://example.com/a",
            "capturedAt": "2020-05-18T11:00:00Z",
        }
        draft["issues"][0]["sources"][0]["retrieval"] = retrieval
        snapshot, _ = publish_snapshot(draft)
        published = next(i for i in snapshot["issues"] if i["issueId"] == draft["issues"][0]["issueId"])
        self.assertEqual(retrieval, published["sources"][0]["retrieval"])

    def test_a_live_source_carries_no_retrieval_key_at_all(self):
        snapshot, _ = publish_snapshot(load_fixture("draft-issues.json"))
        self.assertNotIn("retrieval", snapshot["issues"][0]["sources"][0])

    def test_duplicate_story_key_is_rejected(self):
        draft = load_fixture("draft-issues.json")
        duplicate = copy.deepcopy(draft["issues"][0])
        duplicate["issueId"] = 999
        duplicate["issueKey"] = "duplicate-key"
        draft["issues"] = [draft["issues"][0], duplicate]

        _, report = publish_snapshot(draft)

        self.assertEqual(1, report["publishedCount"])
        self.assertEqual(1, report["rejectedCount"])
        self.assertTrue(any("duplicate" in error for error in report["rejected"][0]["errors"]))


class ClusteringTests(unittest.TestCase):
    def test_tracking_parameters_are_removed(self):
        self.assertEqual(
            "https://news.example.com/story/100?a=1",
            canonicalize_url("https://NEWS.example.com/story/100/?utm_source=feed&a=1#top"),
        )

    def test_wire_reprints_are_one_cluster(self):
        result = cluster_articles(load_fixture("articles.json"))

        self.assertEqual(3, result["inputCount"])
        self.assertEqual(2, result["clusterCount"])
        duplicate = next(cluster for cluster in result["clusters"] if cluster["articleCount"] == 2)
        self.assertTrue(duplicate["wireReprint"])
        self.assertEqual(2, duplicate["publisherCount"])


class QueryTests(unittest.TestCase):
    def setUp(self):
        self.snapshot, _ = publish_snapshot(load_fixture("draft-issues.json"))
        self.interval = load_fixture("interval.json")["interval"]

    def test_query_uses_overlap_then_start_date_then_issue_id_and_limits_three(self):
        response = build_issue_response(
            self.snapshot,
            portfolio_id=1,
            result_id=1,
            expected_issue_data_version="gdelt-fixture-20200901.v1",
            interval=self.interval,
        )

        self.assertEqual([102, 103, 101], [issue["issueId"] for issue in response["issues"]])
        self.assertEqual("gdelt-fixture-20200901.v1", response["issueDataVersion"])
        self.assertEqual(self.interval, response["interval"])

    def _ranked(self, *specs):
        """Snapshot of same-day issues differing only in their ranking block."""
        base = copy.deepcopy(self.snapshot["issues"][0])
        issues = []
        for issue_id, ranking in specs:
            issue = copy.deepcopy(base)
            issue["issueId"] = issue_id
            issue["eventStartDate"] = issue["eventEndDate"] = self.interval["startDate"]
            if ranking is None:
                issue.pop("ranking", None)
            else:
                issue["ranking"] = ranking
            issues.append(issue)
        return {**self.snapshot, "issues": issues}

    def _ids(self, snapshot):
        return [i["issueId"] for i in build_issue_response(
            snapshot, portfolio_id=1, result_id=1,
            expected_issue_data_version="gdelt-fixture-20200901.v1",
            interval=self.interval)["issues"]]

    def test_equal_overlap_is_broken_by_event_size_not_by_which_came_first(self):
        # Every issue here starts on the same day, which is the ordinary case:
        # 25 of the 27 issues produced for 2020 spanned a single day.  Before
        # ranking existed this tie fell through to the date and then the id,
        # so the screen showed whichever issue was recorded first.
        snapshot = self._ranked(
            (101, {"publisherCount": 5, "articleCount": 5, "burstEvidence": "NOT_CONFIRMED"}),
            (102, {"publisherCount": 174, "articleCount": 227, "burstEvidence": "NOT_CONFIRMED"}),
            (103, {"publisherCount": 40, "articleCount": 41, "burstEvidence": "NOT_CONFIRMED"}),
        )
        self.assertEqual([102, 103, 101], self._ids(snapshot))

    def test_confirmed_burst_outranks_a_more_widely_reported_story(self):
        # A confirmed spike is the only signal that a day's coverage rose
        # against its own baseline, so it leads even against a larger count.
        snapshot = self._ranked(
            (201, {"publisherCount": 200, "articleCount": 200, "burstEvidence": "NOT_CONFIRMED"}),
            (202, {"publisherCount": 78, "articleCount": 80, "burstEvidence": "CONFIRMED"}),
        )
        self.assertEqual([202, 201], self._ids(snapshot))

    def test_issue_without_ranking_sorts_after_ranked_ones_rather_than_failing(self):
        snapshot = self._ranked(
            (301, None),
            (302, {"publisherCount": 1, "articleCount": 1, "burstEvidence": "NOT_CONFIRMED"}),
        )
        self.assertEqual([302, 301], self._ids(snapshot))

    def test_market_stress_is_withheld_because_it_restates_the_interval(self):
        """A report of the price move cannot explain the price move.

        MDD, DOWN20 and UP20 are all stretches of the return curve, so an
        issue whose event *is* a market-wide move says nothing the reader
        cannot already see.  In the real 2020 drawdown this issue led on every
        size signal (78 publishers, the only confirmed burst) and displaced a
        genuine explanation from the three visible slots.
        """
        snapshot = self._ranked(
            (401, {"publisherCount": 500, "articleCount": 500, "burstEvidence": "CONFIRMED"}),
            (402, {"publisherCount": 3, "articleCount": 3, "burstEvidence": "NOT_CONFIRMED"}),
        )
        snapshot["issues"][0]["eventType"] = "MARKET_STRESS"
        self.assertEqual([402], self._ids(snapshot))

    def test_sentiment_only_catalyst_is_withheld_like_a_stress_report(self):
        """The market's own move, filed as a catalyst because it missed the stress gate.

        The prompt routes a move that fails the MARKET_STRESS threshold into
        MARKET_CATALYST, so "KOSPI tops 4520" and "Asian shares rally" arrive
        under that type with RISK_APPETITE as their only channel -- the value
        the extractor uses when it found no real economic path at all.  Of the
        2025-2026 catalysts published so far, fourteen looked like this.
        """
        snapshot = self._ranked(
            (501, {"publisherCount": 500, "articleCount": 500, "burstEvidence": "CONFIRMED"}),
            (502, {"publisherCount": 3, "articleCount": 3, "burstEvidence": "NOT_CONFIRMED"}),
        )
        snapshot["issues"][0]["eventType"] = "MARKET_CATALYST"
        snapshot["issues"][0]["macroVariables"] = ["RISK_APPETITE"]
        self.assertEqual([502], self._ids(snapshot))

    def test_a_catalyst_that_names_a_channel_is_kept_even_when_prices_are_in_the_title(self):
        # Tariffs, the won at 1,500, crude on an OPEC decision: real paths.
        snapshot = self._ranked(
            (511, {"publisherCount": 500, "articleCount": 500, "burstEvidence": "CONFIRMED"}),
            (512, {"publisherCount": 3, "articleCount": 3, "burstEvidence": "NOT_CONFIRMED"}),
        )
        snapshot["issues"][0]["eventType"] = "MARKET_CATALYST"
        snapshot["issues"][0]["macroVariables"] = ["TRADE", "RISK_APPETITE"]
        self.assertEqual([511, 512], self._ids(snapshot))

    def test_other_types_are_untouched_by_the_channel_rule(self):
        # MACRO_RELEASE with only RISK_APPETITE is still a released statistic.
        snapshot = self._ranked(
            (521, {"publisherCount": 5, "articleCount": 5, "burstEvidence": "NOT_CONFIRMED"}),
        )
        snapshot["issues"][0]["eventType"] = "MACRO_RELEASE"
        snapshot["issues"][0]["macroVariables"] = ["RISK_APPETITE"]
        self.assertEqual([521], self._ids(snapshot))

    def test_market_catalyst_is_kept_because_it_names_a_cause(self):
        snapshot = self._ranked(
            (411, {"publisherCount": 500, "articleCount": 500, "burstEvidence": "CONFIRMED"}),
            (412, {"publisherCount": 3, "articleCount": 3, "burstEvidence": "NOT_CONFIRMED"}),
        )
        snapshot["issues"][0]["eventType"] = "MARKET_CATALYST"
        self.assertEqual([411, 412], self._ids(snapshot))

    def test_query_returns_empty_array_when_no_issue_overlaps(self):
        interval = copy.deepcopy(self.interval)
        interval["startDate"] = "2021-01-01"
        interval["endDate"] = "2021-01-31"

        response = build_issue_response(
            self.snapshot, portfolio_id=1, result_id=1,
            expected_issue_data_version="gdelt-fixture-20200901.v1", interval=interval
        )

        self.assertEqual([], response["issues"])

    def test_query_rejects_unknown_interval_type(self):
        interval = copy.deepcopy(self.interval)
        interval["types"] = ["DAILY_MOVE"]

        with self.assertRaises(ContractError):
            build_issue_response(
                self.snapshot, portfolio_id=1, result_id=1,
                expected_issue_data_version="gdelt-fixture-20200901.v1", interval=interval
            )

    def test_query_rejects_a_snapshot_from_another_result_version(self):
        with self.assertRaises(IssueDataUnavailable):
            build_issue_response(
                self.snapshot, portfolio_id=1, result_id=1,
                expected_issue_data_version="gdelt-other.v1", interval=self.interval
            )

    def test_query_rejects_interval_math_that_breaks_the_contract(self):
        interval = copy.deepcopy(self.interval)
        interval["assets"][0]["ratio"] = 0.5
        with self.assertRaisesRegex(ContractError, "sum must equal 1"):
            build_issue_response(
                self.snapshot, portfolio_id=1, result_id=1,
                expected_issue_data_version="gdelt-fixture-20200901.v1", interval=interval
            )


if __name__ == "__main__":
    unittest.main()
