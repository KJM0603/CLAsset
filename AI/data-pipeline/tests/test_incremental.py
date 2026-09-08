import tempfile
import unittest
from pathlib import Path
from datetime import date, timedelta
from classet_data.incremental import tick, KRX_DATASETS


class IncrementalTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.args = dict(start="2025-09-01", end="2025-09-02", news_start="2025-09-01T00:00:00Z", news_end="2025-09-01T00:30:00Z")
        self.calls = []

    def runner(self, root, start, end, **kwargs):
        self.calls.append((start, end, kwargs))
        rows = [{"dataset": ds, "date": (date.fromisoformat(start) + timedelta(days=i)).isoformat()}
                for i in range((date.fromisoformat(end)-date.fromisoformat(start)).days+1) for ds in KRX_DATASETS]
        return {"runId": str(len(self.calls)), "finance": {"rawFiles": rows + [{"dataset": "ecos_call_rate"}],
                "productionReady": False, "issues": [{"code": "TOTAL_RETURN_DATA_INCOMPLETE"}]},
                "news": {"archive": kwargs["timestamp"] + ".gkg.csv.zip", "sha256": "abc",
                         "status": "PROCESSED" if kwargs["extract"] else "EXTRACTION_PENDING", "publishedCount": 0}}

    def test_resume_and_no_replay_after_complete(self):
        a = tick(self.root, **self.args, runner=self.runner)
        self.assertEqual(a["nextFinanceDateKst"], "2025-09-02")
        b = tick(self.root, **self.args, runner=self.runner)
        self.assertEqual(b["status"], "COMPLETE_PREVIEW")
        tick(self.root, **self.args, runner=self.runner)
        self.assertEqual(len(self.calls), 2)
        self.assertFalse(b["productionReady"])

    def test_failed_news_does_not_block_finance_or_skip_slot(self):
        def bad(*a, **kw):
            report = self.runner(*a, **kw)
            report["news"]["failures"] = [{"code": "FetchError"}]
            return report
        a = tick(self.root, **self.args, runner=bad, max_jobs=5)
        self.assertEqual(a["nextFinanceDateKst"], "2025-09-02")
        self.assertEqual(a["nextNewsTimestampUtc"], self.args["news_start"])
        tick(self.root, **self.args, runner=self.runner)
        self.assertEqual(self.calls[0][2]["timestamp"], self.calls[1][2]["timestamp"])

    def test_pending_extraction_is_not_publication(self):
        a = tick(self.root, **self.args, runner=self.runner, extract=False)
        self.assertEqual(a["status"], "EXTRACTION_PENDING")
        self.assertFalse(a["lastAttempt"]["newsProcessingComplete"])
        self.assertEqual(a["nextNewsTimestampUtc"], self.args["news_start"])
        b = tick(self.root, **self.args, runner=self.runner)
        self.assertEqual(b["nextNewsTimestampUtc"], "2025-09-01T00:15:00Z")

    def test_partial_finance_receipts_retry_same_date(self):
        def bad(*a, **kw):
            report = self.runner(*a, **kw)
            report["finance"]["rawFiles"].pop(0)
            return report
        a = tick(self.root, **self.args, runner=bad)
        self.assertEqual(a["nextFinanceDateKst"], self.args["start"])
        self.assertEqual(a["nextNewsTimestampUtc"], "2025-09-01T00:15:00Z")

    def test_lock_config_and_timestamp_validation(self):
        (self.root / "incremental.lock").write_text("locked")
        with self.assertRaisesRegex(RuntimeError, "ALREADY_LOCKED"):
            tick(self.root, **self.args, runner=self.runner)
        (self.root / "incremental.lock").unlink()
        tick(self.root, **self.args, runner=self.runner)
        with self.assertRaisesRegex(ValueError, "CONFIG_MISMATCH"):
            tick(self.root, **{**self.args, "end": "2025-09-03"}, runner=self.runner)
        for invalid in ["2025-09-01T00:01:00Z", "2025-09-01T00:00:00"]:
            with self.assertRaises(ValueError):
                tick(self.root, **{**self.args, "news_start": invalid}, runner=self.runner)

    def test_completed_news_disables_extraction_while_finance_catches_up(self):
        args = {**self.args, "end": "2025-09-03", "news_end": "2025-09-01T00:15:00Z"}
        tick(self.root, **args, runner=self.runner)
        tick(self.root, **args, runner=self.runner)
        self.assertFalse(self.calls[-1][2]["extract"])
        result = tick(self.root, **args, runner=self.runner)
        self.assertEqual(result["status"], "COMPLETE_PREVIEW")

    def test_cli_validation_and_dry_run_has_no_writes(self):
        from classet_data.incremental import main
        from contextlib import redirect_stdout, redirect_stderr
        from io import StringIO
        target = self.root / "not-created"
        argv = ["--root", str(target), "--start", "2025-09-01", "--end", "2025-09-02",
                "--news-start", "2025-09-01T00:00:00Z", "--news-end", "2025-09-01T00:30:00Z", "--dry-run"]
        with redirect_stdout(StringIO()) as output:
            self.assertEqual(main(argv), 0)
        self.assertIn('"remainingNewsArchives": 2', output.getvalue())
        self.assertFalse(target.exists())
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as caught:
            main(argv + ["--max-jobs", "0"])
        self.assertEqual(caught.exception.code, 2)

    def test_terminal_review_advances_without_claiming_publication(self):
        def reviewed(*a, **kw):
            report = self.runner(*a, **kw)
            report["news"].update(status="EXTRACTION_UNAVAILABLE", attemptedCount=1,
                failures=[{"code": "SEMANTIC_REVIEW_FAILED"}])
            return report
        result = tick(self.root, **self.args, runner=reviewed)
        self.assertEqual(result["nextNewsTimestampUtc"], "2025-09-01T00:15:00Z")
        self.assertEqual(result["lastAttempt"]["terminalReviewCount"], 1)
        self.assertEqual(result["lastAttempt"]["publishedCount"], 0)
        self.assertFalse(result["completeHistoricalCoverage"])

    def test_kst_interval_includes_entire_last_day(self):
        from classet_data.incremental import plan_for_interval
        result = plan_for_interval("2025-09-25", "2025-09-26")
        self.assertEqual(result["news_start"], "2025-09-24T15:00:00Z")
        self.assertEqual(result["news_end"], "2025-09-26T15:00:00Z")

    def test_source_gaps_persist_deduplicate_and_complete_with_gaps(self):
        args = {**self.args, "end": "2025-09-01", "news_end": "2025-09-01T00:15:00Z"}
        def gaps(*a, **kw):
            report = self.runner(*a, **kw)
            report["news"].update(status="EXTRACTION_UNAVAILABLE", attemptedCount=2,
                failures=[{"code": "PUBLICATION_TIMESTAMP_UNVERIFIED", "sourceId": "one"},
                          {"code": "ARTICLE_BODY_UNAVAILABLE", "sourceId": "two"}])
            return report
        result = tick(self.root, **args, runner=gaps)
        self.assertEqual(result["status"], "COMPLETE_WITH_GAPS")
        self.assertEqual(result["sourceGapCount"], 2)
        self.assertEqual(result["sourceGaps"][0]["sourceId"], "one")
        self.assertEqual(result["lastAttempt"]["retryFailureCount"], 0)
        self.assertFalse(result["completeHistoricalCoverage"])
        again = tick(self.root, **args, runner=gaps)
        self.assertEqual(again["sourceGapCount"], 2)
        self.assertEqual(len(self.calls), 1)

    def test_cached_title_rejection_is_terminal(self):
        def rejected(*a, **kw):
            report = self.runner(*a, **kw)
            report["news"].update(attemptedCount=1,
                failures=[{"code": "TITLE_REVIEW_FAILED", "sourceId": "title-one"}])
            return report
        result = tick(self.root, **self.args, runner=rejected)
        self.assertEqual(result["nextNewsTimestampUtc"], "2025-09-01T00:15:00Z")
        self.assertEqual(result["lastAttempt"]["terminalReviewCount"], 1)
        self.assertEqual(result["lastAttempt"]["retryFailureCount"], 0)
        self.assertEqual(result["lastAttempt"]["publishedCount"], 0)

    def test_exception_retains_checkpoint_and_releases_lock(self):
        def fail(*args, **kwargs):
            raise RuntimeError("sensitive message must not be stored")
        a = tick(self.root, **self.args, runner=fail)
        self.assertEqual(a["nextFinanceDateKst"], self.args["start"])
        self.assertEqual(a["lastErrorCode"], "RuntimeError")
        self.assertNotIn("sensitive", (self.root / "incremental-checkpoint.json").read_text())
        self.assertFalse((self.root / "incremental.lock").exists())


if __name__ == "__main__":
    unittest.main()
