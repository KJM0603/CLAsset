"""Command-line entry point for the bounded GDELT Spark pipeline."""

from __future__ import annotations

import argparse
from datetime import UTC, datetime
import json
from pathlib import Path
import time
import uuid

from pyspark import StorageLevel
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

from classet_spark import (
    CANDIDATE_RULE_VERSION,
    CLUSTER_VERSION,
    FILTER_RULE_VERSION,
    PARSER_VERSION,
    RANKING_POLICY_VERSION,
    SCOPE_RULE_VERSION,
)
from classet_spark.bigquery_input import INPUT_FORMATS, read_input_lines
from classet_spark.intake_export import export_intake
from classet_spark.jobs.parse_filter import (
    THEME_COUNT_POPULATION,
    THEME_COUNT_POPULATION_DETAIL,
    BurstThresholds,
    build_candidates,
    build_daily_tables,
    cluster_candidates,
    deduplicate_articles,
    detect_theme_bursts,
    detect_theme_burst_observations,
    check_theme_count_compatibility,
    load_theme_counts,
    merge_theme_count_baseline,
    normalize_gkg,
    rank_clusters_for_gms,
    select_burst_current_counts,
    summarize_theme_count_history,
)
from classet_spark.verify.interval_quality import build_interval_report, load_intervals, write_report
from classet_spark.verify.policy_diff import build_policy_diff_report, write_policy_diff_report


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description="Parse, reduce, cluster, and validate GDELT GKG archives")
    result.add_argument("--input", nargs="+", required=True, help="Local or HDFS ZIP paths/globs")
    result.add_argument(
        "--input-format", choices=INPUT_FORMATS, default="gdelt-zip",
        help="gdelt-zip reads GKG CSV ZIPs; bigquery-jsonl reads the 13-column BigQuery detail export (JSONL, optionally .gz)",
    )
    result.add_argument("--output", required=True, help="Output base path; a run_id partition is appended")
    result.add_argument("--intervals", type=Path, help="JSON interval and expected-event specification")
    result.add_argument("--report", type=Path, help="Local path for interval quality JSON")
    result.add_argument("--master", help="Spark master, e.g. local[2] or yarn")
    result.add_argument("--run-id", default=None)
    result.add_argument("--shuffle-partitions", type=int, default=24)
    result.add_argument("--baseline-days", type=int, default=28)
    result.add_argument("--minimum-baseline-days", type=int, default=7)
    result.add_argument("--burst-minimum-publishers", type=int, default=2)
    result.add_argument("--burst-minimum-unique-urls", type=int, default=3)
    result.add_argument("--burst-robust-z", type=float, default=3.0)
    result.add_argument("--burst-zero-mad-delta", type=int, default=3)
    result.add_argument(
        "--baseline-theme-counts", nargs="+", default=None,
        help="Parquet paths of earlier runs' daily_theme_counts; supplies burst history so a bounded run can evaluate its own dates",
    )
    result.add_argument(
        "--population-theme-counts", nargs="+", default=None,
        help="Current-day daily_theme_counts of the FULL population (Parquet or JSONL); required to evaluate bursts on a detail export input",
    )
    result.add_argument(
        "--baseline-allow-unversioned", action="store_true",
        help="Accept daily_theme_counts written before provenance columns existed; the run records UNVERSIONED_ALLOWED",
    )
    result.add_argument("--top-per-interval", type=int, default=20)
    result.add_argument(
        "--gms-per-day-cap", type=int, default=2,
        help="Report에서 실제 GMS 후보 집합을 모사할 날짜별 Spark rank 상한",
    )
    result.add_argument(
        "--gms-story-cap", type=int, default=20,
        help="Report에서 실제 GMS 후보 집합을 모사할 실행 전체 상한",
    )
    result.add_argument("--intake-export", help="Local directory for a bounded spark-intake-export.v3 artifact")
    export_group = result.add_mutually_exclusive_group()
    export_group.add_argument(
        "--intake-export-top-n-per-day", type=int, default=100,
        help="Export only the ranked GMS shortlist per day; default 100. Full Parquet remains available.",
    )
    export_group.add_argument(
        "--intake-export-all", action="store_true",
        help="Export every ranked cluster; subject to the hard export safety limit.",
    )
    result.add_argument(
        "--intake-export-writer", choices=["DRIVER_LOCAL"], default="DRIVER_LOCAL",
        help="The current exporter is a bounded driver writer; executor-side writing is not implemented.",
    )
    result.add_argument(
        "--policy-diff-report",
        type=Path,
        help="Local bounded validation only: compare Python and Spark policy fields row-by-row",
    )
    result.add_argument(
        "--skip-data-write",
        action="store_true",
        help="Run transformations and reports without Parquet output (local diagnostics only)",
    )
    return result


