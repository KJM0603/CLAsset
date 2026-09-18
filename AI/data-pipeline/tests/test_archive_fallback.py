import json
from datetime import datetime, timezone
import unittest
from unittest.mock import patch

from classet_data.archive_fallback import (
    ArchiveUnavailable,
    find_snapshot,
    find_snapshots,
    raw_snapshot_url,
    retrieval_record,
)
from classet_data.network import FetchError


AS_OF = datetime(2020, 6, 30, 23, 59, 59, tzinfo=timezone.utc)


def available(timestamp: str, url: str = "http://web.archive.org/web/{ts}/https://example.com/a") -> bytes:
    return json.dumps({
        "archived_snapshots": {
            "closest": {"available": True, "timestamp": timestamp, "url": url.format(ts=timestamp), "status": "200"}
        }
    }).encode()


class RawSnapshotUrlTests(unittest.TestCase):
    def test_id_modifier_is_added_so_the_capture_is_read_unmodified(self):
        # Without ``id_`` the archive injects a banner, and that injected markup
        # is what previously destroyed publication-time parsing.
        self.assertEqual(
            "http://web.archive.org/web/20200518103007id_/https://example.com/a",
            raw_snapshot_url("http://web.archive.org/web/20200518103007/https://example.com/a"),
        )

    def test_a_url_without_a_timestamp_segment_is_left_alone(self):
        self.assertEqual("https://example.com/a", raw_snapshot_url("https://example.com/a"))


class FindSnapshotTests(unittest.TestCase):
    def test_returns_capture_metadata_when_taken_before_the_bound(self):
        with patch("classet_data.archive_fallback.fetch", return_value=available("20200518103007")):
            snapshot = find_snapshot("https://example.com/a", not_after=AS_OF)
        self.assertEqual("2020-05-18T10:30:07Z", snapshot["capturedAt"])
        self.assertEqual("WEB_ARCHIVE", snapshot["archive"])
        self.assertIn("id_", snapshot["snapshotUrl"])

    def test_capture_after_the_bound_is_refused_as_future_information(self):
        # The availability API answers with the *closest* capture, which may be
        # later than asked.  Using it would feed a backtest text the market had
        # not seen, so the later capture is rejected rather than accepted.
        with patch("classet_data.archive_fallback.fetch", return_value=available("20210518103007")):
            with self.assertRaises(ArchiveUnavailable) as caught:
                find_snapshot("https://example.com/a", not_after=AS_OF)
        self.assertEqual("ARCHIVE_SNAPSHOT_AFTER_ANALYSIS_AS_OF", str(caught.exception))

    def test_capture_exactly_at_the_bound_is_accepted(self):
        with patch("classet_data.archive_fallback.fetch", return_value=available("20200630235959")):
            self.assertEqual("2020-06-30T23:59:59Z", find_snapshot("https://example.com/a", not_after=AS_OF)["capturedAt"])

    def test_a_naive_bound_is_rejected_rather_than_assumed_utc(self):
        with self.assertRaises(ValueError):
            find_snapshot("https://example.com/a", not_after=datetime(2020, 6, 30))

    def test_missing_snapshot_and_lookup_failure_are_distinct_codes(self):
        with patch("classet_data.archive_fallback.fetch", return_value=b'{"archived_snapshots": {}}'):
            with self.assertRaises(ArchiveUnavailable) as missing:
                find_snapshot("https://example.com/a", not_after=AS_OF)
        self.assertEqual("ARCHIVE_SNAPSHOT_MISSING", str(missing.exception))
        with patch("classet_data.archive_fallback.fetch", side_effect=FetchError("SOURCE_HTTP_503")):
            with self.assertRaises(ArchiveUnavailable) as failed:
                find_snapshot("https://example.com/a", not_after=AS_OF)
        self.assertEqual("ARCHIVE_LOOKUP_FAILED", str(failed.exception))

    def test_malformed_payload_does_not_escape_as_a_json_error(self):
        with patch("classet_data.archive_fallback.fetch", return_value=b"not json"):
            with self.assertRaises(ArchiveUnavailable):
                find_snapshot("https://example.com/a", not_after=AS_OF)


class FindSnapshotsTests(unittest.TestCase):
    def test_unusable_urls_are_dropped_and_the_rest_are_returned(self):
        def fake(query, **kwargs):
            return available("20200518103007") if "good" in query else b'{"archived_snapshots": {}}'

        with patch("classet_data.archive_fallback.fetch", side_effect=fake):
            found = find_snapshots(["https://good.example/a", "https://bad.example/b"], not_after=AS_OF)
        self.assertEqual(["https://good.example/a"], list(found))

    def test_empty_input_makes_no_requests(self):
        with patch("classet_data.archive_fallback.fetch", side_effect=AssertionError("must not fetch")):
            self.assertEqual({}, find_snapshots([], not_after=AS_OF))


class ModelInputTests(unittest.TestCase):
    def test_input_contract_refuses_a_source_carrying_retrieval(self):
        """Why ``collect`` strips ``retrieval`` before building the payload.

        The model input schema closes the source object, so leaving the
        disclosure on it fails every archived story with
        INPUT_CONTRACT_INVALID — which is exactly what the first archive run
        did before the field was stripped.
        """
        from classet_data.news_contract import validate_relevance_input

        source = {
            "sourceId": "SRC-1", "sourceType": "PRESS", "publisher": "example.com",
            "title": "t", "url": "https://example.com/a", "publishedAt": "2020-05-18T10:30:07Z",
            "language": "eng", "contentStatus": "AVAILABLE", "content": "body " * 100,
        }
        payload = {"clusterId": "c", "marketTimezone": "Asia/Seoul", "analysisMode": "CATALOG", "sources": [source]}
        self.assertEqual([], validate_relevance_input(payload))
        with_disclosure = {**payload, "sources": [{**source, "retrieval": {
            "method": "ARCHIVE_SNAPSHOT", "archive": "WEB_ARCHIVE",
            "snapshotUrl": "https://web.archive.org/web/20200518103007id_/https://example.com/a",
            "capturedAt": "2020-05-18T11:00:00Z"}}]}
        self.assertNotEqual([], validate_relevance_input(with_disclosure))


class RetrievalRecordTests(unittest.TestCase):
    def test_record_names_the_archive_snapshot_and_capture_instant(self):
        with patch("classet_data.archive_fallback.fetch", return_value=available("20200518103007")):
            record = retrieval_record(find_snapshot("https://example.com/a", not_after=AS_OF))
        self.assertEqual("ARCHIVE_SNAPSHOT", record["method"])
        self.assertEqual("WEB_ARCHIVE", record["archive"])
        self.assertEqual("2020-05-18T10:30:07Z", record["capturedAt"])
        self.assertEqual({"method", "archive", "snapshotUrl", "capturedAt"}, set(record))


if __name__ == "__main__":
    unittest.main()
