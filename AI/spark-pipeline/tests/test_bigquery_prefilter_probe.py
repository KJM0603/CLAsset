from datetime import date
import unittest

from classet_spark import candidate_policy as policy
from tools.bigquery_prefilter_probe import (
    build_fixture_sql, build_probe_sql, reference_fixture_rows, term_regex,
)


class BigQueryProbeTests(unittest.TestCase):
    def test_partition_and_date_bounds_are_both_exclusive(self):
        sql = build_probe_sql(date(2024, 12, 1), date(2024, 12, 15))
        self.assertIn("_PARTITIONTIME < TIMESTAMP('2024-12-15')", sql)
        self.assertIn("DATE < 20241215000000", sql)
        self.assertIn("SourceCommonName", sql)
        self.assertNotIn("NET.HOST", sql)

    def test_reject_empty_reversed_and_over_14_days(self):
        for end in (date(2024, 12, 1), date(2024, 11, 30), date(2024, 12, 16)):
            with self.subTest(end=end), self.assertRaises(ValueError):
                build_probe_sql(date(2024, 12, 1), end)

    def test_patterns_use_real_vocabulary_without_lookaround(self):
        regex = term_regex(policy.ECONOMY_TERMS)
        self.assertNotIn("(?<", regex)
        self.assertNotIn("(?!", regex)
        self.assertIn(r"\x{0085}", regex)
        for term in policy.ECONOMY_TERMS:
            self.assertIn(term.split()[0], regex)

    def test_fixture_expectations_are_from_actual_classifier(self):
        rows = reference_fixture_rows()
        self.assertEqual(len(rows), len(policy.ECONOMY_TERMS) + sum(
            len(words) for channel, words in policy.TRANSMISSION_TERMS.items()
            if channel in policy.WATCH_CHANNELS
        ) + len(policy.KOREAN_SOURCE_DOMAINS) + 14)
        values = {row["key"]: row["expected_gate"] for row in rows}
        for key in ("numeric", "tags", "double-entity", "slug", "empty-title", "kor-language"):
            self.assertTrue(values[key])
        self.assertFalse(values["fake-domain"])
        self.assertFalse(values["negative"])

    def test_fixture_sql_and_decoder_are_temporary_and_bounded(self):
        sql = build_fixture_sql(reference_fixture_rows())
        self.assertIn("CREATE TEMP FUNCTION", sql)
        self.assertIn("uncertain = true; return all", sql)
        self.assertIn("expected_gate AND NOT sql_gate", sql)
        self.assertNotIn("gkg_partitioned", sql)
        for rows in ([], reference_fixture_rows() * 4):
            with self.assertRaises(ValueError):
                build_fixture_sql(rows)


if __name__ == "__main__":
    unittest.main()