def main(argv: list[str] | None = None) -> None:
    args = parser().parse_args(argv)
    if args.intake_export_top_n_per_day <= 0:
        raise ValueError("--intake-export-top-n-per-day must be positive")
    run_id = args.run_id or datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ-") + uuid.uuid4().hex[:8]
    builder = SparkSession.builder.appName(f"classet-gdelt-{run_id}")
    if args.master:
        builder = builder.master(args.master)
    spark = (
        builder
        .config("spark.sql.shuffle.partitions", str(args.shuffle_partitions))
        # Coalesce small shuffle partitions at runtime. This keeps the
        # day-sized run from paying for dozens of tiny tasks while retaining
        # the caller's larger partition budget for month-sized runs.
        .config("spark.sql.adaptive.enabled", "true")
        .config("spark.sql.adaptive.coalescePartitions.enabled", "true")
        .config("spark.sql.adaptive.advisoryPartitionSizeInBytes", str(64 * 1024 * 1024))
        .getOrCreate()
    )
    spark.sparkContext.setLogLevel("WARN")
    started = datetime.now(UTC)
    phase_timings: dict[str, float] = {}

    def timed_action(name: str, action):
        tick = time.perf_counter()
        result = action()
        phase_timings[name] = round((time.perf_counter() - tick) * 1000, 3)
        return result

    try:
        burst_thresholds = BurstThresholds(
            minimum_publishers=args.burst_minimum_publishers,
            minimum_unique_urls=args.burst_minimum_unique_urls,
            robust_z=args.burst_robust_z,
            zero_mad_delta=args.burst_zero_mad_delta,
        )
        # ``lines`` holds one raw TSV string per input row and is the largest
        # cached frame, so in memory it evicts the smaller frames that are read
        # far more often.  On the 2020-04 run that eviction made Spark re-run the
        # gzip+JSON parse three times (three ~8 minute stages, no shuffle, no
        # spill, 72% of a 33 minute job).  Keeping it on disk removes it from
        # that competition; re-reading it is a deserialize, not a re-parse.
        lines = read_input_lines(spark, args.input, args.input_format).persist(StorageLevel.DISK_ONLY)
        article_index, quarantine = normalize_gkg(lines)
        if args.policy_diff_report:
            write_policy_diff_report(
                args.policy_diff_report,
                build_policy_diff_report(article_index, args.input),
            )
        article_index = deduplicate_articles(article_index).persist()
        # A detail export is not the news population: its counts are stamped so
        # the baseline loader refuses them, and bursts need separate population counts.
        population = THEME_COUNT_POPULATION if args.input_format == "gdelt-zip" else THEME_COUNT_POPULATION_DETAIL
        daily_totals, daily_themes, daily_geos = build_daily_tables(article_index, population=population)
        population_counts = load_theme_counts(spark, args.population_theme_counts) if args.population_theme_counts else None
        current_counts, burst_mode = select_burst_current_counts(args.input_format, daily_themes, population_counts)
        baseline_summary = None
        if current_counts is None:
            if args.baseline_theme_counts:
                raise ValueError("POPULATION_THEME_COUNTS_REQUIRED_FOR_DETAIL_INPUT")
            # Schema-only empty frame: candidates keep burstEvidence NOT_EVALUATED.
            observations = detect_theme_burst_observations(
                daily_themes, args.baseline_days, args.minimum_baseline_days, burst_thresholds,
            ).filter(F.lit(False))
        else:
            burst_input = current_counts
            if args.baseline_theme_counts:
                stored = load_theme_counts(spark, args.baseline_theme_counts)
                compatibility = check_theme_count_compatibility(stored, allow_unversioned=args.baseline_allow_unversioned)
                burst_input = merge_theme_count_baseline(current_counts, stored, allow_unversioned=args.baseline_allow_unversioned).persist()
                baseline_summary = {
                    "sources": list(args.baseline_theme_counts),
                    "compatibility": compatibility["status"],
                    "requestedBaselineDays": args.baseline_days,
                    "minimumBaselineDays": args.minimum_baseline_days,
                    **summarize_theme_count_history(burst_input, current_counts),
                }
            observations = detect_theme_burst_observations(
                burst_input, args.baseline_days, args.minimum_baseline_days, burst_thresholds,
                current_dates=current_counts if args.baseline_theme_counts else None,
            )
        observations = observations.persist()
        bursts = observations.filter("isBurst").persist()
        candidates = build_candidates(article_index, bursts, observations).persist()
        clusters = cluster_candidates(candidates).persist()
        ranked_clusters = rank_clusters_for_gms(clusters).persist()

        # Materialize each cached frame exactly once, in order, and time that
        # single action.  The counters used to run after export_intake had
        # already forced the whole DAG, so they measured cache hits: the
        # 2020-04 run reported 43 seconds of phase timing inside a 33 minute
        # transform.  One action per frame keeps the timings honest without
        # doing the work twice.
        line_counts = timed_action(
            "parse_input",
            lambda: lines.agg(
                *([
                    F.countDistinct("sourceArchive").alias("archiveCount"),
                ] if not args.intake_export else []),
                F.sum(F.when(F.col("rowNumber") > 0, 1).otherwise(0)).alias("rawRowCount"),
            ).first(),
        )
        quarantine_count = timed_action("quarantine_count", quarantine.count)
        article_count = timed_action("dedup_count", article_index.count)

        archives: list[dict[str, str]] = []
        archive_count = None
        if args.intake_export:
            archive_started = time.perf_counter()
            archive_rows = lines.select("sourceArchive", "sourceChecksum").distinct().collect()
            archives = [{"name": item["sourceArchive"], "checksum": item["sourceChecksum"]} for item in archive_rows]
            phase_timings["archive_metadata"] = round((time.perf_counter() - archive_started) * 1000, 3)
            archive_count = len({item["name"] for item in archives})
        if archive_count is None:
            archive_count = int(line_counts["archiveCount"] or 0)
        # Everything derived from ``lines`` is now materialized, so the cached
        # copy can go.  Releasing it before this point would make the next
        # action re-read and re-parse the gzip input.
        lines.unpersist()

        burst_count = timed_action("burst_count", bursts.count)
        candidate_count = timed_action("candidate_count", candidates.count)
        cluster_count = timed_action("cluster_count", ranked_clusters.count)

        root = args.output.rstrip("/") + f"/run_id={run_id}"
        if not args.skip_data_write:
            article_index.write.mode("overwrite").partitionBy("eventDate", "stream").parquet(root + "/feature_snapshot")
            quarantine.write.mode("overwrite").parquet(root + "/quarantine")
            daily_totals.write.mode("overwrite").parquet(root + "/daily_totals")
            daily_themes.write.mode("overwrite").parquet(root + "/daily_theme_counts")
            daily_geos.write.mode("overwrite").parquet(root + "/daily_geo_counts")
            bursts.write.mode("overwrite").parquet(root + "/theme_bursts")
            observations.write.mode("overwrite").parquet(root + "/theme_burst_observations")
            candidates.write.mode("overwrite").partitionBy("eventDate", "stream").parquet(root + "/candidates")
            clusters.write.mode("overwrite").partitionBy("eventDate", "stream").parquet(root + "/clusters")
            ranked_clusters.write.mode("overwrite").partitionBy("eventDate", "stream").parquet(root + "/ranked_shortlist")

        # ``observations``/``bursts`` are only needed by build_candidates and the
        # parquet write above, both of which are done.
        observations.unpersist()
        bursts.unpersist()

        intake_manifest = None
        if args.intake_export:
            export_population = "ALL_RANKED_CLUSTERS"
            export_clusters = ranked_clusters
            if not args.intake_export_all:
                export_population = f"TOP_{args.intake_export_top_n_per_day}_PER_DAY"
                export_clusters = ranked_clusters.filter(
                    F.col("sparkRank").isNotNull() & (F.col("sparkRank") <= args.intake_export_top_n_per_day)
                )
            export_started = time.perf_counter()
            intake_manifest = export_intake(
                export_clusters, args.intake_export, run_id=run_id, filter_rule_version=FILTER_RULE_VERSION,
                scope_rule_version=SCOPE_RULE_VERSION, candidate_rule_version=CANDIDATE_RULE_VERSION,
                burst_threshold_version=burst_thresholds.threshold_version,
                ranking_policy_version=RANKING_POLICY_VERSION,
                cluster_version=CLUSTER_VERSION, writer_mode=args.intake_export_writer, archives=archives,
                export_population=export_population,
            )
            phase_timings["intake_export"] = round((time.perf_counter() - export_started) * 1000, 3)

        completed_marker = datetime.now(UTC)
        counters = {
            "runId": run_id,
            "startedAt": started.isoformat(),
            # Keep completedAt as the historical transform-boundary marker.
            # Report timing is recorded separately below.
            "completedAt": completed_marker.isoformat(),
            "parserVersion": PARSER_VERSION,
            "filterRuleVersion": FILTER_RULE_VERSION,
            "clusterVersion": CLUSTER_VERSION,
            "rankingPolicyVersion": RANKING_POLICY_VERSION,
            "burstThresholdVersion": burst_thresholds.threshold_version,
            "burstThresholds": {
                "minimumPublishers": burst_thresholds.minimum_publishers,
                "minimumUniqueUrls": burst_thresholds.minimum_unique_urls,
                "robustZ": burst_thresholds.robust_z,
                "zeroMadDelta": burst_thresholds.zero_mad_delta,
            },
            "inputFormat": args.input_format,
            "themeCountPopulation": population,
            "burstEvaluation": burst_mode,
            "populationThemeCounts": list(args.population_theme_counts or []),
            "archiveCount": archive_count,
            "rawRowCount": int(line_counts["rawRowCount"] or 0),
            "quarantineCount": quarantine_count,
            "articleCountAfterDedup": article_count,
            "candidateCount": candidate_count,
            "clusterCount": cluster_count,
            "burstCount": burst_count,
            "phaseTimingMs": phase_timings,
            "themeCountBaseline": baseline_summary,
            "output": root,
            "dataWriteSkipped": args.skip_data_write,
        }
        # This marker is deliberately after the counter actions above.  The
        # legacy completedAt field remains untouched for compatibility, while
        # transformCompletedAt now measures the complete Spark/counter phase.
        transform_completed = datetime.now(UTC)
        counters.update({
            "transformCompletedAt": transform_completed.isoformat(),
            "transformDurationMs": round((transform_completed - started).total_seconds() * 1000, 3),
            "counterDurationMs": round((transform_completed - completed_marker).total_seconds() * 1000, 3),
        })
        if intake_manifest is not None:
            counters["intakeExport"] = {
                "path": args.intake_export, "artifactHash": intake_manifest["artifactHash"],
                "recordCount": intake_manifest["recordCount"],
                "exportPopulation": intake_manifest["exportPopulation"],
                "canonicalByteCount": intake_manifest["canonicalByteCount"],
            }
        # The report only needs the normalized articles, candidates, and
        # ranked clusters. Release the large upstream caches after their
        # writes/counters have completed so month-sized runs do not retain
        # raw lines, observations, bursts, and pre-ranked clusters together.
        for frame in (lines, observations, bursts, clusters):
            frame.unpersist(blocking=False)
        if args.intervals:
            report_started = datetime.now(UTC)
            report_timer = time.perf_counter()
            report = build_interval_report(
                article_index,
                candidates,
                ranked_clusters,
                load_intervals(args.intervals),
                top_limit=args.top_per_interval, gms_per_day_cap=args.gms_per_day_cap,
                gms_story_cap=args.gms_story_cap,
            )
            report_completed = datetime.now(UTC)
            counters.update({
                "reportStartedAt": report_started.isoformat(),
                "reportCompletedAt": report_completed.isoformat(),
                "reportDurationMs": round((time.perf_counter() - report_timer) * 1000, 3),
                "totalDurationMs": round((report_completed - started).total_seconds() * 1000, 3),
            })
            report.update(counters)
            if not args.report:
                raise ValueError("--report is required with --intervals")
            write_report(args.report, report)
        print(json.dumps(counters, ensure_ascii=False))
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
