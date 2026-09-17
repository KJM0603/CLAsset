"""Interval-level extraction quality reports."""

from __future__ import annotations

from datetime import date
import json
from pathlib import Path
import re
from typing import Any

from pyspark.sql import DataFrame
from pyspark.sql import Window
from pyspark.sql import functions as F


def load_intervals(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    intervals = payload.get("intervals")
    if not isinstance(intervals, list) or not intervals:
        raise ValueError("interval file must contain a non-empty 'intervals' array")
    for index, item in enumerate(intervals):
        if not isinstance(item, dict) or not all(key in item for key in ("id", "start", "end")):
            raise ValueError(f"intervals[{index}] requires id, start, and end")
        start, end = date.fromisoformat(item["start"]), date.fromisoformat(item["end"])
        if start > end:
            raise ValueError(f"intervals[{index}] start is after end")
    return intervals


def _json_value(value: Any) -> Any:
    if isinstance(value, (date,)):
        return value.isoformat()
    if hasattr(value, "isoformat"):
        return value.isoformat()
    if isinstance(value, dict):
        return {key: _json_value(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_json_value(item) for item in value]
    return value


def build_interval_report(
    article_index: DataFrame,
    candidates: DataFrame,
    clusters: DataFrame,
    intervals: list[dict[str, Any]],
    *,
    top_limit: int = 20,
) -> dict[str, Any]:
    def corpus(frame: DataFrame) -> F.Column:
        columns = [F.col("title"), F.col("url"), F.array_join(F.col("themes"), " ")]
        if "clusterTitles" in frame.columns:
            columns.append(F.array_join(F.col("clusterTitles"), " "))
        if "candidateReasonsUnion" in frame.columns:
            columns.append(F.array_join(F.col("candidateReasonsUnion"), " "))
        return F.concat_ws(" ", *columns)

    def rows(frame: DataFrame, columns: list[str], *, limit: int | None = None) -> list[dict[str, Any]]:
        selected = frame.select(*columns)
        if limit is not None:
            selected = selected.limit(limit)
        return [_json_value(row.asDict(recursive=True)) for row in selected.collect()]

    reports = []
    for interval in intervals:
        start, end = interval["start"], interval["end"]
        # The report reads each interval several times (counts, Top-K rows,
        # expected-event checks, and the random sample).  Persist the bounded
        # interval slices so report generation does not re-read and re-parse
        # the complete Spark lineage for every metric.
        articles_in = article_index.filter(F.col("eventDate").between(start, end)).cache()
        candidates_in = candidates.filter(F.col("eventDate").between(start, end)).cache()
        clusters_in = clusters.filter(F.col("eventDate").between(start, end)).cache()
        article_count = articles_in.count()
        candidate_count = candidates_in.count()
        cluster_count = clusters_in.count()
        reason_counts = {
            row["reason"]: row["count"]
            for row in candidates_in.select(F.explode("candidateReasons").alias("reason")).groupBy("reason").count().collect()
        }
        scope_counts = {
            row["koreaScope"]: row["count"]
            for row in candidates_in.groupBy("koreaScope").count().collect()
        }
        publishable_clusters_union = clusters_in.filter(
            F.array_contains("candidateReasonsUnion", "DIRECT_KOREA")
            | F.array_contains("candidateReasonsUnion", "GLOBAL_TRANSMISSION")
        ).cache()
        publishable_union_count = publishable_clusters_union.count()
        publishable_rank_window = Window.orderBy(
            F.col("candidateScore").desc(), F.col("observedAt").asc(),
            F.col("canonicalUrl").asc(), F.col("storyKey").asc(),
        )
        ranked_publishable = publishable_clusters_union.withColumn(
            "rank", F.row_number().over(publishable_rank_window)
        ).cache()
        # Materialize once because the same ranked frame feeds expected-event
        # checks and the Top-K export.
        ranked_publishable.count()

        checks = []
        for expected in interval.get("expectedEvents", []):
            terms = expected.get("terms") or []
            if not terms:
                raise ValueError(f"expected event {expected.get('id')} requires terms")
            pattern = "(?i)(?:" + "|".join(re.escape(item) for item in terms) + ")"
            candidate_matches = candidates_in.filter(
                F.concat_ws(" ", "title", "url", F.array_join("themes", " ")).rlike(pattern)
            ).count()
            cluster_matches = ranked_publishable.filter(corpus(ranked_publishable).rlike(pattern)).cache()
            top_matches_frame = cluster_matches.filter(F.col("rank") <= top_limit)
            top_matches = top_matches_frame.count()
            best_rank_row = top_matches_frame.agg(F.min("rank").alias("bestRank")).first()
            best_rank = int(best_rank_row["bestRank"]) if best_rank_row and best_rank_row["bestRank"] is not None else None
            minimum = int(expected.get("minMatches", 1))
            checks.append({
                "eventId": expected.get("id", "unnamed"),
                "terms": terms,
                # Keep the old candidate-level count for regression comparison,
                # but make pass/fail about the actual Top-K feed.
                "matches": candidate_matches,
                "clusterMatches": cluster_matches.count(),
                "topMatches": top_matches,
                "bestRank": best_rank,
                "topLimit": top_limit,
                "minimumMatches": minimum,
                "status": "PASS" if top_matches >= minimum else "FAIL",
            })
            cluster_matches.unpersist()
        publishable_clusters = clusters_in.filter(
            F.array_contains("candidateReasons", "DIRECT_KOREA")
            | F.array_contains("candidateReasons", "GLOBAL_TRANSMISSION")
        ).cache()
        publishable_count = publishable_clusters.count()
        context_only_clusters = clusters_in.filter(
            F.array_contains("candidateReasons", "CONTEXT_WATCH")
            & ~F.array_contains("candidateReasons", "DIRECT_KOREA")
            & ~F.array_contains("candidateReasons", "GLOBAL_TRANSMISSION")
        ).cache()
        context_only_count = context_only_clusters.count()
        burst_clusters = clusters_in.filter(F.array_contains("candidateReasons", "BURST_THEME")).cache()
        burst_count = burst_clusters.count()
        burst_only_clusters = burst_clusters.filter(F.size("candidateReasons") == 1).cache()
        burst_only_count = burst_only_clusters.count()
        top = rows(
            ranked_publishable.orderBy("rank"),
            ["rank", "eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "candidateReasonsUnion", "transmissionChannels",
             "candidateScore", "representativeScore", "articleCount", "publisherCount", "storyKey"],
            limit=top_limit,
        )
        context_top = rows(
            context_only_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl"),
            ["eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "transmissionChannels", "candidateScore",
             "articleCount", "publisherCount"],
            limit=top_limit,
        )
        burst_only_top = rows(
            burst_only_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl"),
            ["eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "burstThemes", "candidateScore",
             "articleCount", "publisherCount"],
            limit=top_limit,
        )
        sample_config = interval.get("randomSample") or {}
        random_sample = []
        sample_meta = None
        if sample_config:
            sample_size = int(sample_config.get("size", 50))
            sample_seed = int(sample_config.get("seed", 0))
            if sample_size <= 0:
                raise ValueError(f"interval {interval['id']} randomSample.size must be positive")
            sample_order = Window.orderBy(
                F.sha2(F.concat_ws("|", F.lit(str(sample_seed)), F.col("storyKey")), 256)
            )
            sampled = clusters_in.withColumn("sampleRank", F.row_number().over(sample_order)).filter(
                F.col("sampleRank") <= sample_size
            ).orderBy("sampleRank")
            random_sample = rows(
                sampled,
                ["sampleRank", "storyKey", "eventDate", "observedAt", "title", "domain", "url",
                 "stream", "koreaScope", "candidateReasons", "candidateReasonsUnion",
                 "transmissionChannels", "candidateScore", "articleCount", "publisherCount"],
            )
            sample_meta = {
                "size": sample_size,
                "seed": sample_seed,
                "poolCount": cluster_count,
                "label": "UNLABELED",
                "labelInstructions": "수동 라벨을 채운 뒤 false-positive rate를 계산한다.",
            }
        if checks:
            status = "PASS" if all(item["status"] == "PASS" for item in checks) else "FAIL"
        else:
            status = "REVIEW_REQUIRED" if candidate_count else "FAIL"
        reports.append({
            "id": interval["id"],
            "label": interval.get("label", interval["id"]),
            "start": start,
            "end": end,
            "status": status,
            "articleCount": article_count,
            "candidateCount": candidate_count,
            "candidateReductionPct": round((1 - candidate_count / article_count) * 100, 3) if article_count else None,
            "clusterCount": cluster_count,
            "publishableClusterCount": publishable_count,
            "publishableClusterCountUnion": publishable_union_count,
            "contextWatchOnlyClusterCount": context_only_count,
            "burstClusterCount": burst_count,
            "burstOnlyClusterCount": burst_only_count,
            "publisherCount": candidates_in.select("domain").distinct().count(),
            "reasonCounts": reason_counts,
            "koreaScopeCounts": scope_counts,
            "expectedEventChecks": checks,
            "rankingPolicy": "candidateReasonsUnion_desc_candidateScore_topK",
            "topCandidates": top,
            "contextWatchTopCandidates": context_top,
            "burstOnlyTopCandidates": burst_only_top,
        })
        if sample_meta is not None:
            reports[-1]["randomSample"] = sample_meta
            reports[-1]["randomCandidateSample"] = random_sample
        articles_in.unpersist()
        candidates_in.unpersist()
        clusters_in.unpersist()
        publishable_clusters_union.unpersist()
        ranked_publishable.unpersist()
        publishable_clusters.unpersist()
        context_only_clusters.unpersist()
        burst_clusters.unpersist()
        burst_only_clusters.unpersist()
    return {
        "reportType": "GDELT_INTERVAL_EXTRACTION_QUALITY",
        "rankingPolicy": "candidateReasonsUnion_desc_candidateScore_topK",
        "intervals": reports,
    }


def write_report(path: Path, report: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
