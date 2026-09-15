from __future__ import annotations

from datetime import date
from io import BytesIO
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import unittest
from argparse import Namespace
from unittest.mock import patch
from zipfile import ZipFile

from classet_spark.gdelt_hdfs_ingest import (
    ArchiveSpec,
    DownloadedArchive,
    IngestError,
    archive_specs,
    download_archive,
    download_archives,
    kst_utc_window,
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
            downloaded = download_archives(specs, Path(folder), retries=1, timeout_seconds=3, pause_seconds=0, workers=3, downloader=downloader)

        self.assertEqual([spec.filename for spec in specs], [item.filename for item in downloaded])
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
            with patch("classet_spark.gdelt_hdfs_ingest.download_archives", return_value=[]), \
                 patch("classet_spark.gdelt_hdfs_ingest.write_manifest", return_value=Path(folder) / "ingest-manifest.json"), \
                 patch("classet_spark.gdelt_hdfs_ingest.stage_to_hdfs"):
                result = run_ingest(arguments)

        self.assertEqual("PUBLISHED_TO_HDFS", result["status"])
        self.assertEqual(4, result["downloadWorkers"])
        self.assertGreaterEqual(result["durationsSeconds"]["downloadAndVerify"], 0)
        self.assertGreaterEqual(result["durationsSeconds"]["hdfsUpload"], 0)
