import json
from pathlib import Path

import pytest

from tools.compare_exp_runs import intake_hash, main, parquet_path, run_dir

COUNTS = {"rawRowCount": 10, "quarantineCount": 0, "articleCountAfterDedup": 9,
          "candidateCount": 4, "clusterCount": 3, "burstCount": 1}


def month_run(root: Path, name: str, run_id: str, records: list[dict]) -> Path:
    d = root / name
    (d / "spark-intake-export" / "eventDate=2020-06-01").mkdir(parents=True)
    (d / "spark-run.json").write_text(json.dumps({"runId": run_id, **COUNTS}), encoding="utf-8")
    lines = [json.dumps({**r, "runId": run_id, "exportedAt": name}) for r in records]
    (d / "spark-intake-export" / "eventDate=2020-06-01" / "part-00000.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return d


def test_month_runs_with_different_run_ids_are_identical(tmp_path, capsys):
    recs = [{"clusterId": "a", "score": 1}, {"clusterId": "b", "score": 2}]
    month_run(tmp_path, "L4-1-2020-06", "exp-month-L4-1", recs)
    month_run(tmp_path, "W-1-2020-06", "exp-month-W-1", list(reversed(recs)))

    rc = main(["--layout", "month", "--skip-parquet", "--exp-dir", str(tmp_path), "--runs", "L4-1-2020-06", "W-1-2020-06"])

    out = json.loads(capsys.readouterr().out)
    assert rc == 0 and out["allIdentical"] is True
    assert out["runs"]["W-1-2020-06"]["intakeRecords"] == 2


def test_month_intake_difference_is_reported(tmp_path, capsys):
    month_run(tmp_path, "L4-1", "a", [{"clusterId": "a", "score": 1}])
    other = month_run(tmp_path, "W-1", "b", [{"clusterId": "a", "score": 2}])

    rc = main(["--layout", "month", "--skip-parquet", "--exp-dir", str(tmp_path), "--runs", "L4-1", other.as_posix()])

    out = json.loads(capsys.readouterr().out)
    assert rc == 1
    assert out["identical"] == {"counters": True, "intakeRecords": True, "intakeSha256": False}


def test_run_paths_and_parquet_locations(tmp_path):
    assert run_dir(tmp_path, "W-1") == tmp_path / "W-1"
    assert run_dir(None, "/home/ubuntu/classet-data/rehearsal-2018-04") == Path("/home/ubuntu/classet-data/rehearsal-2018-04")
    with pytest.raises(ValueError, match="RUN_NEEDS_EXP_DIR:W-1"):
        run_dir(None, "W-1")

    assert parquet_path("day", "hdfs://h:9000/classet/gdelt/exp", "B2-1", tmp_path, {}, "clusters") \
        == "hdfs://h:9000/classet/gdelt/exp/run_id=exp-B2-1/clusters"
    month = parquet_path("month", None, "W-1", tmp_path, {"runId": "month-2018-04"}, "candidates")
    assert month.startswith("file://") and month.endswith("/spark-output/run_id=month-2018-04/candidates")
    with pytest.raises(ValueError, match="MISSING_RUN_ID"):
        parquet_path("month", None, "W-1", tmp_path, {}, "candidates")


def test_day_layout_requires_hdfs_unless_parquet_skipped():
    with pytest.raises(SystemExit):
        main(["--runs", "A-1"])


def test_day_layout_reads_intake_dir(tmp_path):
    folder = tmp_path / "intake" / "eventDate=2024-12-03"
    folder.mkdir(parents=True)
    (folder / "part-00000.jsonl").write_text('{"clusterId":"a","runId":"x"}\n\n', encoding="utf-8")
    digest, count = intake_hash(tmp_path / "intake")
    assert count == 1 and len(digest) == 64


def test_streaming_parquet_hash_ignores_row_order_and_run_id(tmp_path):
    pytest.importorskip("pyspark")
    from pyspark.sql import SparkSession
    from tools.compare_exp_runs import parquet_hash_streaming

    spark = SparkSession.builder.master("local[1]").appName("test-compare-exp-runs").getOrCreate()
    try:
        a, b = str(tmp_path / "a"), str(tmp_path / "b")
        spark.createDataFrame([("x", 1, "r1"), ("y", 2, "r1")], ["clusterId", "score", "runId"]).write.parquet(a)
        spark.createDataFrame([("y", 2, "r2"), ("x", 1, "r2")], ["clusterId", "score", "runId"]).write.parquet(b)
        assert parquet_hash_streaming(spark, a) == parquet_hash_streaming(spark, b)
        assert parquet_hash_streaming(spark, a)[1] == 2
    finally:
        spark.stop()
