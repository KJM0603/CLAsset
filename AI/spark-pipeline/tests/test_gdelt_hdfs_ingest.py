from __future__ import annotations

from datetime import date
from io import BytesIO
import json
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import unittest
from argparse import Namespace
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from zipfile import ZipFile

from classet_spark.gdelt_hdfs_ingest import (
    ArchiveFetchError,
    ArchiveMissingError,
    ArchiveSpec,
    DownloadResult,
    DownloadedArchive,
    IngestError,
    MasterEntry,
    archive_specs,
    build_parser,
    download_archive,
    download_archives,
    kst_utc_window,
    load_masterfilelists,
    parse_masterfilelist,
    run_ingest,
    stage_to_hdfs,
    write_manifest,
)


def zip_payload() -> bytes:
    result = BytesIO()
    with ZipFile(result, "w") as archive:
        archive.writestr("sample.csv", "a\tb\n")
    return result.getvalue()


class Response:
    def __init__(self, payload: bytes):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *unused):
        return False

    def read(self) -> bytes:
        return self.payload


def http_error(url: str, status: int) -> HTTPError:
    return HTTPError(url, status, "status", hdrs=None, fp=None)


def spec_for(index: int, stream: str = "english") -> ArchiveSpec:
    suffix = ".gkg.csv.zip" if stream == "english" else ".translation.gkg.csv.zip"
    return ArchiveSpec(stream, f"2024-12-02T15:{index:02d}:00Z", f"2024120215{index:02d}00{suffix}", f"https://example.test/{index}{suffix}")


def ingest_namespace(folder: str, **overrides) -> Namespace:
    values = dict(
        date="2024-12-03", streams=["english"], base_url="https://example.test",
        hdfs_root="/classet/gdelt/raw", cache_dir=folder, retries=1, timeout_seconds=3,
        pause_seconds=0, download_workers=2, download_only=True, dry_run=False, hdfs_command="hdfs",
        masterfilelist=None, allow_missing_slots=False,
    )
    values.update(overrides)
    return Namespace(**values)


