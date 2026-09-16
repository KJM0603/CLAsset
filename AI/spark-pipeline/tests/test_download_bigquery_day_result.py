import gzip
import json
from pathlib import Path
import tempfile
import unittest

from tools.download_bigquery_day_result import COLUMNS, download_result


class DownloadDayResultTests(unittest.TestCase):
    def page(self, count, total, token=None, date="20241202150000"):
        fields = [{"name": name, "type": "INTEGER" if name in ("DATE", "SourceCollectionIdentifier") else "STRING"}
                  for name in COLUMNS]
        values = {name: None for name in COLUMNS}
        values.update(DATE=date, SourceCollectionIdentifier="1", Extras="<PAGE_TITLE>한국 경제</PAGE_TITLE>")
        page = {"jobComplete": True, "schema": {"fields": fields}, "totalRows": str(total),
                "rows": [{"f": [{"v": values[name]} for name in COLUMNS]} for _ in range(count)]}
        if token:
            page["pageToken"] = token
        return page

    def test_fetches_all_pages_and_writes_valid_gzip_jsonl(self):
        pages = {None: self.page(1, 2, "second"), "second": self.page(1, 2)}
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "result.gz"
            report = download_result(pages.__getitem__, output, expected_rows=2)
            with gzip.open(output, "rt", encoding="utf-8") as saved:
                rows = [json.loads(line) for line in saved]
            self.assertEqual(report["rows"], 2)
            self.assertEqual(report["columns"], 13)
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0]["DATE"], 20241202150000)
            self.assertEqual(len(report["sha256"]), 64)

    def test_truncated_result_does_not_publish_file(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "result.gz"
            with self.assertRaises(ValueError):
                download_result(lambda token: self.page(1, 2), output, expected_rows=2)
            self.assertFalse(output.exists())
            self.assertFalse(output.with_name("result.gz.partial").exists())

    def test_exclusive_day_end_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "result.gz"
            with self.assertRaises(ValueError):
                download_result(lambda token: self.page(1, 1, date="20241203150000"), output, expected_rows=1)
            self.assertFalse(output.exists())

    def test_existing_artifact_is_preserved(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "result.gz"
            output.touch()
            with self.assertRaises(FileExistsError):
                download_result(lambda token: self.page(1, 1), output, expected_rows=1)
            self.assertEqual(output.stat().st_size, 0)


if __name__ == "__main__":
    unittest.main()
