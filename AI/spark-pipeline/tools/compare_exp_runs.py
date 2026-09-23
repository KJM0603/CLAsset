"""Compare distributed-experiment runs for logical equality (Infra/docs/08 §3, §11).

Not `artifactHash`: that hash covers records that embed `runId`, so it differs between runs
with identical content. This tool strips run metadata, sorts, and hashes:
  (a) counters from spark-run.json, (b) intake export JSONL, (c) candidates/clusters/ranked_shortlist Parquet.

Layouts
  day   (exp-run.sh, 2026-09-22): <exp-dir>/<run>/{spark-run.json,intake/}, Parquet {hdfs}/run_id=exp-<run>/
  month (run-month.sh BASE, exp-month-run.sh): <run>/{spark-run.json,spark-intake-export/},
        Parquet file://<run>/spark-output/run_id=<runId from spark-run.json>/
A run containing "/" is a path; otherwise it is a name under --exp-dir.

Usage (data server, venv, from AI/spark-pipeline):
  python -m tools.compare_exp_runs --hdfs hdfs://localhost:9000/classet/gdelt/exp \
      --exp-dir ~/classet-data/exp --runs pre-A-1 A-1 B2-1
  python -m tools.compare_exp_runs --layout month --exp-dir ~/classet-data/exp-month \
      --runs L4-1-2020-06 W-1-2020-06 ~/classet-data/rehearsal-2018-04
"""
from __future__ import annotations
import argparse, hashlib, json, sys
from pathlib import Path

RUN_META = {"runId", "exportedAt", "generatedAt", "completedAt", "startedAt"}
COUNTERS = ("rawRowCount", "quarantineCount", "articleCountAfterDedup", "candidateCount", "clusterCount", "burstCount")
TABLES = ("candidates", "clusters", "ranked_shortlist")
INTAKE_DIR = {"day": "intake", "month": "spark-intake-export"}


def canon(obj) -> str:
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def sha_lines(lines: list[str]) -> str:
    h = hashlib.sha256()
    for line in sorted(lines):
        h.update(line.encode("utf-8")); h.update(b"\n")
    return h.hexdigest()


def intake_hash(export_dir: Path) -> tuple[str, int]:
    lines = []
    for f in sorted(export_dir.glob("eventDate=*/part-*.jsonl")):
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


def parquet_hash_streaming(spark, path: str) -> tuple[str, int]:
    """Month tables are large; stream rows and keep only one digest per row on the driver."""
    df = spark.read.parquet(path)
    drop = [c for c in df.columns if c in RUN_META]
    if drop:
        df = df.drop(*drop)
    digests = [hashlib.sha256(canon(json.loads(r)).encode("utf-8")).hexdigest()
               for r in df.toJSON().toLocalIterator()]
    return sha_lines(digests), len(digests)


def run_dir(exp: Path | None, run: str) -> Path:
    if "/" in run:
        return Path(run).expanduser()
    if exp is None:
        raise ValueError(f"RUN_NEEDS_EXP_DIR:{run}")
    return exp / run


def parquet_path(layout: str, hdfs: str | None, run: str, directory: Path, summary: dict, table: str) -> str:
    if layout == "day":
        return f"{hdfs}/run_id=exp-{run}/{table}"
    run_id = summary.get("runId")
    if not run_id:
        raise ValueError(f"MISSING_RUN_ID:{directory / 'spark-run.json'}")
    return f"file://{directory.resolve().as_posix()}/spark-output/run_id={run_id}/{table}"


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--layout", choices=("day", "month"), default="day")
    ap.add_argument("--hdfs", help="day layout output base, e.g. hdfs://localhost:9000/classet/gdelt/exp")
    ap.add_argument("--exp-dir", help="dir holding <run>/ for runs given by name")
    ap.add_argument("--runs", nargs="+", required=True, help="run names under --exp-dir, or run directories")
    ap.add_argument("--skip-parquet", action="store_true")
    args = ap.parse_args(argv)
    if args.layout == "day" and not args.skip_parquet and not args.hdfs:
        ap.error("--hdfs is required for --layout day unless --skip-parquet")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    exp = Path(args.exp_dir).expanduser() if args.exp_dir else None
    spark = None
    if not args.skip_parquet:
        from pyspark.sql import SparkSession
        spark = SparkSession.builder.master("local[2]").appName("compare-exp-runs").getOrCreate()
        spark.sparkContext.setLogLevel("WARN")
    hash_table = parquet_hash if args.layout == "day" else parquet_hash_streaming
    report = {}
    for run in args.runs:
        d = run_dir(exp, run)
        summary = json.loads((d / "spark-run.json").read_text(encoding="utf-8"))
        entry = {"counters": {k: summary.get(k) for k in COUNTERS}}
        entry["intakeSha256"], entry["intakeRecords"] = intake_hash(d / INTAKE_DIR[args.layout])
        if spark is not None:
            for t in TABLES:
                entry[t + "Sha256"], entry[t + "Rows"] = hash_table(spark, parquet_path(args.layout, args.hdfs, run, d, summary, t))
        report[run] = entry
    keys = sorted({k for e in report.values() for k in e if k != "counters"} | {"counters"})
    identical = {k: len({canon(e[k]) for e in report.values()}) == 1 for k in keys}
    print(json.dumps({"runs": report, "identical": identical, "allIdentical": all(identical.values())}, indent=2, ensure_ascii=False))
    return 0 if all(identical.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
