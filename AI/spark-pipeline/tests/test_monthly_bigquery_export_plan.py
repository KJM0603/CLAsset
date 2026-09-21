import json
from pathlib import Path

import pytest

from classet_spark import FILTER_RULE_VERSION
from tools.monthly_bigquery_export_plan import (
    DETAIL_COLUMNS,
    build_detail_select_sql,
    build_export_sql,
    build_plan,
    month_window,
    write_plan,
)


def test_kst_month_window_has_exact_utc_and_partition_bounds():
    window = month_window(2017, 1)
    assert window.kst_start.isoformat() == "2017-01-01T00:00:00+09:00"
    assert window.kst_end.isoformat() == "2017-02-01T00:00:00+09:00"
    assert window.utc_start.isoformat() == "2016-12-31T15:00:00+00:00"
    assert window.utc_end.isoformat() == "2017-01-31T15:00:00+00:00"
    assert window.partition_start.isoformat() == "2016-12-31"
    assert window.partition_end_exclusive.isoformat() == "2017-02-01"


def test_detail_select_uses_current_gate_and_exact_13_column_contract():
    sql = build_detail_select_sql(month_window(2017, 1))
    assert "DATE >= 20161231150000" in sql
    assert "DATE < 20170131150000" in sql
    assert "_PARTITIONTIME >= TIMESTAMP('2016-12-31')" in sql
    assert "_PARTITIONTIME < TIMESTAMP('2017-02-01')" in sql
    assert "WHERE sql_gate" in sql
    assert "<PAGE_TITLE>.*?</PAGE_TITLE>" in sql
    assert "CAST(DATE AS STRING) AS raw_date" in sql
    for column in DETAIL_COLUMNS:
        assert f" AS {column}" in sql


def test_export_sql_is_gzip_json_and_never_overwrites():
    select_sql = build_detail_select_sql(month_window(2017, 1))
    export_sql = build_export_sql(
        select_sql,
        uri="gs://classet-test/rehearsal/year=2017/month=01/part-*.json.gz",
    )
    assert "EXPORT DATA OPTIONS" in export_sql
    assert "format='JSON'" in export_sql
    assert "compression='GZIP'" in export_sql
    assert "overwrite=false" in export_sql
    with pytest.raises(ValueError, match="EXPORT_URI_MUST_BE_SAFE_GS_WILDCARD"):
        build_export_sql(select_sql, uri="https://example.com/result.json.gz")


def test_plan_is_immutable_plan_only_and_records_pending_cost(tmp_path: Path):
    plan, files = build_plan(
        year=2017,
        start_month=1,
        end_month=12,
        project="project-791f0e83-0a18-4898-9f7",
        location="US",
        gcs_prefix="gs://classet-test/rehearsal",
    )
    assert plan["mode"] == "PLAN_ONLY_NO_QUERY_SUBMISSION"
    assert plan["policy"]["filterRuleVersion"] == FILTER_RULE_VERSION
    assert plan["policy"]["registryMode"] == "DRAFT_PINNED_NOT_APPLIED"
    assert len(plan["months"]) == 12
    assert len({item["detailSelect"]["sha256"] for item in plan["months"]}) == 12
    assert all(item["dryRun"]["status"] == "PENDING" for item in plan["months"])
    assert all(item["execution"]["status"] == "NOT_STARTED" for item in plan["months"])
    manifest = write_plan(tmp_path / "plan", plan, files)
    saved = json.loads(manifest.read_text(encoding="utf-8"))
    assert saved == plan
    assert (manifest.parent / "month=2017-01/detail-select.sql").exists()
    assert (manifest.parent / "month=2017-12/detail-export.sql").exists()
    with pytest.raises(FileExistsError, match="REFUSING_TO_OVERWRITE_PLAN"):
        write_plan(manifest.parent, plan, files)
