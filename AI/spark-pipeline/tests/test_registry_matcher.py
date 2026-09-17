from datetime import date

import pytest

from classet_spark.policy_registry import load_registry
from classet_spark.registry_matcher import (
    RegistryMatcherError,
    matching_categories,
    normalize_text,
    re2_patterns_by_category,
    re2_term_regex,
)
from tools.registry_equivalence_probe import build_day_probe_sql, build_fixture_sql, fixture_rows


DAY = date(2026, 7, 31)


def test_normalization_and_boundaries_match_policy_intent():
    snapshot = load_registry()
    assert "RATES_LIQUIDITY" in matching_categories("ｐｏｌｉｃｙ　ｒａｔｅ outlook", snapshot, on_date=DAY)
    assert "RATES_LIQUIDITY" in matching_categories("interest\u0085rate decision", snapshot, on_date=DAY)
    assert "CORPORATE_GOVERNANCE" in matching_categories("상법 <b>개정</b> 논의", snapshot, on_date=DAY)
    assert "CORPORATE_GOVERNANCE" in matching_categories("상법개정안은 국회를 통과했다", snapshot, on_date=DAY)
    assert "CORPORATE_GOVERNANCE" not in matching_categories("shareholder rightsizing software", snapshot, on_date=DAY)
    assert normalize_text("A&amp;B") == "a&b"


def test_re2_patterns_are_generated_without_unsupported_lookbehind():
    patterns = re2_patterns_by_category(load_registry(), on_date=DAY)
    assert "CORPORATE_GOVERNANCE" in patterns
    for pattern in patterns.values():
        assert "(?<" not in pattern
        assert "(?!" not in pattern
        assert "(^|[^0-9a-z])" in pattern
    with pytest.raises(RegistryMatcherError, match="UNSAFE_SQL_REGISTRY_TERM"):
        re2_term_regex(["central bank's decision"])


def test_fixture_sql_is_registry_stamped_and_has_one_way_recall_gate():
    snapshot = load_registry()
    sql = build_fixture_sql(snapshot, on_date=DAY)
    assert snapshot["registrySha256"] in sql
    assert "missed_python_rows" in sql
    assert "category_mismatch_rows" in sql
    assert "decode_uncertain OR ARRAY_LENGTH(sql_categories)>0" in sql
    assert "gkg_partitioned" not in sql
    assert "상법" not in sql
    assert r"\uc0c1\ubc95" in sql
    rows = fixture_rows(snapshot, on_date=DAY)
    assert len(rows) >= len(snapshot["lexicon"]["entries"])
    assert any(row["key"] == "korean-suffix" and row["expected_gate"] for row in rows)
    assert any(row["key"] == "url-slug-fallback" and row["expected_gate"] for row in rows)
    assert any(row["key"] == "negative" and not row["expected_gate"] for row in rows)


def test_day_probe_has_exact_kst_and_partition_bounds():
    sql = build_day_probe_sql(load_registry(), day=date(2024, 12, 3))
    assert "DATE >= 20241202150000 AND DATE < 20241203150000" in sql
    assert "_PARTITIONTIME >= TIMESTAMP('2024-12-02')" in sql
    assert "_PARTITIONTIME < TIMESTAMP('2024-12-04')" in sql
    assert "conservative_gate_rows" in sql