class GdeltHdfsIngestTests(unittest.TestCase):
    def test_kst_day_is_exact_24_hour_utc_window(self):
        start, end = kst_utc_window(date(2024, 12, 3))
        self.assertEqual(start.isoformat(), "2024-12-02T15:00:00+00:00")
        self.assertEqual(end.isoformat(), "2024-12-03T15:00:00+00:00")

    def test_complete_day_has_192_https_gkg_archives(self):
        specs = archive_specs(date(2024, 12, 3), streams=["english", "translingual"])
        self.assertEqual(len(specs), 192)
        self.assertEqual(specs[0].filename, "20241202150000.gkg.csv.zip")
        self.assertEqual(specs[1].filename, "20241202150000.translation.gkg.csv.zip")
        self.assertEqual(specs[-1].filename, "20241203144500.translation.gkg.csv.zip")
        self.assertTrue(all(item.url.startswith("https://") for item in specs))

    def test_download_validates_zip_and_reuses_verified_cache(self):
        spec = ArchiveSpec("english", "2024-12-02T15:00:00Z", "20241202150000.gkg.csv.zip", "https://example.test/archive.zip")
        calls = []
        with tempfile.TemporaryDirectory() as folder:
            def opener(request, *, timeout):
                calls.append((request.full_url, timeout))
                return Response(zip_payload())

            first = download_archive(spec, Path(folder), retries=1, timeout_seconds=3, pause_seconds=0, opener=opener)
            second = download_archive(spec, Path(folder), retries=1, timeout_seconds=3, pause_seconds=0, opener=opener)
        self.assertEqual(first.sha256, second.sha256)
        self.assertEqual(calls, [("https://example.test/archive.zip", 3)])
        self.assertFalse(first.cached)
        self.assertTrue(second.cached)
        self.assertEqual(first.md5, second.md5)

    def test_downloads_are_bounded_parallel_and_keep_spec_order(self):
        specs = [
            ArchiveSpec("english", f"2024-12-02T15:{index:02d}:00Z", f"archive-{index}.zip", f"https://example.test/{index}.zip")
            for index in range(6)
        ]
        active, peak = 0, 0
        lock = threading.Lock()

        def downloader(spec, cache_dir, **_kwargs):
            nonlocal active, peak
            with lock:
                active += 1
                peak = max(peak, active)
            time.sleep(0.02)
            with lock:
                active -= 1
            return DownloadedArchive(spec.stream, spec.observed_at, spec.filename, spec.url, spec.filename, 1, str(cache_dir / spec.filename))

        with tempfile.TemporaryDirectory() as folder:
            result = download_archives(specs, Path(folder), retries=1, timeout_seconds=3, pause_seconds=0, workers=3, downloader=downloader)

        self.assertIsInstance(result, DownloadResult)
        self.assertEqual([spec.filename for spec in specs], [item.filename for item in result.archives])
        self.assertEqual([spec.filename for spec in specs], [item.filename for item in result.slots])
        self.assertEqual({"DOWNLOADED"}, {slot.status for slot in result.slots})
        self.assertTrue(result.is_complete(len(specs)))
        self.assertGreater(peak, 1)
        self.assertLessEqual(peak, 3)

    def test_hdfs_upload_stages_before_single_publish_rename(self):
        spec = ArchiveSpec("english", "2024-12-02T15:00:00Z", "20241202150000.gkg.csv.zip", "https://example.test/archive.zip")
        calls = []
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            downloaded = download_archive(spec, root, retries=1, timeout_seconds=3, pause_seconds=0, opener=lambda *_args, **_kwargs: Response(zip_payload()))
            manifest = write_manifest(root / "ingest-manifest.json", day=date(2024, 12, 3), hdfs_destination="/classet/gdelt/raw/date=2024-12-03", archives=[downloaded])

            def runner(command, *, check, text, capture_output):
                calls.append(command)
                return subprocess.CompletedProcess(command, 1 if "-test" in command else 0)

            stage_to_hdfs([downloaded], manifest, hdfs_destination="/classet/gdelt/raw/date=2024-12-03", runner=runner)
        self.assertEqual(calls[0], ["hdfs", "dfs", "-test", "-e", "/classet/gdelt/raw/date=2024-12-03"])
        self.assertIn("-mkdir", calls[1])
        self.assertIn("-put", calls[2])
        self.assertIn(downloaded.local_path, calls[2])
        self.assertIn(str(manifest), calls[2])
        self.assertEqual(calls[2][-1], calls[1][-1])
        self.assertIn("-mv", calls[3])
        self.assertTrue(calls[3][-2].startswith("/classet/gdelt/raw/date=2024-12-03.staging-"))
        self.assertEqual(calls[3][-1], "/classet/gdelt/raw/date=2024-12-03")

    def test_hdfs_inspection_failure_does_not_start_staging_upload(self):
        def runner(command, *, check, text, capture_output):
            return subprocess.CompletedProcess(command, 2)

        with self.assertRaisesRegex(IngestError, "could not inspect HDFS destination"):
            stage_to_hdfs([], Path("manifest.json"), hdfs_destination="/classet/gdelt/raw/date=2024-12-03", runner=runner)

    def test_ingest_reports_download_and_hdfs_durations(self):
        with tempfile.TemporaryDirectory() as folder:
            arguments = Namespace(
                date="2024-12-03", streams=["english", "translingual"], base_url="https://example.test",
                hdfs_root="/classet/gdelt/raw", cache_dir=folder, retries=1, timeout_seconds=3,
                pause_seconds=0, download_workers=4, download_only=False, dry_run=False, hdfs_command="hdfs",
            )
            with patch("classet_spark.gdelt_hdfs_ingest.download_archives", return_value=DownloadResult([], [])), \
                 patch("classet_spark.gdelt_hdfs_ingest.write_manifest", return_value=Path(folder) / "ingest-manifest.json"), \
                 patch("classet_spark.gdelt_hdfs_ingest.stage_to_hdfs"):
                result = run_ingest(arguments)

        self.assertEqual("PUBLISHED_TO_HDFS", result["status"])
        self.assertEqual(4, result["downloadWorkers"])
        self.assertGreaterEqual(result["durationsSeconds"]["downloadAndVerify"], 0)
        self.assertGreaterEqual(result["durationsSeconds"]["hdfsUpload"], 0)


