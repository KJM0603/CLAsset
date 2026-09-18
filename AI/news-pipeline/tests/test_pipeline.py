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
