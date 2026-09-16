from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

from classet_data.pipeline import run
from classet_data.storage import Store, write_json
from classet_data.news import GMSModelMismatch
from classet_news.settings import DEFAULT_GMS_MODEL
from classet_data.__main__ import main as integrated_main


class PipelineRunTests(unittest.TestCase):
    def setUp(self):
        settings = patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model=DEFAULT_GMS_MODEL))
        settings.start()
        self.addCleanup(settings.stop)

    def test_model_mismatch_stops_before_finance_intake_and_news(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="wrong-model")), \
             patch("classet_data.pipeline.finance.collect") as financial, \
             patch("classet_data.pipeline.create_candidates") as intake, \
             patch("classet_data.pipeline.news.collect") as direct, \
             patch("classet_data.pipeline.news.collect_historical") as historical:
            for export in (None, Path(temp) / "spark-export"):
                with self.subTest(export=export), self.assertRaises(GMSModelMismatch):
                    run(Path(temp), "2026-07-30", "2026-07-31", spark_intake_export=export)
            financial.assert_not_called()
            intake.assert_not_called()
            direct.assert_not_called()
            historical.assert_not_called()

    def test_late_model_mismatch_is_recorded_and_reraised(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch("classet_data.pipeline.finance.collect", return_value={"records": [], "productionReady": False}), \
             patch("classet_data.pipeline.news.collect", side_effect=GMSModelMismatch("GMS_MODEL_MISMATCH")):
            root = Path(temp)
            with self.assertRaises(GMSModelMismatch):
                run(root, "2026-07-30", "2026-07-31")
            result = Store(root).latest()
            self.assertEqual("FAILED", result["status"])
            self.assertEqual("GMS_MODEL_MISMATCH", result["errors"][-1]["code"])

    def test_collect_only_does_not_require_gms_settings(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch("classet_data.news.GMSSettings", side_effect=AssertionError("must not load")), \
             patch("classet_data.pipeline.finance.collect", return_value={"records": [], "productionReady": False}), \
             patch("classet_data.pipeline.news.collect", side_effect=self.news_result):
            run(Path(temp), "2026-07-30", "2026-07-31", extract=False)

    def test_integrated_cli_model_mismatch_returns_nonzero_before_collection(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch("classet_data.news.GMSSettings", return_value=SimpleNamespace(model="wrong-model")), \
             patch("classet_data.pipeline.finance.collect") as financial, \
             patch("classet_data.pipeline.news.collect") as direct, \
             patch("sys.argv", ["classet_data", "--output", temp, "run", "--start-date", "2026-07-30", "--end-date", "2026-07-31", "--gms-campaign-dir", str(Path(temp) / "campaign")]), \
             patch("sys.stderr"):
            with self.assertRaises(SystemExit) as caught:
                integrated_main()
            self.assertEqual(2, caught.exception.code)
            financial.assert_not_called()
            direct.assert_not_called()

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

    def test_spark_export_is_consumed_by_the_python_extractor_not_gdelt(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch("classet_data.pipeline.finance.collect") as finance_collector, \
             patch("classet_data.pipeline.create_candidates", return_value={"selectedCount": 2, "intakeManifestSha256": "a" * 64, "path": str(Path(temp) / "intake")}) as intake_creator, \
             patch("classet_data.pipeline.news.collect_historical", side_effect=self.news_result) as historical_collector, \
             patch("classet_data.pipeline.news.collect") as gdelt_collector:
            root = Path(temp)
            finance_collector.return_value = {"records": [], "productionReady": False}
            spark_export = root / "spark-export"
            result = run(root, "2026-07-30", "2026-07-31", spark_intake_export=spark_export, article_limit=4, spark_per_day_cap=2)

        gdelt_collector.assert_not_called()
        intake_creator.assert_called_once()
        self.assertEqual(spark_export, intake_creator.call_args.args[0])
        self.assertEqual(2, intake_creator.call_args.kwargs["per_day_cap"])
        historical_collector.assert_called_once()
        self.assertEqual("CATALOG", historical_collector.call_args.kwargs["analysis_mode"])
        self.assertEqual(8, historical_collector.call_args.kwargs["budget"].max_calls)
        self.assertIsNotNone(historical_collector.call_args.kwargs["budget"].checkpoint_path)
        self.assertEqual(2, historical_collector.call_args.kwargs["per_day_cap"])
        self.assertEqual(20, historical_collector.call_args.kwargs["story_cap"])
        self.assertEqual("SPARK_INTAKE", result["news"]["candidateIntake"]["source"])
        self.assertEqual(2, result["news"]["candidateIntake"]["selectedCount"])

    def test_spark_export_and_direct_gdelt_timestamp_cannot_be_combined(self):
        with tempfile.TemporaryDirectory() as temp, patch("classet_data.pipeline.finance.collect", return_value={"records": [], "productionReady": False}):
            result = run(Path(temp), "2026-07-30", "2026-07-31", timestamp="20260731000000", spark_intake_export=Path(temp) / "spark-export")

        self.assertEqual("FAILED", result["news"]["status"])
        self.assertEqual("ValueError", result["errors"][-1]["code"])


if __name__ == "__main__":
    unittest.main()
