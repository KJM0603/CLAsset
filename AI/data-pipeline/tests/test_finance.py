import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from classet_data import finance


class FinanceTests(unittest.TestCase):
    def test_gold_historical_kg_capitalization_preserves_exact_product(self):
        row = {"BAS_DD": "20250901", "ISU_CD": "04020000", "ISU_NM": "금 99.99_1Kg",
               "TDD_CLSPRC": "156840", "TDD_OPNPRC": "154100", "TDD_HGPRC": "156840", "TDD_LWPRC": "154100"}
        records, issues = finance.normalize_krx("gold", [row, {**row, "ISU_CD": "04020100", "ISU_NM": "미니금 99.99_100g"}], "2025-09-01")
        self.assertEqual(len(records), 1)
        self.assertFalse(issues)
        self.assertEqual(records[0]["sourceCode"], "04020000")
        old_records, old_issues = finance.normalize_krx("gold", [{**row, "ISU_NM": "금 99.99K"}], "2025-09-01")
        self.assertEqual(len(old_records), 1)
        self.assertFalse(old_issues)

    def test_bond_uses_total_return_and_exact_group(self):
        rows = [{"BAS_DD": "20260731", "BND_IDX_GRP_NM": "KTB 지수", "TOT_EARNG_IDX": "200.5", "CLSPRC_IDX": "100"}]
        records, issues = finance.normalize_krx("bond_index", rows, "2026-07-31")
        self.assertFalse(issues)
        self.assertEqual(records[0]["value"], "200.5")
        self.assertEqual(records[0]["valueType"], "TOTAL_RETURN_INDEX")

    def test_bad_prices_and_duplicate_are_not_silently_accepted(self):
        row = {"BAS_DD": "20260731", "ISU_CD": "005930", "ISU_NM": "삼성전자", "TDD_CLSPRC": "10", "TDD_OPNPRC": "10", "TDD_LWPRC": "9", "TDD_HGPRC": "11"}
        records, issues = finance.normalize_krx("kospi_stock", [row, row], "2026-07-31")
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["valueType"], "CLOSE")
        self.assertEqual(issues[0]["code"], "DUPLICATE_ASSET_DATE")

    def test_missing_keys_do_not_generate_samples(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict("os.environ", {}, clear=True):
            result = finance.collect("2026-07-31", "2026-07-31", Path(folder), {})
        self.assertEqual(result["records"], [])
        self.assertFalse(result["productionReady"])
        self.assertEqual(sum(i["code"] == "MISSING_CREDENTIAL" for i in result["issues"]), 2)

    def test_hash_checked_cache_and_corruption_redownload(self):
        payload = b'{"OutBlock_1": []}'
        with tempfile.TemporaryDirectory() as folder, patch.object(finance, "_download", return_value=payload) as download:
            args = (Path(folder), Path("test.json"), "https://example.test", {}, {"request_interval_seconds": 0}, finance._krx_shape)
            _, first = finance._raw(*args)
            _, second = finance._raw(*args)
            self.assertFalse(first["cached"])
            self.assertTrue(second["cached"])
            Path(first["path"]).write_text("corrupted")
            finance._raw(*args)
            self.assertEqual(download.call_count, 2)

    def test_ecos_is_observation_not_fabricated_cash_return(self):
        response = {"StatisticSearch": {"list_total_count": 1, "row": [{"TIME": "20260730", "STAT_CODE": "817Y002", "ITEM_CODE1": "010101000", "DATA_VALUE": "2.5"}]}}
        with tempfile.TemporaryDirectory() as folder, patch.dict("os.environ", {}, clear=True), patch.object(finance, "_download", return_value=json.dumps(response).encode()):
            result = finance.collect("2026-07-31", "2026-07-31", Path(folder), {"ECOS_API_KEY": "secret", "request_interval_seconds": 0})
        self.assertEqual(result["records"][0]["valueType"], "ANNUAL_RATE_PERCENT")
        self.assertIsNone(result["records"][0]["publishedAt"])
        self.assertNotIn("secret", json.dumps(result))

    def test_range_is_bounded(self):
        with self.assertRaises(ValueError):
            finance.collect("2026-01-01", "2026-07-31", Path("unused"), {})


if __name__ == "__main__":
    unittest.main()
