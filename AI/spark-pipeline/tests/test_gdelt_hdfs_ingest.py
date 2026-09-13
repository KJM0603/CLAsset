from __future__ import annotations

from datetime import date
from io import BytesIO
from pathlib import Path
import subprocess
import tempfile
import unittest
from zipfile import ZipFile

from classet_spark.gdelt_hdfs_ingest import (
    ArchiveSpec,
    IngestError,
    archive_specs,
    download_archive,
    kst_utc_window,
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
        self.assertIn("-put", calls[3])
        self.assertIn("-mv", calls[4])
        self.assertTrue(calls[4][-2].startswith("/classet/gdelt/raw/date=2024-12-03.staging-"))
        self.assertEqual(calls[4][-1], "/classet/gdelt/raw/date=2024-12-03")

    def test_hdfs_inspection_failure_does_not_start_staging_upload(self):
        def runner(command, *, check, text, capture_output):
            return subprocess.CompletedProcess(command, 2)

        with self.assertRaisesRegex(IngestError, "could not inspect HDFS destination"):
            stage_to_hdfs([], Path("manifest.json"), hdfs_destination="/classet/gdelt/raw/date=2024-12-03", runner=runner)