class DownloadErrorClassificationTests(unittest.TestCase):
    def test_http_404_raises_missing_error_without_retry(self):
        spec = spec_for(0)
        sleeps, calls = [], []

        def opener(request, *, timeout):
            calls.append(request.full_url)
            raise http_error(request.full_url, 404)

        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(ArchiveMissingError) as caught:
                download_archive(spec, Path(folder), retries=4, timeout_seconds=3, pause_seconds=1, opener=opener, sleeper=sleeps.append)
        error = caught.exception
        self.assertIsInstance(error, IngestError)
        self.assertEqual(error.code, "SOURCE_MISSING")
        self.assertEqual(error.http_status, 404)
        self.assertEqual(error.attempts, 1)
        self.assertEqual(error.error_type, "HTTPError")
        self.assertIs(error.spec, spec)
        self.assertEqual(calls, [spec.url])
        self.assertEqual(sleeps, [])
        self.assertIn(spec.url, str(error))
        self.assertIn("SOURCE_MISSING", str(error))

    def test_http_410_is_also_source_missing(self):
        spec = spec_for(0)
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(ArchiveMissingError) as caught:
                download_archive(spec, Path(folder), retries=2, timeout_seconds=3, pause_seconds=0, opener=lambda request, *, timeout: (_ for _ in ()).throw(http_error(request.full_url, 410)))
        self.assertEqual(caught.exception.http_status, 410)

    def test_http_503_is_retried_then_raises_fetch_error(self):
        spec = spec_for(1)
        sleeps, calls = [], []

        def opener(request, *, timeout):
            calls.append(request.full_url)
            raise http_error(request.full_url, 503)

        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(ArchiveFetchError) as caught:
                download_archive(spec, Path(folder), retries=3, timeout_seconds=3, pause_seconds=0.5, opener=opener, sleeper=sleeps.append)
        error = caught.exception
        self.assertEqual(error.code, "FETCH_FAILED")
        self.assertEqual(error.http_status, 503)
        self.assertEqual(error.attempts, 3)
        self.assertEqual(error.error_type, "HTTPError")
        self.assertEqual(len(calls), 3)
        self.assertEqual(sleeps, [0.5, 1.0])
        self.assertNotIsInstance(error, ArchiveMissingError)

    def test_url_error_has_no_http_status(self):
        spec = spec_for(2)

        def opener(request, *, timeout):
            raise URLError("connection refused by the fake network")

        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(ArchiveFetchError) as caught:
                download_archive(spec, Path(folder), retries=2, timeout_seconds=3, pause_seconds=0, opener=opener, sleeper=lambda _seconds: None)
        error = caught.exception
        self.assertIsNone(error.http_status)
        self.assertEqual(error.attempts, 2)
        self.assertEqual(error.error_type, "URLError")
        self.assertNotIn("connection refused", str(error))

    def test_corrupt_payload_is_a_fetch_failure(self):
        spec = spec_for(3)
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(ArchiveFetchError) as caught:
                download_archive(spec, Path(folder), retries=1, timeout_seconds=3, pause_seconds=0, opener=lambda *_a, **_k: Response(b"not a zip"))
        self.assertEqual(caught.exception.error_type, "IngestError")
        self.assertIsNone(caught.exception.http_status)


