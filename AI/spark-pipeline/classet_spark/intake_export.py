"""Deterministic, local-file Spark candidate export.

The data pipeline intentionally does not import this package.  The JSONL and
completion manifest in this module are therefore a small, versioned boundary
rather than an implementation detail of the Spark job.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import uuid
from typing import Any, Iterable


SCHEMA_VERSION = "spark-intake-export.v3"
CANONICALIZATION_VERSION = "canonical-json.v1"
# The exporter is currently a bounded driver writer. Keep the guard active
# regardless of the selected mode so a misleading mode cannot disable it.
INTAKE_EXPORT_MAX_RECORDS = 50_000
INTAKE_EXPORT_MAX_CANONICAL_BYTES = 128 * 1024 * 1024
# Compatibility aliases for callers that imported the previous names.
DRIVER_LOCAL_MAX_RECORDS = INTAKE_EXPORT_MAX_RECORDS
DRIVER_LOCAL_MAX_CANONICAL_BYTES = INTAKE_EXPORT_MAX_CANONICAL_BYTES


class IntakeExportError(ValueError):
    """A bounded artifact could not be completed safely."""


def _reject_float(value: Any) -> None:
    if isinstance(value, float):
        raise IntakeExportError("INTAKE_EXPORT_INVALID")
    if isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str):
                raise IntakeExportError("INTAKE_EXPORT_INVALID")
            _reject_float(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            _reject_float(item)


def canonical_record_bytes(value: dict[str, Any]) -> bytes:
    """The only bytes used to hash a Spark intake record (no trailing LF)."""
    _reject_float(value)
    try:
        return json.dumps(
            value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False,
        ).encode("utf-8")
    except (TypeError, ValueError) as exc:
        raise IntakeExportError("INTAKE_EXPORT_INVALID") from exc


def canonical_sha256(value: dict[str, Any]) -> str:
    return sha256(canonical_record_bytes(value)).hexdigest()


def _json_value(value: Any) -> Any:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return value.isoformat().replace("+00:00", "Z")
    if isinstance(value, date):
        return value.isoformat().replace("+00:00", "Z")
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    return value


def _sort_source_options(options: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_url: dict[str, dict[str, Any]] = {}
    for option in options:
        url = option.get("canonicalUrl")
        if not isinstance(url, str) or not url:
            continue
        existing = by_url.get(url)
        key = (
            not bool(option.get("isTrustedDomain")),
            -int(option.get("representativeScore", option.get("candidateScore", 0))),
            str(option.get("observedAt", "")),
            url,
        )
        if existing is None or key < (
            not bool(existing.get("isTrustedDomain")),
            -int(existing.get("representativeScore", existing.get("candidateScore", 0))),
            str(existing.get("observedAt", "")),
            url,
        ):
            by_url[url] = option
    return sorted(
        by_url.values(),
        key=lambda item: (
            not bool(item.get("isTrustedDomain")), -int(item.get("representativeScore", item.get("candidateScore", 0))),
            str(item.get("observedAt", "")), str(item.get("canonicalUrl", "")),
        ),
    )


def record_from_cluster(row: Any, *, source_option_export_cap: int = 50) -> dict[str, Any]:
    """Make an export record from the member-aggregated cluster row."""
    raw = row.asDict(recursive=True) if hasattr(row, "asDict") else dict(row)
    options = _sort_source_options([_json_value(item) for item in raw.get("sourceOptions", [])])
    option_count = len(options)
    options = options[:source_option_export_cap]
    cluster = {
        "candidateReasons": sorted(set(raw.get("candidateReasonsUnion") or raw.get("candidateReasons") or [])),
        "transmissionChannels": sorted(set(raw.get("transmissionChannelsUnion") or raw.get("transmissionChannels") or [])),
        "burstThemes": sorted(set(raw.get("burstThemesUnion") or raw.get("burstThemes") or [])),
        "burstEvidence": raw.get("burstEvidence") or "NOT_EVALUATED",
        "baselineDaysMax": raw.get("baselineDaysMax"),
        "articleCount": int(raw.get("articleCount") or 0),
        "publisherCount": int(raw.get("publisherCount") or 0),
        "maxCandidateScore": int(raw.get("maxCandidateScore") or raw.get("candidateScore") or 0),
    }
    record = {
        "schemaVersion": SCHEMA_VERSION,
        "runId": str(raw["runId"]),
        "filterRuleVersion": str(raw["filterRuleVersion"]),
        "scopeRuleVersion": str(raw.get("scopeRuleVersion") or "UNSPECIFIED"),
        "candidateRuleVersion": str(raw.get("candidateRuleVersion") or "UNSPECIFIED"),
        "burstThresholdVersion": str(raw.get("burstThresholdVersion") or "UNSPECIFIED"),
        "clusterVersion": str(raw["clusterVersion"]),
        "storyKey": str(raw["storyKey"]),
        "eventDate": _json_value(raw["eventDate"]),
        "streams": sorted(set(raw.get("streams") or ([raw["stream"]] if raw.get("stream") else []))),
        "koreaScopes": sorted(set(raw.get("koreaScopes") or ([raw["koreaScope"]] if raw.get("koreaScope") else []))),
        "sourceOptionCount": option_count,
        "sourceOptionsTruncated": option_count > len(options),
        "cluster": cluster,
        "sourceOptions": options,
    }
    spark_rank = raw.get("sparkRank")
    if spark_rank is not None:
        if isinstance(spark_rank, bool) or not isinstance(spark_rank, int) or spark_rank <= 0:
            raise IntakeExportError("INTAKE_EXPORT_INVALID")
        record["sparkRank"] = spark_rank
    ranking_policy_version = raw.get("rankingPolicyVersion")
    if ranking_policy_version:
        record["rankingPolicyVersion"] = str(ranking_policy_version)
    return record


def _partition_hash(record_hashes: Iterable[str]) -> str:
    return sha256("\n".join(sorted(record_hashes)).encode("ascii")).hexdigest()


def _artifact_hash(partitions: list[dict[str, Any]]) -> str:
    descriptors = [
        {"eventDate": item["eventDate"], "count": item["count"], "partitionHash": item["partitionHash"]}
        for item in sorted(partitions, key=lambda item: item["eventDate"])
    ]
    return canonical_sha256({"partitions": descriptors})


def _iter_rows(clusters: Any) -> Iterable[Any]:
    # The caller bounds the export before this function. One collect is faster
    # than toLocalIterator here because the latter schedules work per partition.
    if hasattr(clusters, "collect"):
        return clusters.collect()
    return iter(clusters)


def export_intake(
    clusters: Any,
    destination: str | Path,
    *,
    run_id: str,
    filter_rule_version: str,
    cluster_version: str,
    scope_rule_version: str,
    candidate_rule_version: str,
    burst_threshold_version: str,
    ranking_policy_version: str | None = None,
    writer_mode: str = "DRIVER_LOCAL",
    source_option_export_cap: int = 50,
    driver_local_max_records: int = INTAKE_EXPORT_MAX_RECORDS,
    driver_local_max_canonical_bytes: int = INTAKE_EXPORT_MAX_CANONICAL_BYTES,
    export_population: str = "ALL_RANKED_CLUSTERS",
    archives: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Write a bounded driver export or no completion marker at all."""
    if writer_mode != "DRIVER_LOCAL" or not 1 <= source_option_export_cap <= 50:
        raise IntakeExportError("INTAKE_EXPORT_WRITER_UNSUPPORTED")
    if (
        not isinstance(export_population, str)
        or not export_population
        or not isinstance(driver_local_max_records, int)
        or driver_local_max_records <= 0
        or not isinstance(driver_local_max_canonical_bytes, int)
        or driver_local_max_canonical_bytes <= 0
    ):
        raise IntakeExportError("INTAKE_EXPORT_INVALID")
    target = Path(destination)
    if target.exists():
        raise IntakeExportError("INTAKE_EXPORT_DESTINATION_EXISTS")
    stage = target.with_name(target.name + ".staging-" + uuid.uuid4().hex)
    bytes_written = 0
    count = 0
    partitions: dict[str, list[tuple[str, bytes]]] = defaultdict(list)
    seen_story_keys: set[str] = set()
    try:
        for row in _iter_rows(clusters):
            raw = row.asDict(recursive=True) if hasattr(row, "asDict") else dict(row)
            raw.update({
                "runId": run_id,
                "filterRuleVersion": filter_rule_version,
                "scopeRuleVersion": scope_rule_version,
                "candidateRuleVersion": candidate_rule_version,
                "burstThresholdVersion": burst_threshold_version,
                "clusterVersion": cluster_version,
            })
            if ranking_policy_version:
                raw["rankingPolicyVersion"] = ranking_policy_version
            record = record_from_cluster(raw, source_option_export_cap=source_option_export_cap)
            story_key = record["storyKey"]
            if story_key in seen_story_keys:
                raise IntakeExportError("INTAKE_EXPORT_INVALID")
            seen_story_keys.add(story_key)
            encoded = canonical_record_bytes(record)
            count += 1
            bytes_written += len(encoded) + 1
            if count > driver_local_max_records or bytes_written > driver_local_max_canonical_bytes:
                raise IntakeExportError("INTAKE_EXPORT_LIMIT_EXCEEDED")
            event_date = record["eventDate"]
            if not isinstance(event_date, str) or len(event_date) != 10:
                raise IntakeExportError("INTAKE_EXPORT_INVALID")
            partitions[event_date].append((canonical_sha256(record), encoded))
        stage.mkdir(parents=True)
        descriptors = []
        for event_date in sorted(partitions):
            folder = stage / f"eventDate={event_date}"
            folder.mkdir()
            data = folder / "part-00000.jsonl"
            with data.open("xb") as stream:
                for _, encoded in sorted(partitions[event_date]):
                    stream.write(encoded + b"\n")
                stream.flush()
                os.fsync(stream.fileno())
            hashes = [item[0] for item in partitions[event_date]]
            descriptors.append({"eventDate": event_date, "count": len(hashes), "partitionHash": _partition_hash(hashes)})
        manifest = {
            "schemaVersion": SCHEMA_VERSION,
            "complete": True,
            "runId": run_id,
            "filterRuleVersion": filter_rule_version,
            "scopeRuleVersion": scope_rule_version,
            "candidateRuleVersion": candidate_rule_version,
            "burstThresholdVersion": burst_threshold_version,
            "rankingPolicyVersion": ranking_policy_version or "UNSPECIFIED",
            "clusterVersion": cluster_version,
            "writerMode": writer_mode,
            "exportPopulation": export_population,
            "canonicalizationVersion": CANONICALIZATION_VERSION,
            "sourceOptionExportCap": source_option_export_cap,
            "recordCount": count,
            "canonicalByteCount": bytes_written,
            "partitions": descriptors,
            "artifactHash": _artifact_hash(descriptors),
            "archives": sorted(archives or [], key=lambda item: (item.get("name", ""), item.get("checksum", ""))),
        }
        manifest_bytes = canonical_record_bytes(manifest) + b"\n"
        with (stage / "completion-manifest.json").open("xb") as stream:
            stream.write(manifest_bytes)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(stage, target)
        return manifest
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise
