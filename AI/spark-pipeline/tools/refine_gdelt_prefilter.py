"""Compare staged gates and deterministic URL dedup on cached real samples."""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile
import zlib

PACKAGE = Path(__file__).resolve().parents[1]
from classet_spark import candidate_policy as policy
from classet_spark.prefilter_policy import VERSION, economy_or_korea_watch, candidate_or_possible_burst, possible_burst
from tools.measure_gdelt_prefilter import classify
from tools.prefilter_samples import collect_samples, measurement_runtime

GATES = ("reviewed_six", "economy_or_korea_watch", "candidate_or_possible_burst")
SOURCE_FILES = (
    Path(policy.__file__), PACKAGE / "classet_spark/jobs/parse_filter.py",
    PACKAGE / "classet_spark/prefilter_policy.py", Path(__file__),
    PACKAGE / "tools/measure_gdelt_prefilter.py", PACKAGE / "tools/prefilter_samples.py",
)


def hashes() -> dict:
    return {path.name: sha256(path.read_bytes()).hexdigest() for path in SOURCE_FILES}


def dedup_order(signals: dict, observed: str, archive: str, row: int) -> tuple:
    return (-signals["candidateScore"], observed, archive, row)


def gzip_size(rows) -> int:
    compressor = zlib.compressobj(level=6, wbits=31)
    return sum(len(compressor.compress(row)) for row in rows) + len(compressor.flush())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--input-dir", action="append", required=True, type=Path, help="Local ZIP directory; repeat for multiple folders")
    parser.add_argument("--sample-manifest", type=Path, help="Require exact archive names and SHA-256 from this JSON manifest")
    parser.add_argument("--dedup-scope", choices=("kst_month", "kst_day", "all_input"), default="kst_month")
    args = parser.parse_args()
    source_hashes = hashes()
    paths = collect_samples(args.input_dir, args.sample_manifest)
    winners, pre_winners = {}, {name: {} for name in GATES}
    counts, archives = Counter(), []
    compressors = {name: zlib.compressobj(level=6, wbits=31) for name in ("all_valid", *GATES)}
    compressed = Counter()
    for path in paths:
        file_counts = Counter()
        with ZipFile(path) as bundle:
            if bundle.testzip() is not None:
                raise ValueError(f"CRC failure: {path.name}")
            for member in bundle.namelist():
                if member.endswith("/"):
                    continue
                with bundle.open(member) as handle:
                    for row_number, raw in enumerate(handle, 1):
                        file_counts["raw_rows"] += 1
                        fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
                        if len(fields) < 27 or not fields[4].lower().startswith(("http://", "https://")):
                            file_counts["invalid_rows"] += 1
                            continue
                        try:
                            observed = datetime.strptime(fields[1][:14], "%Y%m%d%H%M%S")
                        except ValueError:
                            file_counts["invalid_rows"] += 1
                            continue
                        file_counts["valid_rows"] += 1
                        signals, broad = classify(fields)
                        passed = {
                            "reviewed_six": broad["reviewed_six"],
                            "economy_or_korea_watch": economy_or_korea_watch(signals),
                            "candidate_or_possible_burst": candidate_or_possible_burst(signals),
                        }
                        candidate = bool(signals["candidateReasons"])
                        burst_eligible = possible_burst(signals)
                        file_counts["reference_candidate_rows"] += candidate
                        file_counts["possible_burst_rows"] += burst_eligible
                        compressed["all_valid"] += len(compressors["all_valid"].compress(raw))
                        url = policy.canonicalize_url(fields[4])
                        kst_date = (observed + timedelta(hours=9)).date().isoformat()
                        scope = kst_date[:7] if args.dedup_scope == "kst_month" else kst_date if args.dedup_scope == "kst_day" else "all"
                        key = (scope, url)
                        order = dedup_order(signals, fields[1][:14], path.name, row_number)
                        record = (order, raw, signals, passed)
                        if key not in winners or order < winners[key][0]:
                            winners[key] = record
                        for name in GATES:
                            file_counts[name + "_rows"] += passed[name]
                            file_counts[name + "_lost_candidate_rows"] += candidate and not passed[name]
                            file_counts[name + "_lost_possible_burst_rows"] += burst_eligible and not passed[name]
                            if passed[name]:
                                compressed[name] += len(compressors[name].compress(raw))
                                if key not in pre_winners[name] or order < pre_winners[name][key][0]:
                                    pre_winners[name][key] = record
        counts.update(file_counts)
        archives.append({"name": path.name, "sha256": sha256(path.read_bytes()).hexdigest(), "counts": dict(file_counts)})
        print(json.dumps({"measured": path.name, "counts": dict(file_counts)}), flush=True)
    for name, compressor in compressors.items():
        compressed[name] += len(compressor.flush())
    baseline_candidates = {key: record[0] for key, record in winners.items() if record[2]["candidateReasons"]}
    baseline_possible = {key: record[0] for key, record in winners.items() if possible_burst(record[2])}
    stages = {}
    for name in GATES:
        selected = {key: record for key, record in winners.items() if record[3][name]}
        changes = sum(pre_winners[name][key][0] != record[0] for key, record in selected.items())
        false_resurrections = sum(key not in selected for key in pre_winners[name])
        # Compare both key and provenance of selected representatives.
        candidate_selected = {key: record[0] for key, record in selected.items() if record[2]["candidateReasons"]}
        possible_selected = {key: record[0] for key, record in selected.items() if possible_burst(record[2])}
        stages[name] = {
            "raw_retained_rows": counts[name + "_rows"],
            "raw_retained_percent": 100 * counts[name + "_rows"] / counts["valid_rows"],
            "raw_gzip_bytes": compressed[name],
            "dedup_then_filter_rows": len(selected),
            "dedup_then_filter_percent": 100 * len(selected) / counts["valid_rows"],
            "dedup_then_filter_gzip_bytes": gzip_size(record[1] for _, record in sorted(selected.items())),
            "lost_raw_candidate_rows": counts[name + "_lost_candidate_rows"],
            "lost_raw_possible_burst_rows": counts[name + "_lost_possible_burst_rows"],
            "dedup_candidate_representatives_equal": candidate_selected == baseline_candidates,
            "dedup_possible_burst_representatives_equal": possible_selected == baseline_possible,
            "filter_before_dedup_selected_representative_changes": changes,
            "filter_before_dedup_extra_keys": false_resurrections,
        }
    if hashes() != source_hashes:
        raise ValueError("Policy/source files changed during measurement; discard results")
    result = {
        "measured_at_utc": datetime.now(timezone.utc).isoformat(), "policy_version": VERSION,
        "runtime": measurement_runtime(),
        "method": "Python-reference proxy on cached real ZIPs; not BigQuery or Spark execution",
        "source_hashes": source_hashes, "dedup_scope": args.dedup_scope,
        "archive_count": len(archives), "counts": dict(counts), "stages": stages,
        "all_valid_gzip_bytes": compressed["all_valid"], "full_population_unique_urls_in_scope": len(winners),
        "full_population_winner_gzip_bytes": gzip_size(record[1] for _, record in sorted(winners.items())),
        "dedup_candidate_keys": len(baseline_candidates), "dedup_possible_burst_keys": len(baseline_possible),
        "archives": archives, "gms_calls": 0,
        "limitations": [
            "Not random, complete-day, 14-day or full-history population measurement",
            "No 28-day baseline/burst activation; preserve all potentially eligible article representatives",
            "Python and Spark normalization/score/ordering equivalence still required",
            "Full-population baseline and its acquisition/export costs must be retained separately",
            "Do not globally dedup across 11 years; align dedup scope with actual Spark run",
            "No GCS/BigQuery export bytes, query billing or runtime speedup measurement",
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: result[key] for key in ("archive_count", "dedup_scope", "counts", "stages", "dedup_candidate_keys", "dedup_possible_burst_keys")}), flush=True)


if __name__ == "__main__":
    main()