class MasterFileListTests(unittest.TestCase):
    SAMPLE = (
        "3146420 3e13773ee004266f509b9f698317e82f http://data.gdeltproject.org/gdeltv2/20241124000000.gkg.csv.zip\n"
        "123 abc http://data.gdeltproject.org/gdeltv2/20241124000000.export.CSV.zip\n"
        "malformed line\n"
        "\n"
        "999 0000000000000000000000000000000f http://data.gdeltproject.org/gdeltv2/20241124000000.translation.gkg.csv.zip\n"
        "notanumber ffff http://data.gdeltproject.org/gdeltv2/20241124001500.gkg.csv.zip\n"
    )

    def test_parse_keeps_only_gkg_zip_entries(self):
        entries = parse_masterfilelist(self.SAMPLE)
        self.assertEqual(
            set(entries),
            {"20241124000000.gkg.csv.zip", "20241124000000.translation.gkg.csv.zip"},
        )
        self.assertEqual(
            entries["20241124000000.gkg.csv.zip"],
            MasterEntry(3146420, "3e13773ee004266f509b9f698317e82f", "http://data.gdeltproject.org/gdeltv2/20241124000000.gkg.csv.zip"),
        )
        self.assertEqual(entries["20241124000000.translation.gkg.csv.zip"].size_bytes, 999)

    def test_load_merges_local_file_and_streamed_url(self):
        class StreamingResponse(Response):
            def __iter__(self):
                return iter(BytesIO(self.payload))

        requested = []

        def opener(request, *, timeout):
            requested.append((request.full_url, timeout))
            return StreamingResponse(b"5 aaaa http://data.gdeltproject.org/gdeltv2/20241125000000.translation.gkg.csv.zip\n")

        with tempfile.TemporaryDirectory() as folder:
            local = Path(folder) / "masterfilelist.txt"
            local.write_text(self.SAMPLE, encoding="utf-8")
            entries = load_masterfilelists([str(local), "https://example.test/masterfilelist-translation.txt"], opener, timeout_seconds=7)
        self.assertEqual(len(entries), 3)
        self.assertIn("20241125000000.translation.gkg.csv.zip", entries)
        self.assertEqual(requested, [("https://example.test/masterfilelist-translation.txt", 7)])

    def test_missing_local_file_is_an_ingest_error(self):
        with self.assertRaisesRegex(IngestError, "could not load masterfilelist"):
            load_masterfilelists([r"Z:\does\not\exist\masterfilelist.txt"])


