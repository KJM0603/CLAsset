from __future__ import annotations

from argparse import Namespace
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from classet_spark.gdelt_hdfs_ingest import ArchiveFetchError, ArchiveSpec, HdfsError, IngestError
from classet_spark.gdelt_ingest_range import (
    RANGE_LEDGER_SCHEMA_VERSION,
    build_parser,
    day_namespace,
    iter_days,
    manifest_exists,
    run_range,
)


def range_namespace(folder: str, **overrides) -> Namespace:
    values = dict(
        start="2024-11-25", end="2024-11-28", ledger_dir=str(Path(folder) / "ledger"), max_days=None, continue_on_error=False,
        cache_dir=str(Path(folder) / "cache"), hdfs_root="/classet/gdelt/pilot/raw", streams=["english", "translingual"],
        base_url="https://example.test", hdfs_command="hdfs", retries=2, timeout_seconds=5, pause_seconds=0,
        download_workers=4, masterfilelist=None, allow_missing_slots=False, download_only=False, dry_run=False,
    )
    values.update(overrides)
    return Namespace(**values)


def existing_runner(existing_days: set[str]):
    calls = []

    def runner(command, *, check, text, capture_output):
        calls.append(command)
        target = command[-1]
        exists = any(f"date={day}/ingest-manifest.json" in target for day in existing_days)
        return subprocess.CompletedProcess(command, 0 if exists else 1)

    runner.calls = calls  # type: ignore[attr-defined]
    return runner


class FakeIngest:
    """Stand-in for run_ingest that writes a day ledger and can fail on chosen days."""

    def __init__(self, failures: dict[str, BaseException] | None = None):
        self.failures = failures or {}
        self.calls: list[Namespace] = []
        self.masterfilelists = []

    def __call__(self, args: Namespace, *, masterfilelist=None):
        self.calls.append(args)
        self.masterfilelists.append(masterfilelist)
        day_dir = Path(args.cache_dir) / f"date={args.date}"
        day_dir.mkdir(parents=True, exist_ok=True)
        ledger = day_dir / "ingest-ledger.json"
        if args.date in self.failures:
            ledger.write_text(json.dumps({
                "outcome": "ABORTED", "archiveCount": 3, "slotStatusCounts": {"DOWNLOADED": 3, "FETCH_FAILED": 1},
                "slots": [{"size_bytes": 100}, {"size_bytes": 100}, {"size_bytes": 100}, {"size_bytes": None}],
            }), encoding="utf-8")
            raise self.failures[args.date]
        if args.dry_run:
            return {"status": "DRY_RUN", "archiveCount": 192}
        ledger.write_text(json.dumps({
            "outcome": "COMPLETE", "archiveCount": 192, "slotStatusCounts": {"DOWNLOADED": 190, "CACHED": 2},
            "slots": [{"size_bytes": 10} for _ in range(192)],
        }), encoding="utf-8")
        return {
            "status": "DOWNLOADED" if args.download_only else "PUBLISHED_TO_HDFS",
            "archiveCount": 192,
            "slotStatusCounts": {"DOWNLOADED": 190, "CACHED": 2, "SOURCE_MISSING": 0, "LISTED_MISSING": 0, "FETCH_FAILED": 0},
            "durationsSeconds": {"downloadAndVerify": 12.5, "hdfsUpload": None if args.download_only else 2.0},
            "manifest": str(day_dir / "ingest-manifest.json"),
            "ledger": str(ledger),
        }


class TickingClock:
    def __init__(self):
        self.now = datetime(2026, 9, 15, 0, 0, tzinfo=timezone.utc)

    def __call__(self):
        self.now += timedelta(seconds=1)
        return self.now


def fetch_error(day: str) -> ArchiveFetchError:
    spec = ArchiveSpec("english", f"{day}T00:00:00Z", "x.gkg.csv.zip", "https://example.test/x.gkg.csv.zip")
    return ArchiveFetchError(spec, http_status=503, attempts=2, error_type="HTTPError")


