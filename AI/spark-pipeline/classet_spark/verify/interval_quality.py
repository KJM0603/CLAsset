"""Interval-level extraction quality reports."""

from __future__ import annotations

from datetime import date
import json
from pathlib import Path
import re
from typing import Any

from pyspark.sql import DataFrame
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
    reports = []
    for interval in intervals:
        start, end = interval["start"], interval["end"]
        articles_in = article_index.filter(F.col("eventDate").between(start, end))
        candidates_in = candidates.filter(F.col("eventDate").between(start, end))
        clusters_in = clusters.filter(F.col("eventDate").between(start, end))
        reason_counts = {
            row["reason"]: row["count"]
            for row in candidates_in.select(F.explode("candidateReasons").alias("reason")).groupBy("reason").count().collect()
        }
        scope_counts = {
            row["koreaScope"]: row["count"]
            for row in candidates_in.groupBy("koreaScope").count().collect()
        }
        checks = []
        for expected in interval.get("expectedEvents", []):
            terms = expected.get("terms") or []
            if not terms:
                raise ValueError(f"expected event {expected.get('id')} requires terms")
            pattern = "(?i)(?:" + "|".join(re.escape(item) for item in terms) + ")"
            corpus = F.concat_ws(" ", "title", "url", F.array_join("themes", " "))
            matches = candidates_in.filter(corpus.rlike(pattern)).count()
            minimum = int(expected.get("minMatches", 1))
            checks.append({
                "eventId": expected.get("id", "unnamed"),
                "terms": terms,
                "matches": matches,
                "minimumMatches": minimum,
                "status": "PASS" if matches >= minimum else "FAIL",
            })
        article_count = articles_in.count()
        candidate_count = candidates_in.count()
        cluster_count = clusters_in.count()
        publishable_clusters = clusters_in.filter(
            F.array_contains("candidateReasons", "DIRECT_KOREA")
            | F.array_contains("candidateReasons", "GLOBAL_TRANSMISSION")
        )
        # The legacy count intentionally follows the representative row.  The
        # intake exporter instead uses all member signals, so expose that
        # denominator explicitly rather than silently changing past reports.
        publishable_clusters_union = clusters_in.filter(
            F.array_contains("candidateReasonsUnion", "DIRECT_KOREA")
            | F.array_contains("candidateReasonsUnion", "GLOBAL_TRANSMISSION")
        )
        context_only_clusters = clusters_in.filter(
            F.array_contains("candidateReasons", "CONTEXT_WATCH")
            & ~F.array_contains("candidateReasons", "DIRECT_KOREA")
            & ~F.array_contains("candidateReasons", "GLOBAL_TRANSMISSION")
        )
        burst_clusters = clusters_in.filter(F.array_contains("candidateReasons", "BURST_THEME"))
        burst_only_clusters = burst_clusters.filter(F.size("candidateReasons") == 1)
        top = [
            _json_value(row.asDict(recursive=True))
            for row in publishable_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl")
            .select(
                "eventDate", "observedAt", "title", "domain", "url", "stream",
                "koreaScope", "candidateReasons", "transmissionChannels", "candidateScore",
                "articleCount", "publisherCount",
            ).limit(top_limit).collect()
        ]
        context_top = [
            _json_value(row.asDict(recursive=True))
            for row in context_only_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl")
            .select(
                "eventDate", "observedAt", "title", "domain", "url", "stream",
                "koreaScope", "candidateReasons", "transmissionChannels", "candidateScore",
                "articleCount", "publisherCount",
            ).limit(top_limit).collect()
        ]
        burst_only_top = [
            _json_value(row.asDict(recursive=True))
            for row in burst_only_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl")
            .select(
                "eventDate", "observedAt", "title", "domain", "url", "stream",
                "koreaScope", "candidateReasons", "burstThemes", "candidateScore",
                "articleCount", "publisherCount",
            ).limit(top_limit).collect()
        ]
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
            "publishableClusterCount": publishable_clusters.count(),
            "publishableClusterCountUnion": publishable_clusters_union.count(),
            "contextWatchOnlyClusterCount": context_only_clusters.count(),
            "burstClusterCount": burst_clusters.count(),
            "burstOnlyClusterCount": burst_only_clusters.count(),
            "publisherCount": candidates_in.select("domain").distinct().count(),
            "reasonCounts": reason_counts,
            "koreaScopeCounts": scope_counts,
            "expectedEventChecks": checks,
            "topCandidates": top,
            "contextWatchTopCandidates": context_top,
            "burstOnlyTopCandidates": burst_only_top,
        })
    return {"reportType": "GDELT_INTERVAL_EXTRACTION_QUALITY", "intervals": reports}


def write_report(path: Path, report: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