class SlotLedgerTests(unittest.TestCase):
    def make_downloader(self, outcomes: dict[str, object], calls: list[str]):
        def downloader(spec, cache_dir, **_kwargs):
            calls.append(spec.filename)
            outcome = outcomes.get(spec.filename, "ok")
            if outcome == "ok":
                return DownloadedArchive(spec.stream, spec.observed_at, spec.filename, spec.url, "sha", 10, str(cache_dir / spec.filename), md5="aaaa")
            if outcome == "missing":
                raise ArchiveMissingError(spec, http_status=404, attempts=1, error_type="HTTPError")
            raise ArchiveFetchError(spec, http_status=503, attempts=2, error_type="HTTPError")
        return downloader

    def run_download(self, specs, outcomes, *, workers, allow_missing, masterfilelist=None):
        calls: list[str] = []
        with tempfile.TemporaryDirectory() as folder:
            result = download_archives(
                specs, Path(folder), retries=2, timeout_seconds=3, pause_seconds=0, workers=workers,
                downloader=self.make_downloader(outcomes, calls), allow_missing=allow_missing, masterfilelist=masterfilelist,
            )
        return result, calls

    def test_default_aborts_on_first_missing_slot_and_keeps_partial_ledger(self):
        specs = [spec_for(index) for index in range(3)]
        for workers in (1, 3):
            with self.subTest(workers=workers):
                with self.assertRaises(ArchiveMissingError) as caught:
                    self.run_download(specs, {specs[1].filename: "missing"}, workers=workers, allow_missing=False)
                partial = caught.exception.partial_result
                self.assertIsNotNone(partial)
                missing = [slot for slot in partial.slots if slot.status == "SOURCE_MISSING"]
                self.assertEqual([slot.filename for slot in missing], [specs[1].filename])
                self.assertEqual(missing[0].http_status, 404)

    def test_allow_missing_records_source_missing_and_skips_listed_missing(self):
        specs = [spec_for(index) for index in range(4)]
        masterfilelist = {
            specs[0].filename: MasterEntry(10, "aaaa", specs[0].url),
            specs[1].filename: MasterEntry(10, "aaaa", specs[1].url),
            specs[3].filename: MasterEntry(10, "bbbb", specs[3].url),
        }
        for workers in (1, 4):
            with self.subTest(workers=workers):
                result, calls = self.run_download(
                    specs, {specs[1].filename: "missing"}, workers=workers, allow_missing=True, masterfilelist=masterfilelist,
                )
                self.assertNotIn(specs[2].filename, calls, "LISTED_MISSING slots must not be requested")
                by_name = {slot.filename: slot for slot in result.slots}
                self.assertEqual(by_name[specs[0].filename].status, "DOWNLOADED")
                self.assertEqual(by_name[specs[1].filename].status, "SOURCE_MISSING")
                self.assertEqual(by_name[specs[1].filename].http_status, 404)
                self.assertEqual(by_name[specs[2].filename].status, "LISTED_MISSING")
                self.assertFalse(by_name[specs[2].filename].listed)
                self.assertTrue(by_name[specs[0].filename].listed)
                self.assertTrue(by_name[specs[0].filename].md5_matches)
                self.assertFalse(by_name[specs[3].filename].md5_matches)
                self.assertEqual([item.filename for item in result.archives], [specs[0].filename, specs[3].filename])
                self.assertEqual(result.status_counts()["SOURCE_MISSING"], 1)
                self.assertEqual(result.status_counts()["LISTED_MISSING"], 1)
                self.assertFalse(result.is_complete(len(specs)))

    def test_allow_missing_still_aborts_on_fetch_failure(self):
        specs = [spec_for(index) for index in range(3)]
        for workers in (1, 3):
            with self.subTest(workers=workers):
                with self.assertRaises(ArchiveFetchError) as caught:
                    self.run_download(specs, {specs[2].filename: "fetch"}, workers=workers, allow_missing=True)
                self.assertEqual(caught.exception.code, "FETCH_FAILED")
                failed = [slot for slot in caught.exception.partial_result.slots if slot.status == "FETCH_FAILED"]
                self.assertEqual([slot.filename for slot in failed], [specs[2].filename])

    def test_default_aborts_on_listed_missing_before_any_request(self):
        specs = [spec_for(index) for index in range(2)]
        masterfilelist = {specs[0].filename: MasterEntry(10, "aaaa", specs[0].url)}
        with self.assertRaises(ArchiveMissingError) as caught:
            self.run_download(specs, {}, workers=1, allow_missing=False, masterfilelist=masterfilelist)
        self.assertEqual(caught.exception.code, "LISTED_MISSING")
        self.assertEqual(caught.exception.attempts, 0)

    def test_no_masterfilelist_leaves_listed_and_md5_fields_none(self):
        specs = [spec_for(0)]
        result, _calls = self.run_download(specs, {}, workers=1, allow_missing=False)
        self.assertIsNone(result.slots[0].listed)
        self.assertIsNone(result.slots[0].md5_listed)
        self.assertIsNone(result.slots[0].md5_matches)