class RangeHelpersTests(unittest.TestCase):
    def test_iter_days_is_inclusive_and_rejects_reversed_range(self):
        self.assertEqual([d.isoformat() for d in iter_days(date(2024, 11, 25), date(2024, 11, 27))], ["2024-11-25", "2024-11-26", "2024-11-27"])
        self.assertEqual(iter_days(date(2024, 11, 25), date(2024, 11, 25)), [date(2024, 11, 25)])
        with self.assertRaises(ValueError):
            iter_days(date(2024, 11, 26), date(2024, 11, 25))

    def test_day_namespace_carries_every_job0_argument(self):
        args = range_namespace("/tmp/x", masterfilelist=["/tmp/list.txt"], allow_missing_slots=True)
        day_args = day_namespace(args, date(2024, 11, 26))
        self.assertEqual(day_args.date, "2024-11-26")
        self.assertEqual(day_args.masterfilelist, ["/tmp/list.txt"])
        self.assertTrue(day_args.allow_missing_slots)
        for key in ("cache_dir", "hdfs_root", "streams", "base_url", "hdfs_command", "retries", "timeout_seconds", "pause_seconds", "download_workers", "download_only", "dry_run"):
            self.assertEqual(getattr(day_args, key), getattr(args, key), key)

    def test_manifest_exists_uses_hdfs_test_and_rejects_unexpected_codes(self):
        runner = existing_runner({"2024-11-25"})
        self.assertTrue(manifest_exists("/classet/gdelt/pilot/raw/", date(2024, 11, 25), hdfs_command="hdfs", runner=runner))
        self.assertFalse(manifest_exists("/classet/gdelt/pilot/raw", date(2024, 11, 26), hdfs_command="hdfs", runner=runner))
        self.assertEqual(runner.calls[0], ["hdfs", "dfs", "-test", "-e", "/classet/gdelt/pilot/raw/date=2024-11-25/ingest-manifest.json"])
        with self.assertRaises(HdfsError):
            manifest_exists("/classet/gdelt/pilot/raw", date(2024, 11, 26), hdfs_command="hdfs", runner=lambda command, **_k: subprocess.CompletedProcess(command, 255))

    def test_parser_exposes_range_and_job0_flags(self):
        args = build_parser().parse_args([
            "--start", "2024-11-25", "--end", "2024-12-08", "--ledger-dir", "/var/tmp/ledger", "--cache-dir", "/var/tmp/cache",
            "--hdfs-root", "/classet/gdelt/pilot/raw", "--max-days", "3", "--continue-on-error", "--allow-missing-slots",
            "--masterfilelist", "https://example.test/masterfilelist.txt",
        ])
        self.assertEqual((args.start, args.end, args.max_days), ("2024-11-25", "2024-12-08", 3))
        self.assertTrue(args.continue_on_error)
        self.assertTrue(args.allow_missing_slots)
        self.assertEqual(args.hdfs_root, "/classet/gdelt/pilot/raw")
        self.assertEqual(args.download_workers, 4)


