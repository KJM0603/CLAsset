"""Interval-level extraction quality reports."""

from __future__ import annotations

from collections import Counter
from datetime import date
from hashlib import sha256
import json
from pathlib import Path
import re
from typing import Any

from pyspark.sql import DataFrame
from pyspark.sql import Window
from pyspark.sql import functions as F

from classet_spark import RANKING_POLICY_VERSION


REPORT_DRIVER_MAX_RECORDS = 20_000
REPORT_CLUSTER_TITLE_CAP = 10
RANKING_POLICY = "candidateReasonsUnion_filter_candidateScore_desc_topK"
# Diagnostic interval-wide Top-K.  This is intentionally separate from the
# date-scoped operational queue consumed by Python intake below.
GMS_SHORTLIST_POLICY = "sparkRank_eventDate_candidateScore_desc_per_day_cap"
DEFAULT_GMS_PER_DAY_CAP = 2
DEFAULT_GMS_STORY_CAP = 20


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


def _available_columns(frame: DataFrame, columns: list[str]) -> list[str]:
    available = set(frame.columns)
    return [column for column in columns if column in available]


def _collect_bounded(frame: DataFrame, columns: list[str], limit: int = REPORT_DRIVER_MAX_RECORDS) -> list[dict[str, Any]] | None:
    selected = frame.select(*_available_columns(frame, columns)).limit(limit + 1)
    collected = selected.collect()
    if len(collected) > limit:
        return None
    return [_json_value(row.asDict(recursive=True)) for row in collected]


def _interval_predicate(intervals: list[dict[str, Any]]) -> F.Column:
    predicate = F.lit(False)
    for interval in intervals:
        predicate = predicate | F.col("eventDate").between(interval["start"], interval["end"])
    return predicate


def _in_interval(row: dict[str, Any], start: str, end: str) -> bool:
    value = str(row.get("eventDate") or "")[:10]
    return start <= value <= end


def _values(row: dict[str, Any], field: str) -> list[str]:
    value = row.get(field) or []
    if isinstance(value, (list, tuple, set)):
        return [str(item) for item in value if item is not None]
    return [str(value)] if value else []


def _reason_union(row: dict[str, Any]) -> list[str]:
    return sorted(set(_values(row, "candidateReasonsUnion") or _values(row, "candidateReasons")))


def _representative_reasons(row: dict[str, Any]) -> set[str]:
    return set(_values(row, "candidateReasons"))


def _cluster_titles(row: dict[str, Any]) -> list[str]:
    return sorted(set(_values(row, "clusterTitles")))[:REPORT_CLUSTER_TITLE_CAP]


def _text(row: dict[str, Any], *, include_members: bool = False) -> str:
    fields = [row.get("title"), row.get("url"), *_values(row, "themes")]
    if include_members:
        fields.extend(_cluster_titles(row))
    return " ".join(str(value) for value in fields if value)


def _sort_key(row: dict[str, Any]) -> tuple[Any, ...]:
    return (
        -int(row.get("candidateScore") or 0),
        str(row.get("observedAt") or ""),
        str(row.get("canonicalUrl") or row.get("url") or ""),
        str(row.get("storyKey") or ""),
    )


def _ranked(rows: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    result = []
    for rank, row in enumerate(sorted(rows, key=_sort_key)[:limit], start=1):
        item = dict(row)
        item["rank"] = rank
        result.append(item)
    return result


def _gms_shortlist(rows: list[dict[str, Any]], per_day_cap: int, story_cap: int) -> list[dict[str, Any]]:
    """Mirror candidate_intake's Spark-rank ordering for report validation."""
    selected = []
    for row in rows:
        value = row.get("sparkRank")
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0 or value > per_day_cap:
            continue
        selected.append(row)
    return sorted(
        selected,
        key=lambda row: (
            int(row["sparkRank"]), str(row.get("eventDate") or ""), str(row.get("storyKey") or ""),
        ),
    )[:story_cap]


def _select_fields(row: dict[str, Any], fields: list[str]) -> dict[str, Any]:
    return {field: row.get(field) for field in fields}


def _stable_sample(rows: list[dict[str, Any]], seed: int, size: int) -> list[dict[str, Any]]:
    ordered = sorted(
        rows,
        key=lambda row: sha256(f"{seed}|{row.get('storyKey', '')}".encode("utf-8")).hexdigest(),
    )
    result = []
    for rank, row in enumerate(ordered[:size], start=1):
        item = dict(row)
        item["sampleRank"] = rank
        result.append(item)
    return result


def _driver_interval_report(
    article_counts: dict[str, int],
    candidate_rows: list[dict[str, Any]],
    cluster_rows: list[dict[str, Any]],
    intervals: list[dict[str, Any]],
    *,
    top_limit: int,
    gms_per_day_cap: int,
    gms_story_cap: int,
) -> dict[str, Any]:
    candidate_top_fields = [
        "rank", "eventDate", "observedAt", "title", "domain", "url", "stream", "koreaScope",
        "candidateReasons", "candidateReasonsUnion", "transmissionChannels", "candidateScore",
        "representativeScore", "articleCount", "publisherCount", "storyKey", "sparkRank",
    ]
    context_fields = [
        "eventDate", "observedAt", "title", "domain", "url", "stream", "koreaScope",
        "candidateReasons", "candidateReasonsUnion", "transmissionChannels", "candidateScore",
        "articleCount", "publisherCount", "storyKey",
    ]
    burst_fields = [
        "eventDate", "observedAt", "title", "domain", "url", "stream", "koreaScope",
        "candidateReasons", "candidateReasonsUnion", "burstThemes", "burstThemesUnion",
        "candidateScore", "articleCount", "publisherCount", "storyKey",
    ]
    reports = []
    for interval in intervals:
        start, end = interval["start"], interval["end"]
        candidates_in = [row for row in candidate_rows if _in_interval(row, start, end)]
        clusters_in = [row for row in cluster_rows if _in_interval(row, start, end)]
        publishable_union = [
            row for row in clusters_in
            if {"DIRECT_KOREA", "GLOBAL_TRANSMISSION"} & set(_reason_union(row))
        ]
        representative_publishable = [
            row for row in clusters_in
            if {"DIRECT_KOREA", "GLOBAL_TRANSMISSION"} & _representative_reasons(row)
        ]
        context_only = [
            row for row in clusters_in
            if "CONTEXT_WATCH" in _reason_union(row)
            and not ({"DIRECT_KOREA", "GLOBAL_TRANSMISSION"} & set(_reason_union(row)))
        ]
        burst_clusters = [row for row in clusters_in if "BURST_THEME" in _reason_union(row)]
        burst_only = [row for row in burst_clusters if len(_reason_union(row)) == 1]
        top_rows = _ranked(publishable_union, top_limit)
        gms_rows = _gms_shortlist(publishable_union, gms_per_day_cap, gms_story_cap)
        reason_counts = Counter(reason for row in candidates_in for reason in _values(row, "candidateReasons"))
        scope_counts = Counter(str(row.get("koreaScope") or "") for row in candidates_in)
        publisher_count = len({str(row.get("domain") or "") for row in candidates_in if row.get("domain")})
        article_count = sum(
            count for event_date, count in article_counts.items() if start <= event_date <= end
        )

        checks = []
        for expected in interval.get("expectedEvents", []):
            terms = expected.get("terms") or []
            if not terms:
                raise ValueError(f"expected event {expected.get('id')} requires terms")
            pattern = re.compile("(?:" + "|".join(re.escape(item) for item in terms) + ")", re.IGNORECASE)
            candidate_matches = sum(1 for row in candidates_in if pattern.search(_text(row)))
            representative_matches = [row for row in publishable_union if pattern.search(_text(row))]
            member_matches = [row for row in publishable_union if pattern.search(_text(row, include_members=True))]
            top_matches = [row for row in top_rows if pattern.search(_text(row))]
            top_member_matches = [row for row in top_rows if pattern.search(_text(row, include_members=True))]
            gms_matches = [row for row in gms_rows if pattern.search(_text(row))]
            gms_member_matches = [row for row in gms_rows if pattern.search(_text(row, include_members=True))]
            minimum = int(expected.get("minMatches", 1))
            top_status = "PASS" if len(top_matches) >= minimum else "FAIL"
            gms_status = "PASS" if len(gms_matches) >= minimum else "FAIL"
            checks.append({
                "eventId": expected.get("id", "unnamed"),
                "terms": terms,
                "matches": candidate_matches,
                "clusterMatches": len(representative_matches),
                "clusterMatchesAnyMember": len(member_matches),
                "topMatches": len(top_matches),
                "topMatchesAnyMember": len(top_member_matches),
                "bestRank": min((row["rank"] for row in top_matches), default=None),
                "gmsMatches": len(gms_matches),
                "gmsMatchesAnyMember": len(gms_member_matches),
                "gmsBestRank": min((int(row["sparkRank"]) for row in gms_matches), default=None),
                "topLimit": top_limit,
                "gmsPerDayCap": gms_per_day_cap,
                "gmsStoryCap": gms_story_cap,
                "minimumMatches": minimum,
                "matchCorpus": "REPRESENTATIVE_TITLE_URL_THEMES",
                "memberMatchCorpus": "REPRESENTATIVE_PLUS_CAPPED_CLUSTER_TITLES",
                "topStatus": top_status,
                "gmsStatus": gms_status,
                "status": gms_status,
            })

        sample_config = interval.get("randomSample") or {}
        random_sample = []
        sample_meta = None
        if sample_config:
            sample_size = int(sample_config.get("size", 50))
            sample_seed = int(sample_config.get("seed", 0))
            sample_pool_name = str(sample_config.get("pool", "ALL")).upper()
            if sample_size <= 0:
                raise ValueError(f"interval {interval['id']} randomSample.size must be positive")
            if sample_pool_name not in {"ALL", "PUBLISHABLE_UNION"}:
                raise ValueError(f"interval {interval['id']} randomSample.pool must be ALL or PUBLISHABLE_UNION")
            sample_pool = clusters_in if sample_pool_name == "ALL" else publishable_union
            random_sample = [
                _select_fields(row, [
                    "sampleRank", "storyKey", "eventDate", "observedAt", "title", "domain", "url",
                    "stream", "koreaScope", "candidateReasons", "candidateReasonsUnion",
                    "transmissionChannels", "candidateScore", "articleCount", "publisherCount",
                ])
                for row in _stable_sample(sample_pool, sample_seed, sample_size)
            ]
            sample_meta = {
                "size": sample_size,
                "seed": sample_seed,
                "pool": sample_pool_name,
                "poolCount": len(sample_pool),
                "label": "UNLABELED",
                "labelInstructions": "수동 라벨을 채운 뒤 false-positive rate를 계산한다.",
            }

        status = "PASS" if checks and all(item["status"] == "PASS" for item in checks) else (
            "FAIL" if checks else ("REVIEW_REQUIRED" if candidates_in else "FAIL")
        )
        reports.append({
            "id": interval["id"],
            "label": interval.get("label", interval["id"]),
            "start": start,
            "end": end,
            "status": status,
            "articleCount": article_count,
            "candidateCount": len(candidates_in),
            "candidateReductionPct": round((1 - len(candidates_in) / article_count) * 100, 3) if article_count else None,
            "clusterCount": len(clusters_in),
            "publishableClusterCount": len(representative_publishable),
            "publishableClusterCountUnion": len(publishable_union),
            "contextWatchOnlyClusterCount": len(context_only),
            "burstClusterCount": len(burst_clusters),
            "burstOnlyClusterCount": len(burst_only),
            "publisherCount": publisher_count,
            "reasonCounts": dict(reason_counts),
            "koreaScopeCounts": dict(scope_counts),
            "expectedEventChecks": checks,
            "rankingPolicy": RANKING_POLICY,
            "gmsRankingPolicy": GMS_SHORTLIST_POLICY,
            "gmsRankingPolicyVersion": RANKING_POLICY_VERSION,
            "gmsPerDayCap": gms_per_day_cap,
            "gmsStoryCap": gms_story_cap,
            "topCandidates": [_select_fields(row, candidate_top_fields) for row in top_rows],
            "gmsCandidates": [_select_fields(row, [
                "sparkRank", "eventDate", "observedAt", "title", "domain", "url", "stream", "koreaScope",
                "candidateReasons", "candidateReasonsUnion", "transmissionChannels", "candidateScore",
                "representativeScore", "articleCount", "publisherCount", "storyKey",
            ]) for row in gms_rows],
            "contextWatchTopCandidates": [
                _select_fields(row, context_fields)
                for row in sorted(context_only, key=_sort_key)[:top_limit]
            ],
            "burstOnlyTopCandidates": [
                _select_fields(row, burst_fields)
                for row in sorted(burst_only, key=_sort_key)[:top_limit]
            ],
        })
        if sample_meta is not None:
            reports[-1]["randomSample"] = sample_meta
            reports[-1]["randomCandidateSample"] = random_sample
    return {
        "reportType": "GDELT_INTERVAL_EXTRACTION_QUALITY",
        "rankingPolicy": RANKING_POLICY,
        "intervals": reports,
    }


def build_interval_report(
    article_index: DataFrame,
    candidates: DataFrame,
    clusters: DataFrame,
    intervals: list[dict[str, Any]],
    *,
    top_limit: int = 20,
    gms_per_day_cap: int = DEFAULT_GMS_PER_DAY_CAP,
    gms_story_cap: int = DEFAULT_GMS_STORY_CAP,
) -> dict[str, Any]:
    """Build a report with a bounded driver path and a Spark fallback.

    Candidates and clusters are already reduced datasets.  Collecting up to
    ``REPORT_DRIVER_MAX_RECORDS`` avoids dozens of tiny Spark jobs on local
    Windows runs.  The large-data fallback preserves the distributed path.
    ``gms_per_day_cap`` mirrors the default downstream intake cap so the
    expected-event status also describes the candidates that can reach GMS.
    """
    if gms_per_day_cap <= 0:
        raise ValueError("gms_per_day_cap must be positive")
    if gms_story_cap <= 0:
        raise ValueError("gms_story_cap must be positive")
    # Callers normally pass ranked clusters. Keep the bounded driver path
    # deterministic when a pre-ranking cluster frame is supplied instead of
    # silently turning every GMS check into a false FAIL.
    if "sparkRank" not in clusters.columns:
        from classet_spark.jobs.parse_filter import rank_clusters_for_gms

        clusters = rank_clusters_for_gms(clusters)
    article_counts = {
        str(row["eventDate"]): int(row["count"])
        for row in article_index.filter(_interval_predicate(intervals)).groupBy("eventDate").count().collect()
    }
    candidate_rows = _collect_bounded(
        candidates.filter(_interval_predicate(intervals)),
        ["eventDate", "observedAt", "title", "domain", "url", "canonicalUrl", "themes", "koreaScope",
         "candidateReasons", "candidateReasonsUnion", "transmissionChannels", "transmissionChannelsUnion",
         "burstThemes", "burstThemesUnion", "candidateScore", "representativeScore", "articleCount",
         "publisherCount", "storyKey", "clusterTitles", "sparkRank"],
    )
    cluster_rows = _collect_bounded(
        clusters.filter(_interval_predicate(intervals)),
        ["eventDate", "observedAt", "title", "domain", "url", "canonicalUrl", "themes", "stream", "koreaScope",
         "candidateReasons", "candidateReasonsUnion", "transmissionChannels", "transmissionChannelsUnion",
         "burstThemes", "burstThemesUnion", "candidateScore", "representativeScore", "articleCount",
         "publisherCount", "storyKey", "clusterTitles", "sparkRank"],
    )
    if candidate_rows is not None and cluster_rows is not None:
        return _driver_interval_report(
            article_counts, candidate_rows, cluster_rows, intervals,
            top_limit=top_limit, gms_per_day_cap=gms_per_day_cap, gms_story_cap=gms_story_cap,
        )
    return _build_interval_report_spark(
        article_index, candidates, clusters, intervals,
        top_limit=top_limit, gms_per_day_cap=gms_per_day_cap, gms_story_cap=gms_story_cap,
    )


def _build_interval_report_spark(
    article_index: DataFrame,
    candidates: DataFrame,
    clusters: DataFrame,
    intervals: list[dict[str, Any]],
    *,
    top_limit: int = 20,
    gms_per_day_cap: int = DEFAULT_GMS_PER_DAY_CAP,
    gms_story_cap: int = DEFAULT_GMS_STORY_CAP,
) -> dict[str, Any]:
    def corpus(frame: DataFrame) -> F.Column:
        # The pass/fail corpus follows the representative article that is
        # actually exposed to the downstream feed. Member-title evidence is
        # reported only by the bounded driver path.
        return F.concat_ws(" ", F.col("title"), F.col("url"), F.array_join(F.col("themes"), " "))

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
        )
        publishable_union_count = publishable_clusters_union.count()
        if "sparkRank" not in clusters_in.columns:
            date_rank_window = Window.partitionBy("eventDate").orderBy(
                F.col("candidateScore").desc(), F.col("observedAt").asc(),
                F.col("canonicalUrl").asc(), F.col("storyKey").asc(),
            )
            publishable_clusters_union = publishable_clusters_union.withColumn(
                "sparkRank", F.row_number().over(date_rank_window).cast("int")
            )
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
        gms_shortlist = ranked_publishable.filter(
            F.col("sparkRank").between(1, gms_per_day_cap)
        ).orderBy("sparkRank", "eventDate", "storyKey").limit(gms_story_cap).cache()
        gms_shortlist.count()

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
            gms_matches_frame = gms_shortlist.filter(corpus(gms_shortlist).rlike(pattern)).cache()
            gms_matches = gms_matches_frame.count()
            gms_best_rank_row = gms_matches_frame.agg(F.min("sparkRank").alias("gmsBestRank")).first()
            gms_best_rank = int(gms_best_rank_row["gmsBestRank"]) if gms_best_rank_row and gms_best_rank_row["gmsBestRank"] is not None else None
            minimum = int(expected.get("minMatches", 1))
            top_status = "PASS" if top_matches >= minimum else "FAIL"
            gms_status = "PASS" if gms_matches >= minimum else "FAIL"
            checks.append({
                "eventId": expected.get("id", "unnamed"),
                "terms": terms,
                # Keep the old candidate-level count for regression comparison,
                # but make pass/fail about the actual Top-K feed.
                "matches": candidate_matches,
                "clusterMatches": cluster_matches.count(),
                "topMatches": top_matches,
                "bestRank": best_rank,
                "gmsMatches": gms_matches,
                "gmsBestRank": gms_best_rank,
                "gmsPerDayCap": gms_per_day_cap,
                "topLimit": top_limit,
                "minimumMatches": minimum,
                "topStatus": top_status,
                "gmsStatus": gms_status,
                "status": gms_status,
            })
            cluster_matches.unpersist()
            gms_matches_frame.unpersist()
        publishable_clusters = clusters_in.filter(
            F.array_contains("candidateReasons", "DIRECT_KOREA")
            | F.array_contains("candidateReasons", "GLOBAL_TRANSMISSION")
        ).cache()
        publishable_count = publishable_clusters.count()
        context_only_clusters = clusters_in.filter(
            F.array_contains("candidateReasonsUnion", "CONTEXT_WATCH")
            & ~F.array_contains("candidateReasonsUnion", "DIRECT_KOREA")
            & ~F.array_contains("candidateReasonsUnion", "GLOBAL_TRANSMISSION")
        ).cache()
        context_only_count = context_only_clusters.count()
        burst_clusters = clusters_in.filter(F.array_contains("candidateReasonsUnion", "BURST_THEME")).cache()
        burst_count = burst_clusters.count()
        burst_only_clusters = burst_clusters.filter(F.size("candidateReasonsUnion") == 1).cache()
        burst_only_count = burst_only_clusters.count()
        top = rows(
            ranked_publishable.orderBy("rank"),
            ["rank", "eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "candidateReasonsUnion", "transmissionChannels",
             "candidateScore", "representativeScore", "articleCount", "publisherCount", "storyKey", "sparkRank"],
            limit=top_limit,
        )
        gms_top = rows(
            gms_shortlist.orderBy("sparkRank", "eventDate", "storyKey"),
            ["sparkRank", "eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "candidateReasonsUnion", "transmissionChannels",
             "candidateScore", "representativeScore", "articleCount", "publisherCount", "storyKey"],
        )
        context_top = rows(
            context_only_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl"),
            ["eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "candidateReasonsUnion", "transmissionChannels", "candidateScore",
             "articleCount", "publisherCount"],
            limit=top_limit,
        )
        burst_only_top = rows(
            burst_only_clusters.orderBy(F.col("candidateScore").desc(), "observedAt", "canonicalUrl"),
            ["eventDate", "observedAt", "title", "domain", "url", "stream",
             "koreaScope", "candidateReasons", "candidateReasonsUnion", "burstThemes", "burstThemesUnion", "candidateScore",
             "articleCount", "publisherCount"],
            limit=top_limit,
        )
        sample_config = interval.get("randomSample") or {}
        random_sample = []
        sample_meta = None
        if sample_config:
            sample_size = int(sample_config.get("size", 50))
            sample_seed = int(sample_config.get("seed", 0))
            sample_pool_name = str(sample_config.get("pool", "ALL")).upper()
            if sample_size <= 0:
                raise ValueError(f"interval {interval['id']} randomSample.size must be positive")
            if sample_pool_name not in {"ALL", "PUBLISHABLE_UNION"}:
                raise ValueError(f"interval {interval['id']} randomSample.pool must be ALL or PUBLISHABLE_UNION")
            sample_pool = clusters_in if sample_pool_name == "ALL" else publishable_clusters_union
            sample_pool_count = sample_pool.count()
            sample_order = Window.orderBy(
                F.sha2(F.concat_ws("|", F.lit(str(sample_seed)), F.col("storyKey")), 256)
            )
            sampled = sample_pool.withColumn("sampleRank", F.row_number().over(sample_order)).filter(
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
                "pool": sample_pool_name,
                "poolCount": sample_pool_count,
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
            "rankingPolicy": RANKING_POLICY,
            "gmsRankingPolicy": GMS_SHORTLIST_POLICY,
            "gmsRankingPolicyVersion": RANKING_POLICY_VERSION,
            "gmsPerDayCap": gms_per_day_cap,
            "gmsStoryCap": gms_story_cap,
            "topCandidates": top,
            "gmsCandidates": gms_top,
            "contextWatchTopCandidates": context_top,
            "burstOnlyTopCandidates": burst_only_top,
        })
        if sample_meta is not None:
            reports[-1]["randomSample"] = sample_meta
            reports[-1]["randomCandidateSample"] = random_sample
        articles_in.unpersist()
        candidates_in.unpersist()
        clusters_in.unpersist()
        ranked_publishable.unpersist()
        gms_shortlist.unpersist()
        publishable_clusters.unpersist()
        context_only_clusters.unpersist()
        burst_clusters.unpersist()
        burst_only_clusters.unpersist()
    return {
        "reportType": "GDELT_INTERVAL_EXTRACTION_QUALITY",
        "rankingPolicy": RANKING_POLICY,
        "intervals": reports,
    }


def write_report(path: Path, report: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
