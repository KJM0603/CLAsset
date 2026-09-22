"""Compare distributed-experiment runs for logical equality (Infra/docs/08 §3).

Not `artifactHash`: that hash covers records that embed `runId`, so it differs between runs
with identical content. This tool strips run metadata, sorts, and hashes:
  (a) counters from spark-run.json, (b) intake export JSONL, (c) candidates/clusters/ranked_shortlist Parquet.
Usage (data server, venv):
  python -m tools.compare_exp_runs --hdfs hdfs://localhost:9000/classet/gdelt/exp \
      --exp-dir ~/classet-data/exp --runs pre-A-1 A-1 B2-1
"""
from __future__ import annotations
import argparse, hashlib, json, sys
from pathlib import Path

RUN_META = {"runId", "exportedAt", "generatedAt", "completedAt", "startedAt"}
COUNTERS = ("rawRowCount", "quarantineCount", "articleCountAfterDedup", "candidateCount", "clusterCount", "burstCount")
TABLES = ("candidates", "clusters", "ranked_shortlist")


def canon(obj) -> str:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def sha_lines(lines: list[str]) -> str:
    h = hashlib.sha256()
    for line in sorted(lines):
        h.update(line.encode("utf-8")); h.update(b"\n")
    return h.hexdigest()


def intake_hash(run_dir: Path) -> tuple[str, int]:
    lines = []
    for f in sorted(run_dir.glob("intake/eventDate=*/part-*.jsonl")):
        for raw in f.read_text(encoding="utf-8").splitlines():
            if not raw.strip():
                continue
            rec = {k: v for k, v in json.loads(raw).items() if k not in RUN_META}
            lines.append(canon(rec))
    return sha_lines(lines), len(lines)


def parquet_hash(spark, path: str) -> tuple[str, int]:
    df = spark.read.parquet(path)
    drop = [c for c in df.columns if c in RUN_META]
    rows = df.drop(*drop).toJSON().collect() if drop else df.toJSON().collect()
    # toJSON preserves column order; re-canonicalise so key order never matters
    return sha_lines([canon(json.loads(r)) for r in rows]), len(rows)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--hdfs", required=True, help="output base, e.g. hdfs://localhost:9000/classet/gdelt/exp")
    ap.add_argument("--exp-dir", required=True, help="local experiment dir holding <run>/spark-run.json and intake/")
    ap.add_argument("--runs", nargs="+", required=True, help="run names as passed to exp-run.sh, e.g. A-1 B2-1")
    ap.add_argument("--skip-parquet", action="store_true")
    args = ap.parse_args()
    exp = Path(args.exp_dir).expanduser()
    spark = None
    if not args.skip_parquet:
        from pyspark.sql import SparkSession
        spark = SparkSession.builder.master("local[2]").appName("compare-exp-runs").getOrCreate()
        spark.sparkContext.setLogLevel("WARN")
    report = {}
    for run in args.runs:
        d = exp / run
        summary = json.loads((d / "spark-run.json").read_text(encoding="utf-8"))
        entry = {"counters": {k: summary.get(k) for k in COUNTERS}}
        entry["intakeSha256"], entry["intakeRecords"] = intake_hash(d)
        if spark is not None:
            for t in TABLES:
                entry[t + "Sha256"], entry[t + "Rows"] = parquet_hash(spark, f"{args.hdfs}/run_id=exp-{run}/{t}")
        report[run] = entry
    keys = sorted({k for e in report.values() for k in e if k != "counters"} | {"counters"})
    identical = {k: len({canon(e[k]) for e in report.values()}) == 1 for k in keys}
    print(json.dumps({"runs": report, "identical": identical, "allIdentical": all(identical.values())}, indent=2, ensure_ascii=False))
    return 0 if all(identical.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