class RunRangeTests(unittest.TestCase):
    def read_ledger(self, folder: str) -> dict:
        return json.loads((Path(folder) / "ledger" / "range-ledger.json").read_text(encoding="utf-8"))

    def test_skips_existing_days_and_records_statuses(self):
        ingest = FakeIngest()
        with tempfile.TemporaryDirectory() as folder:
            args = range_namespace(folder)
            document = run_range(args, ingest=ingest, runner=existing_runner({"2024-11-25", "2024-11-27"}), clock=TickingClock())
            on_disk = self.read_ledger(folder)
        self.assertEqual(on_disk, document)
        self.assertEqual(document["schemaVersion"], RANGE_LEDGER_SCHEMA_VERSION)
        self.assertEqual(document["requestedRange"], {"start": "2024-11-25", "end": "2024-11-28", "timezone": "Asia/Seoul", "dayCount": 4})
        self.assertEqual([d["date"] for d in document["days"]], ["2024-11-25", "2024-11-26", "2024-11-27", "2024-11-28"])
        self.assertEqual([d["status"] for d in document["days"]], ["SKIPPED_EXISTING", "PUBLISHED_TO_HDFS", "SKIPPED_EXISTING", "PUBLISHED_TO_HDFS"])
        self.assertEqual([a.date for a in ingest.calls], ["2024-11-26", "2024-11-28"])
        self.assertIsNone(document["nextDate"])
        self.assertFalse(document["stopped"])
        self.assertEqual(document["exitCode"], 0)
        self.assertIsNotNone(document["completedAt"])
        published = document["days"][1]
        self.assertEqual(published["archiveCount"], 192)
        self.assertEqual(published["bytes"], 1920)
        self.assertEqual(published["slotStatusCounts"]["CACHED"], 2)
        self.assertEqual(published["durationsSeconds"], {"downloadAndVerify": 12.5, "hdfsUpload": 2.0})
        self.assertTrue(published["ledgerPath"].endswith("ingest-ledger.json"))
        self.assertTrue(published["startedAt"].endswith("Z") and published["completedAt"] > published["startedAt"])
        self.assertIsNone(published["error"])
        self.assertEqual(document["totals"]["dayStatusCounts"], {"SKIPPED_EXISTING": 2, "PUBLISHED_TO_HDFS": 2})
        self.assertEqual(document["totals"]["archiveCount"], 384)
        self.assertEqual(document["totals"]["bytes"], 3840)
        self.assertEqual(document["totals"]["durationsSeconds"], {"downloadAndVerify": 25.0, "hdfsUpload": 4.0})

    def test_stops_at_first_failure_by_default_with_bounded_error(self):
        ingest = FakeIngest(failures={"2024-11-26": fetch_error("2024-11-26")})
        with tempfile.TemporaryDirectory() as folder:
            document = run_range(range_namespace(folder), ingest=ingest, runner=existing_runner(set()), clock=TickingClock())
        self.assertEqual([d["status"] for d in document["days"]], ["PUBLISHED_TO_HDFS", "FAILED"])
        self.assertEqual([a.date for a in ingest.calls], ["2024-11-25", "2024-11-26"])
        failed = document["days"][1]
        self.assertEqual(failed["error"], {"code": "FETCH_FAILED", "errorType": "ArchiveFetchError", "httpStatus": 503})
        self.assertEqual(failed["bytes"], 300)
        self.assertEqual(failed["slotStatusCounts"], {"DOWNLOADED": 3, "FETCH_FAILED": 1})
        self.assertEqual(failed["archiveCount"], 3)
        self.assertTrue(document["stopped"])
        self.assertEqual(document["stopReason"], "FAILED_DAY")
        self.assertEqual(document["nextDate"], "2024-11-26")
        self.assertEqual(document["exitCode"], 1)
        self.assertEqual(document["failedDays"], 1)

    def test_continue_on_error_records_failure_and_keeps_going(self):
        ingest = FakeIngest(failures={"2024-11-26": HdfsError("HDFS command failed: hdfs dfs -mv secret-path-detail")})
        with tempfile.TemporaryDirectory() as folder:
            document = run_range(range_namespace(folder, continue_on_error=True), ingest=ingest, runner=existing_runner(set()), clock=TickingClock())
        self.assertEqual([d["status"] for d in document["days"]], ["PUBLISHED_TO_HDFS", "FAILED", "PUBLISHED_TO_HDFS", "PUBLISHED_TO_HDFS"])
        self.assertEqual(document["days"][1]["error"], {"code": "HDFS_FAILED", "errorType": "HdfsError", "httpStatus": None})
        self.assertNotIn("secret-path-detail", json.dumps(document))
        self.assertFalse(document["stopped"])
        self.assertEqual(document["nextDate"], "2024-11-26")
        self.assertEqual(document["exitCode"], 1)

    def test_hdfs_check_failure_is_recorded_as_failed_day(self):
        def runner(command, **_kwargs):
            return subprocess.CompletedProcess(command, 255)

        ingest = FakeIngest()
        with tempfile.TemporaryDirectory() as folder:
            document = run_range(range_namespace(folder), ingest=ingest, runner=runner, clock=TickingClock())
        self.assertEqual([d["status"] for d in document["days"]], ["FAILED"])
        self.assertEqual(document["days"][0]["error"]["code"], "HDFS_FAILED")
        self.assertEqual(ingest.calls, [])
        self.assertEqual(document["nextDate"], "2024-11-25")

    def test_ledger_is_written_after_every_day(self):
        snapshots = []

        class SnapshottingIngest(FakeIngest):
            def __call__(self, args, *, masterfilelist=None):
                snapshots.append(json.loads(ledger_path.read_text(encoding="utf-8")))
                return super().__call__(args, masterfilelist=masterfilelist)

        with tempfile.TemporaryDirectory() as folder:
            ledger_path = Path(folder) / "ledger" / "range-ledger.json"
            run_range(range_namespace(folder, end="2024-11-27"), ingest=SnapshottingIngest(), runner=existing_runner(set()), clock=TickingClock())
        self.assertEqual([len(s["days"]) for s in snapshots], [0, 1, 2])
        self.assertEqual(snapshots[1]["nextDate"], "2024-11-26")
        self.assertEqual(snapshots[2]["nextDate"], "2024-11-27")
        self.assertIsNone(snapshots[2]["completedAt"])

    def test_max_days_caps_attempted_days_excluding_skipped(self):
        ingest = FakeIngest()
        with tempfile.TemporaryDirectory() as folder:
            document = run_range(range_namespace(folder, max_days=2), ingest=ingest, runner=existing_runner({"2024-11-25"}), clock=TickingClock())
        self.assertEqual([d["status"] for d in document["days"]], ["SKIPPED_EXISTING", "PUBLISHED_TO_HDFS", "PUBLISHED_TO_HDFS"])
        self.assertEqual([a.date for a in ingest.calls], ["2024-11-26", "2024-11-27"])
        self.assertTrue(document["stopped"])
        self.assertEqual(document["stopReason"], "MAX_DAYS_REACHED")
        self.assertEqual(document["nextDate"], "2024-11-28")
        self.assertEqual(document["exitCode"], 0)

    def test_download_only_and_dry_run_skip_hdfs_check(self):
        for mode in ("download_only", "dry_run"):
            with self.subTest(mode=mode):
                ingest = FakeIngest()
                runner = existing_runner({"2024-11-25"})
                with tempfile.TemporaryDirectory() as folder:
                    document = run_range(range_namespace(folder, end="2024-11-26", **{mode: True}), ingest=ingest, runner=runner, clock=TickingClock())
                self.assertEqual(runner.calls, [])
                self.assertEqual([a.date for a in ingest.calls], ["2024-11-25", "2024-11-26"])
                expected = "DOWNLOADED" if mode == "download_only" else "DRY_RUN"
                self.assertEqual([d["status"] for d in document["days"]], [expected, expected])
                self.assertEqual(document["mode"], "download-only" if mode == "download_only" else "dry-run")
                self.assertIsNone(document["nextDate"])

    def test_masterfilelist_is_loaded_once_and_shared(self):
        loads = []
        entries = {"20241124150000.gkg.csv.zip": object()}

        def loader(sources, *, timeout_seconds):
            loads.append((list(sources), timeout_seconds))
            return entries

        ingest = FakeIngest()
        with tempfile.TemporaryDirectory() as folder:
            args = range_namespace(folder, end="2024-11-27", masterfilelist=["https://example.test/masterfilelist.txt"], allow_missing_slots=True)
            run_range(args, ingest=ingest, runner=existing_runner(set()), masterfilelist_loader=loader, clock=TickingClock())
        self.assertEqual(loads, [(["https://example.test/masterfilelist.txt"], 5)])
        self.assertEqual(len(ingest.calls), 3)
        self.assertTrue(all(item is entries for item in ingest.masterfilelists))
        self.assertTrue(all(a.allow_missing_slots for a in ingest.calls))

    def test_unexpected_exception_is_recorded_without_message_body(self):
        ingest = FakeIngest(failures={"2024-11-25": ValueError("very detailed message"), "2024-11-26": RuntimeError("boom")})
        with tempfile.TemporaryDirectory() as folder:
            document = run_range(range_namespace(folder, end="2024-11-26", continue_on_error=True), ingest=ingest, runner=existing_runner(set()), clock=TickingClock())
        self.assertEqual(document["days"][0]["error"], {"code": "INVALID_ARGUMENT", "errorType": "ValueError", "httpStatus": None})
        self.assertEqual(document["days"][1]["error"], {"code": "UNEXPECTED_ERROR", "errorType": "RuntimeError", "httpStatus": None})
        self.assertNotIn("very detailed message", json.dumps(document))
        self.assertIsInstance(IngestError("x"), RuntimeError)


if __name__ == "__main__":
    unittest.main()