class ManifestAndLedgerTests(unittest.TestCase):
    def test_manifest_marks_incomplete_day_with_missing_slots(self):
        specs = [spec_for(index) for index in range(3)]

        def downloader(spec, cache_dir, **_kwargs):
            if spec is specs[1]:
                raise ArchiveMissingError(spec, http_status=404, attempts=1, error_type="HTTPError")
            return DownloadedArchive(spec.stream, spec.observed_at, spec.filename, spec.url, "sha", 10, str(cache_dir / spec.filename))

        with tempfile.TemporaryDirectory() as folder:
            result = download_archives(specs, Path(folder), retries=1, timeout_seconds=3, pause_seconds=0, workers=1, downloader=downloader, allow_missing=True)
            manifest = write_manifest(
                Path(folder) / "ingest-manifest.json", day=date(2024, 12, 3), hdfs_destination="/classet/gdelt/raw/date=2024-12-03",
                archives=result.archives, slots=result.slots, expected_slot_count=len(specs), masterfilelist_sources=["/tmp/list.txt"],
            )
            document = json.loads(manifest.read_text(encoding="utf-8"))
        self.assertFalse(document["complete"])
        self.assertEqual(document["expectedSlotCount"], 3)
        self.assertEqual(document["archiveCount"], 2)
        self.assertEqual(document["masterfilelistSources"], ["/tmp/list.txt"])
        self.assertEqual(
            document["missingSlots"],
            [{"stream": "english", "observedAt": specs[1].observed_at, "filename": specs[1].filename, "status": "SOURCE_MISSING", "httpStatus": 404}],
        )
        for key in ("schemaVersion", "timezone", "requestedDate", "utcCoverage", "hdfsDestination", "archives"):
            self.assertIn(key, document)

    def test_legacy_manifest_call_stays_complete(self):
        archive = DownloadedArchive("english", "2024-12-02T15:00:00Z", "a.zip", "https://example.test/a.zip", "sha", 1, "/cache/a.zip")
        with tempfile.TemporaryDirectory() as folder:
            manifest = write_manifest(Path(folder) / "m.json", day=date(2024, 12, 3), hdfs_destination="/classet/gdelt/raw/date=2024-12-03", archives=[archive])
            document = json.loads(manifest.read_text(encoding="utf-8"))
        self.assertTrue(document["complete"])
        self.assertEqual(document["missingSlots"], [])
        self.assertEqual(document["expectedSlotCount"], 1)

    def test_ingest_writes_ledger_and_reraises_on_fetch_failure(self):
        def opener(request, *, timeout):
            if request.full_url.endswith("20241202151500.gkg.csv.zip"):
                raise http_error(request.full_url, 503)
            return Response(zip_payload())

        with tempfile.TemporaryDirectory() as folder:
            arguments = ingest_namespace(folder, download_workers=1, allow_missing_slots=True)
            with patch("classet_spark.gdelt_hdfs_ingest.urlopen", opener), \
                 patch("classet_spark.gdelt_hdfs_ingest.time.sleep", lambda _seconds: None):
                with self.assertRaises(ArchiveFetchError):
                    run_ingest(arguments)
            ledger_path = Path(folder) / "date=2024-12-03" / "ingest-ledger.json"
            self.assertTrue(ledger_path.exists())
            ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
            self.assertFalse((Path(folder) / "date=2024-12-03" / "ingest-manifest.json").exists())
        self.assertEqual(ledger["schemaVersion"], "gdelt-ingest-ledger.v1")
        self.assertEqual(ledger["outcome"], "ABORTED")
        self.assertEqual(ledger["requestedDate"], "2024-12-03")
        self.assertEqual(ledger["hdfsDestination"], "/classet/gdelt/raw/date=2024-12-03")
        self.assertEqual(ledger["expectedSlotCount"], 96)
        self.assertFalse(ledger["complete"])
        self.assertEqual(ledger["slotStatusCounts"]["DOWNLOADED"], 1)
        self.assertEqual(ledger["slotStatusCounts"]["FETCH_FAILED"], 1)
        self.assertEqual(ledger["abortError"], {"code": "FETCH_FAILED", "errorType": "HTTPError", "httpStatus": 503, "attempts": 1, "filename": "20241202151500.gkg.csv.zip"})
        self.assertEqual([slot["status"] for slot in ledger["slots"]], ["DOWNLOADED", "FETCH_FAILED"])
        self.assertIn("durationsSeconds", ledger)

    def test_ingest_with_allow_missing_publishes_incomplete_manifest(self):
        def opener(request, *, timeout):
            if request.full_url.endswith("20241202150000.gkg.csv.zip"):
                raise http_error(request.full_url, 404)
            return Response(zip_payload())

        with tempfile.TemporaryDirectory() as folder:
            arguments = ingest_namespace(folder, download_workers=4, allow_missing_slots=True, download_only=False)
            with patch("classet_spark.gdelt_hdfs_ingest.urlopen", opener), \
                 patch("classet_spark.gdelt_hdfs_ingest.stage_to_hdfs") as staged:
                result = run_ingest(arguments)
            manifest = json.loads(Path(result["manifest"]).read_text(encoding="utf-8"))
            ledger = json.loads(Path(result["ledger"]).read_text(encoding="utf-8"))
        self.assertEqual(result["status"], "PUBLISHED_TO_HDFS")
        self.assertFalse(result["complete"])
        self.assertEqual(result["archiveCount"], 95)
        self.assertEqual(result["expectedSlotCount"], 96)
        self.assertEqual(result["slotStatusCounts"]["SOURCE_MISSING"], 1)
        self.assertEqual(result["slotStatusCounts"]["DOWNLOADED"], 95)
        self.assertFalse(manifest["complete"])
        self.assertEqual(len(manifest["missingSlots"]), 1)
        self.assertEqual(manifest["missingSlots"][0]["httpStatus"], 404)
        self.assertEqual(ledger["outcome"], "PARTIAL")
        self.assertEqual(len(staged.call_args.args[0]), 95)

    def test_ingest_without_allow_missing_aborts_on_404_and_writes_ledger(self):
        def opener(request, *, timeout):
            raise http_error(request.full_url, 404)

        with tempfile.TemporaryDirectory() as folder:
            arguments = ingest_namespace(folder, download_workers=1)
            with patch("classet_spark.gdelt_hdfs_ingest.urlopen", opener), patch("classet_spark.gdelt_hdfs_ingest.stage_to_hdfs") as staged:
                with self.assertRaises(ArchiveMissingError):
                    run_ingest(arguments)
            ledger = json.loads((Path(folder) / "date=2024-12-03" / "ingest-ledger.json").read_text(encoding="utf-8"))
        staged.assert_not_called()
        self.assertEqual(ledger["abortError"]["code"], "SOURCE_MISSING")
        self.assertEqual(ledger["slotStatusCounts"]["SOURCE_MISSING"], 1)

    def test_ingest_uses_supplied_masterfilelist_without_loading(self):
        loader_calls = []
        specs = archive_specs(date(2024, 12, 3), streams=["english"], base_url="https://example.test")
        masterfilelist = {spec.filename: MasterEntry(1, "x", spec.url) for spec in specs[1:]}
        requested = []

        def opener(request, *, timeout):
            requested.append(request.full_url)
            return Response(zip_payload())

        with tempfile.TemporaryDirectory() as folder:
            arguments = ingest_namespace(folder, download_workers=2, allow_missing_slots=True, masterfilelist=["https://example.test/masterfilelist.txt"])
            with patch("classet_spark.gdelt_hdfs_ingest.urlopen", opener):
                result = run_ingest(arguments, masterfilelist=masterfilelist, masterfilelist_loader=lambda *a, **k: loader_calls.append(a) or {})
        self.assertEqual(loader_calls, [])
        self.assertNotIn(specs[0].url, requested)
        self.assertEqual(result["slotStatusCounts"]["LISTED_MISSING"], 1)
        self.assertEqual(result["masterfilelistSources"], ["https://example.test/masterfilelist.txt"])

    def test_parser_accepts_new_flags(self):
        args = build_parser().parse_args([
            "--date", "2024-12-03", "--cache-dir", "/var/tmp/c", "--masterfilelist", "/tmp/a.txt", "https://example.test/b.txt",
            "--allow-missing-slots",
        ])
        self.assertEqual(args.masterfilelist, ["/tmp/a.txt", "https://example.test/b.txt"])
        self.assertTrue(args.allow_missing_slots)
        defaults = build_parser().parse_args(["--date", "2024-12-03", "--cache-dir", "/var/tmp/c"])
        self.assertIsNone(defaults.masterfilelist)
        self.assertFalse(defaults.allow_missing_slots)


if __name__ == "__main__":
    unittest.main()
