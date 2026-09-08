from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from classet_data.pipeline import run
from classet_data.storage import Store, write_json


class PipelineRunTests(unittest.TestCase):
    def news_result(self, output, version, **kwargs):
        return {"status": "PROCESSED", "candidateCount": 0, "publishedCount": 0, "issues": [],
                "snapshot": {"issueDataVersion": version, "generatedAt": "2026-07-31T00:00:00Z", "issues": []}}

    def test_finance_failure_does_not_discard_successful_news(self):
        with tempfile.TemporaryDirectory() as temp, patch("classet_data.pipeline.finance.collect", side_effect=RuntimeError("secret response body")), patch("classet_data.pipeline.news.collect", side_effect=self.news_result):
            root = Path(temp)
            result = run(root, "2026-07-30", "2026-07-31")
            self.assertEqual(result["status"], "PARTIAL")
            self.assertEqual(result["news"]["status"], "PROCESSED")
            self.assertEqual(Store(root).latest(), result)
            self.assertNotIn("secret response body", str(result))
            self.assertTrue((root / "runs" / result["runId"] / "issue-snapshot.json").exists())

    def test_replayed_collection_requires_matching_period_and_never_calls_finance(self):
        with tempfile.TemporaryDirectory() as temp, patch("classet_data.pipeline.finance.collect") as collector, patch("classet_data.pipeline.news.collect", side_effect=self.news_result):
            root = Path(temp)
            report = root / "finance-report.json"
            write_json(report, {"requestedPeriod": {"startDate": "2026-07-30", "endDate": "2026-07-31"},
                                "status": "unavailable", "records": [], "issues": [], "productionReady": True})
            result = run(root, "2026-07-30", "2026-07-31", finance_manifest=report)
            self.assertFalse(result["finance"]["productionReady"])
            collector.assert_not_called()
            wrong_period = run(root, "2026-07-29", "2026-07-31", finance_manifest=report)
            self.assertEqual(wrong_period["finance"]["status"], "FAILED")


if __name__ == "__main__":
    unittest.main()
