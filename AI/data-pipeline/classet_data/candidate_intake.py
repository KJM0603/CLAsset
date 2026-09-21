"""Verify a Spark intake export and make deterministic historical candidates."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import date
from hashlib import sha256
from importlib.resources import files
import json
import os
from pathlib import Path
import shutil
from typing import Any
from urllib.parse import urlsplit
import uuid

from .delivery import DeliveryError, safe_url
from .major_news_gate import (DEFAULT_MIN_ARTICLES, DEFAULT_MIN_PUBLISHERS,
                              validate_limits, volume_rejection)


SCHEMA_VERSION = "spark-intake-export.v3"
LEGACY_SCHEMA_VERSION = "spark-intake-export.v2"
SUPPORTED_SCHEMA_VERSIONS = {SCHEMA_VERSION, LEGACY_SCHEMA_VERSION}
CANDIDATE_SCHEMA_VERSION = "news-candidates.v1"
CANONICALIZATION_VERSION = "canonical-json.v1"
INTAKE_POLICY_VERSION = "intake-policy.v4-ranked-cap"
MAX_INTAKE_RECORDS = 50_000
MAX_INTAKE_CANONICAL_BYTES = 128 * 1024 * 1024
# Ordering semantics this reader understands, pinned in lockstep with
# classet_spark.RANKING_RULE_VERSION.  An export ranked by any other ordering
# is refused rather than silently consumed in the wrong order.
RANKING_RULE_VERSION = "korea-date"
FALLBACK_OPTION_CAP = 5


class CandidateIntakeError(ValueError):
    pass


def _require(condition: bool, code: str) -> None:
    if not condition:
        raise CandidateIntakeError(code)


def _reject_float(value: Any) -> None:
    if isinstance(value, float):
        raise CandidateIntakeError("INTAKE_EXPORT_INVALID")
    if isinstance(value, dict):
        for key, item in value.items():
            _require(isinstance(key, str), "INTAKE_EXPORT_INVALID")
            _reject_float(item)
    elif isinstance(value, list):
        for item in value:
            _reject_float(item)


def canonical_record_bytes(value: dict[str, Any]) -> bytes:
    _reject_float(value)
    try:
        return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    except (TypeError, ValueError) as exc:
        raise CandidateIntakeError("INTAKE_EXPORT_INVALID") from exc


def canonical_sha256(value: dict[str, Any]) -> str:
    return sha256(canonical_record_bytes(value)).hexdigest()


def _read_json(path: Path, code: str) -> dict[str, Any]:
    try:
        raw = path.read_text(encoding="utf-8")
        value = json.loads(raw)
    except (OSError, json.JSONDecodeError) as exc:
        raise CandidateIntakeError(code) from exc
    _require(isinstance(value, dict), code)
    return value


def _partition_hash(record_hashes: list[str]) -> str:
    return sha256("\n".join(sorted(record_hashes)).encode("ascii")).hexdigest()


def _artifact_hash(partitions: list[dict[str, Any]]) -> str:
    descriptors = [
        {"eventDate": part["eventDate"], "count": part["count"], "partitionHash": part["partitionHash"]}
        for part in sorted(partitions, key=lambda item: item["eventDate"])
    ]
    return canonical_sha256({"partitions": descriptors})


def load_export(
    directory: str | Path, *, max_records: int = MAX_INTAKE_RECORDS,
    max_canonical_bytes: int = MAX_INTAKE_CANONICAL_BYTES,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Fail closed on missing completion markers, malformed JSONL, or hash drift."""
    _require(isinstance(max_records, int) and max_records > 0, "INTAKE_EXPORT_INVALID")
    _require(isinstance(max_canonical_bytes, int) and max_canonical_bytes > 0, "INTAKE_EXPORT_INVALID")
    root = Path(directory)
    _require(root.is_dir() and not root.is_symlink(), "INTAKE_EXPORT_INVALID")
    manifest = _read_json(root / "completion-manifest.json", "INTAKE_EXPORT_INVALID")
    schema_version = manifest.get("schemaVersion")
    _require(
        schema_version in SUPPORTED_SCHEMA_VERSIONS
        and manifest.get("complete") is True
        and manifest.get("canonicalizationVersion") == CANONICALIZATION_VERSION,
        "INTAKE_EXPORT_INVALID",
    )
    export_population = manifest.get("exportPopulation", "ALL_RANKED_CLUSTERS")
    _require(isinstance(export_population, str) and export_population, "INTAKE_EXPORT_INVALID")
    listed = manifest.get("partitions")
    _require(isinstance(listed, list) and isinstance(manifest.get("recordCount"), int), "INTAKE_EXPORT_INVALID")
    _require(manifest["recordCount"] >= 0, "INTAKE_EXPORT_INVALID")
    _require(manifest["recordCount"] <= max_records, "INTAKE_EXPORT_LIMIT_EXCEEDED")
    declared_bytes = manifest.get("canonicalByteCount")
    if declared_bytes is not None:
        _require(isinstance(declared_bytes, int) and declared_bytes >= 0, "INTAKE_EXPORT_INVALID")
        _require(declared_bytes <= max_canonical_bytes, "INTAKE_EXPORT_LIMIT_EXCEEDED")
    expected = {item.get("eventDate"): item for item in listed if isinstance(item, dict)}
    _require(len(expected) == len(listed), "INTAKE_EXPORT_INVALID")
    records: list[dict[str, Any]] = []
    hash_groups: dict[str, list[str]] = defaultdict(list)
    canonical_bytes = 0
    for file in sorted(root.rglob("*.jsonl")):
        _require(file.parent.parent == root and file.parent.name.startswith("eventDate="), "INTAKE_EXPORT_INVALID")
        partition = file.parent.name.partition("=")[2]
        _require(partition in expected, "INTAKE_EXPORT_INVALID")
        try:
            with file.open("rb") as stream:
                for raw in stream:
                    _require(raw.endswith(b"\n") and not raw.endswith(b"\n\n"), "INTAKE_EXPORT_INVALID")
                    line = raw[:-1]
                    _require(bool(line), "INTAKE_EXPORT_INVALID")
                    value = json.loads(line.decode("utf-8"))
                    _require(isinstance(value, dict), "INTAKE_EXPORT_INVALID")
                    encoded = canonical_record_bytes(value)
                    _require(encoded == line, "INTAKE_EXPORT_INVALID")
                    canonical_bytes += len(line) + 1
                    _require(len(records) < max_records and canonical_bytes <= max_canonical_bytes, "INTAKE_EXPORT_LIMIT_EXCEEDED")
                    _require(value.get("schemaVersion") == schema_version and value.get("eventDate") == partition, "INTAKE_EXPORT_INVALID")
                    manifest_ranking_policy = manifest.get("rankingPolicyVersion")
                    # v2 exports predate ranking metadata. Only enforce the
                    # per-record stamp when the manifest actually declares
                    # one; v3 exports remain fail-closed.
                    if manifest_ranking_policy and manifest_ranking_policy != "UNSPECIFIED":
                        _require(value.get("rankingPolicyVersion") == manifest_ranking_policy, "INTAKE_EXPORT_INVALID")
                    records.append(value)
                    hash_groups[partition].append(sha256(encoded).hexdigest())
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise CandidateIntakeError("INTAKE_EXPORT_INVALID") from exc
    actual_parts = []
    for event_date, hashes in sorted(hash_groups.items()):
        actual_parts.append({"eventDate": event_date, "count": len(hashes), "partitionHash": _partition_hash(hashes)})
    _require(actual_parts == sorted(listed, key=lambda item: item["eventDate"]), "INTAKE_EXPORT_INVALID")
    _require(len(records) == manifest["recordCount"] and _artifact_hash(actual_parts) == manifest.get("artifactHash"), "INTAKE_EXPORT_INVALID")
    story_keys = [row.get("storyKey") for row in records]
    _require(all(isinstance(item, str) and item for item in story_keys) and len(set(story_keys)) == len(story_keys), "INTAKE_EXPORT_INVALID")
    ranked_by_date: dict[str, list[int]] = defaultdict(list)
    for record in records:
        spark_rank = record.get("sparkRank")
        if spark_rank is None:
            continue
        if isinstance(spark_rank, bool) or not isinstance(spark_rank, int) or spark_rank <= 0:
            raise CandidateIntakeError("RANKING_METADATA_INVALID")
        ranked_by_date[record["eventDate"]].append(spark_rank)
    for ranks in ranked_by_date.values():
        if sorted(ranks) != list(range(1, len(ranks) + 1)):
            raise CandidateIntakeError("RANKING_METADATA_INVALID")
    return records, manifest


def _host(value: str) -> str:
    try:
        parsed = urlsplit(value)
        _require(parsed.scheme in {"http", "https"} and bool(parsed.hostname) and not parsed.username and not parsed.password, "SOURCE_DOMAIN_MISMATCH")
        return parsed.hostname.encode("idna").decode("ascii").casefold().rstrip(".")
    except (UnicodeError, ValueError) as exc:
        raise CandidateIntakeError("SOURCE_DOMAIN_MISMATCH") from exc


def _domain(value: Any) -> str:
    _require(isinstance(value, str) and value.strip(), "SOURCE_DOMAIN_MISMATCH")
    try:
        return value.strip().rstrip(".").encode("idna").decode("ascii").casefold()
    except UnicodeError as exc:
        raise CandidateIntakeError("SOURCE_DOMAIN_MISMATCH") from exc


def _denied(host: str, domains: set[str]) -> bool:
    return any(host == domain or host.endswith("." + domain) for domain in domains)


def _denylist() -> set[str]:
    try:
        raw = files("classet_data").joinpath("candidate_denylist.v1.json").read_text(encoding="utf-8")
        value = json.loads(raw)
        domains = value["domains"]
        _require(isinstance(domains, list), "INTAKE_EXPORT_INVALID")
        return {_domain(item) for item in domains}
    except (OSError, KeyError, json.JSONDecodeError) as exc:
        raise CandidateIntakeError("INTAKE_EXPORT_INVALID") from exc


def _source_options(record: dict[str, Any], denied_domains: set[str]) -> tuple[list[dict[str, Any]], str | None]:
    options = record.get("sourceOptions")
    _require(isinstance(options, list), "INTAKE_EXPORT_INVALID")
    kept = []
    mismatch = False
    unsafe = False
    for option in options:
        _require(isinstance(option, dict), "INTAKE_EXPORT_INVALID")
        canonical = option.get("canonicalUrl")
        raw_url = option.get("url")
        _require(isinstance(canonical, str) and isinstance(raw_url, str), "INTAKE_EXPORT_INVALID")
        # The handoff validator and the Spring importer refuse URLs whose query names
        # look like credentials (``?key=`` is an article id on some sites).  Such a
        # source can never be published, so it must not reach GMS and spend credits.
        try:
            safe_url(canonical)
            safe_url(raw_url)
        except DeliveryError:
            unsafe = True
            continue
        try:
            host, domain = _host(canonical), _domain(option.get("domain"))
        except CandidateIntakeError:
            mismatch = True
            continue
        if not (host == domain or host.endswith("." + domain)):
            mismatch = True
            continue
        if _denied(host, denied_domains):
            continue
        language = option.get("sourceLanguage")
        normalized_language = language.strip().casefold() if isinstance(language, str) else ""
        option = {**option, "sourceLanguage": normalized_language if normalized_language and normalized_language != "unknown" else "und"}
        kept.append(option)
        if len(kept) == FALLBACK_OPTION_CAP:
            break
    if kept:
        return kept, None
    if mismatch:
        return [], "SOURCE_DOMAIN_MISMATCH"
    if unsafe:
        return [], "UNSAFE_SOURCE_URL"
    return [], "SOURCE_OPTIONS_TRUNCATED_AFTER_DENY" if record.get("sourceOptionsTruncated") else "DENIED_DOMAIN"


def _entry_without_hash(entry: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in entry.items() if key != "candidateEntrySha256"}


def _entry_from_record(record: dict[str, Any], options: list[dict[str, Any]], rank: int) -> dict[str, Any]:
    cluster = record["cluster"]
    entry = {
        "storyKey": record["storyKey"], "eventDate": record["eventDate"], "candidateSource": "SPARK_INTAKE",
        "sourceOptions": options,
        "selection": {
            "rank": rank, "intakePolicyVersion": INTAKE_POLICY_VERSION,
            "scoreRank": record.get("sparkRank"),
            "rankSource": "SPARK_DATE_RANK" if record.get("sparkRank") is not None else "PYTHON_FALLBACK",
            "features": {
                "publisherCount": cluster.get("publisherCount", 0), "articleCount": cluster.get("articleCount", 0),
                "burstEvidence": cluster.get("burstEvidence", "NOT_EVALUATED"),
                "trusted": bool(options[0].get("isTrustedDomain")), "maxCandidateScore": cluster.get("maxCandidateScore", 0),
            },
        },
    }
    return {**entry, "candidateEntrySha256": canonical_sha256(entry)}


def _rank_key(record: dict[str, Any], options: list[dict[str, Any]]) -> tuple[Any, ...]:
    cluster = record["cluster"]
    spark_rank = record.get("sparkRank")
    if isinstance(spark_rank, int) and not isinstance(spark_rank, bool) and spark_rank > 0:
        return (0, spark_rank, str(record["eventDate"]), str(record["storyKey"]))
    return (
        1,
        -int(cluster.get("publisherCount") or 0),
        0 if cluster.get("burstEvidence") == "CONFIRMED" else 1,
        -int(cluster.get("articleCount") or 0),
        0 if bool(options[0].get("isTrustedDomain")) else 1,
        -int(cluster.get("maxCandidateScore") or 0),
        str(options[0].get("observedAt") or ""), str(options[0].get("canonicalUrl") or ""), str(record["storyKey"]),
    )


def market_context_sha256(context: dict[str, Any]) -> str:
    try:
        return sha256(json.dumps(context, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")).hexdigest()
    except (TypeError, ValueError) as exc:
        raise CandidateIntakeError("MARKET_CONTEXT_INVALID") from exc


def load_market_context(path: str | Path, *, start: str | None = None, end: str | None = None) -> tuple[dict[str, Any], str]:
    context = _read_json(Path(path), "MARKET_CONTEXT_INVALID")
    _require(context.get("schemaVersion") == "market-context.v1" and context.get("analysisMode") == "RETROSPECTIVE_BACKTEST" and context.get("retrospective") is True, "MARKET_CONTEXT_INVALID")
    for name in ("analysisAsOfAt", "financialDataAsOfAt", "financialDataVersion", "dayRankPolicyVersion"):
        _require(isinstance(context.get(name), str) and context[name], "MARKET_CONTEXT_INVALID")
    _require(context["analysisAsOfAt"] == context["financialDataAsOfAt"], "MARKET_CONTEXT_INVALID")
    interval, coverage, days = context.get("interval"), context.get("coverage"), context.get("days")
    _require(isinstance(interval, dict) and isinstance(coverage, dict) and isinstance(days, list), "MARKET_CONTEXT_INVALID")
    _require(all(isinstance(item, dict) and isinstance(item.get("date"), str) and item.get("eventDayRank") in {"LARGEST_POSITIVE", "LARGEST_NEGATIVE", "CALM_CONTROL", "ORDINARY", "NON_TRADING_DAY"} for item in days), "MARKET_CONTEXT_INVALID")
    if start and end:
        _require(coverage.get("startDate", "") <= start <= end <= coverage.get("endDate", ""), "MARKET_CONTEXT_INVALID")
    return context, market_context_sha256(context)


def create_candidates(
    intake_export: str | Path, output: str | Path, *, analysis_mode: str, start: str, end: str,
    market_context: str | Path | None, limit: int, per_day_cap: int,
    min_publishers: int = DEFAULT_MIN_PUBLISHERS, min_articles: int = DEFAULT_MIN_ARTICLES,
) -> dict[str, Any]:
    try:
        validate_limits(min_publishers, min_articles)
    except ValueError as exc:
        raise CandidateIntakeError(str(exc)) from exc
    _require(analysis_mode in {"CATALOG", "RETROSPECTIVE_BACKTEST"}, "ANALYSIS_MODE_INVALID")
    _require(date.fromisoformat(start) <= date.fromisoformat(end) and limit > 0 and per_day_cap > 0, "INTAKE_ARGUMENT_INVALID")
    if analysis_mode == "CATALOG":
        _require(market_context is None, "MARKET_CONTEXT_NOT_ALLOWED")
        context_hash = None
    else:
        _require(market_context is not None, "MARKET_CONTEXT_REQUIRED")
        _, context_hash = load_market_context(market_context, start=start, end=end)
    records, export_manifest = load_export(intake_export)
    denied_domains = _denylist()
    eligible, skipped = [], []
    for record in records:
        if not start <= record["eventDate"] <= end:
            continue
        reasons = set(record.get("cluster", {}).get("candidateReasons") or [])
        if not reasons & {"DIRECT_KOREA", "GLOBAL_TRANSMISSION"}:
            skipped.append({"storyKey": record["storyKey"], "code": "CANDIDATE_REASON_INELIGIBLE"})
            continue
        code = volume_rejection(record.get("cluster", {}), min_publishers=min_publishers, min_articles=min_articles)
        if code:
            skipped.append({"storyKey": record["storyKey"], "code": code})
            continue
        options, code = _source_options(record, denied_domains)
        if not options:
            skipped.append({"storyKey": record["storyKey"], "code": code})
            continue
        eligible.append((record, options))
    rank_flags = [record.get("sparkRank") is not None for record, _ in eligible]
    if any(rank_flags) and not all(rank_flags):
        raise CandidateIntakeError("RANKING_METADATA_INCOMPLETE")
    if any(rank_flags):
        for record, _ in eligible:
            spark_rank = record.get("sparkRank")
            if isinstance(spark_rank, bool) or not isinstance(spark_rank, int) or spark_rank <= 0:
                raise CandidateIntakeError("RANKING_METADATA_INVALID")
    candidate_rule_version = export_manifest.get("candidateRuleVersion")
    expected_ranking_policy = (
        f"{RANKING_RULE_VERSION}-{candidate_rule_version}"
        if isinstance(candidate_rule_version, str) and candidate_rule_version else None
    )
    if any(rank_flags) and export_manifest.get("rankingPolicyVersion") != expected_ranking_policy:
        raise CandidateIntakeError("RANKING_POLICY_UNSUPPORTED")
    rank_source = "SPARK_DATE_RANK" if any(rank_flags) else "PYTHON_FALLBACK"
    eligible.sort(key=lambda item: _rank_key(*item))
    selected, per_day = [], Counter()
    for record, options in eligible:
        if per_day[record["eventDate"]] >= per_day_cap:
            skipped.append({"storyKey": record["storyKey"], "code": "PER_DAY_CAP"})
            continue
        if len(selected) >= limit:
            skipped.append({"storyKey": record["storyKey"], "code": "GLOBAL_LIMIT"})
            continue
        per_day[record["eventDate"]] += 1
        selected.append(_entry_from_record(record, options, len(selected) + 1))
    selected_manifest = [
        {"storyKey": entry["storyKey"], "rank": entry["selection"]["rank"], "scoreRank": entry["selection"].get("scoreRank"), "candidateEntrySha256": entry["candidateEntrySha256"],
         "canonicalUrls": [item["canonicalUrl"] for item in entry["sourceOptions"]]}
        for entry in selected
    ]
    requested_range = {"start": start, "end": end}
    manifest = {
        "schemaVersion": "candidate-intake-manifest.v1", "exportArtifactHash": export_manifest["artifactHash"],
        "marketContextSha256": context_hash, "analysisMode": analysis_mode, "requestedRange": requested_range,
        "intakePolicyVersion": INTAKE_POLICY_VERSION, "fallbackOptionCap": FALLBACK_OPTION_CAP,
        "arguments": {"limit": limit, "perDayCap": per_day_cap, "minPublishers": min_publishers,
                      "minArticles": min_articles, "rankSource": rank_source,
                      "rankingPolicyVersion": export_manifest.get("rankingPolicyVersion", "UNSPECIFIED")}, "selected": selected_manifest,
        "counts": {"preDomainEligible": len(eligible), "selected": len(selected), "skipped": len(skipped)}, "skipped": skipped,
    }
    manifest_hash = canonical_sha256(manifest)
    candidates = {
        "schemaVersion": CANDIDATE_SCHEMA_VERSION, "intakeManifestSha256": manifest_hash,
        "marketContextSha256": context_hash, "analysisMode": analysis_mode, "requestedRange": requested_range,
        "candidates": selected,
    }
    target = Path(output)
    stage = target.with_name(target.name + ".staging-" + uuid.uuid4().hex)
    _require(not target.exists(), "CANDIDATE_OUTPUT_EXISTS")
    try:
        stage.mkdir(parents=True)
        (stage / "intake-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        (stage / "candidates.json").write_text(json.dumps(candidates, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        os.replace(stage, target)
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    return {"selectedCount": len(selected), "intakeManifestSha256": manifest_hash, "path": str(target), "skipped": skipped}


def load_candidate_bundle(candidates_path: str | Path, *, market_context: str | Path | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    path = Path(candidates_path)
    envelope = _read_json(path, "CANDIDATES_MANIFEST_MISMATCH")
    manifest = _read_json(path.with_name("intake-manifest.json"), "CANDIDATES_MANIFEST_MISMATCH")
    _require(envelope.get("schemaVersion") == CANDIDATE_SCHEMA_VERSION, "CANDIDATES_MANIFEST_MISMATCH")
    _require(envelope.get("intakeManifestSha256") == canonical_sha256(manifest), "CANDIDATES_MANIFEST_MISMATCH")
    for field in ("requestedRange", "analysisMode", "marketContextSha256"):
        _require(envelope.get(field) == manifest.get(field), "CANDIDATES_MANIFEST_MISMATCH")
    entries, selected = envelope.get("candidates"), manifest.get("selected")
    _require(isinstance(entries, list) and isinstance(selected, list) and len(entries) == len(selected), "CANDIDATES_MANIFEST_MISMATCH")
    rebuilt = []
    for entry in entries:
        _require(isinstance(entry, dict) and entry.get("candidateSource") == "SPARK_INTAKE", "CANDIDATES_MANIFEST_MISMATCH")
        _require(entry.get("candidateEntrySha256") == canonical_sha256(_entry_without_hash(entry)), "CANDIDATES_MANIFEST_MISMATCH")
        selection = entry.get("selection", {})
        rebuilt_item = {"storyKey": entry.get("storyKey"), "rank": selection.get("rank"), "candidateEntrySha256": entry.get("candidateEntrySha256"), "canonicalUrls": [item.get("canonicalUrl") for item in entry.get("sourceOptions", [])]}
        if "scoreRank" in selection:
            rebuilt_item["scoreRank"] = selection.get("scoreRank")
        rebuilt.append(rebuilt_item)
    _require(rebuilt == selected, "CANDIDATES_MANIFEST_MISMATCH")
    if envelope.get("analysisMode") == "RETROSPECTIVE_BACKTEST":
        _require(market_context is not None, "MARKET_CONTEXT_REQUIRED")
        _, actual_hash = load_market_context(market_context)
        _require(actual_hash == envelope.get("marketContextSha256"), "MARKET_CONTEXT_HASH_MISMATCH")
    else:
        _require(market_context is None and envelope.get("marketContextSha256") is None, "MARKET_CONTEXT_HASH_MISMATCH")
    return envelope, manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--intake-export", type=Path, required=True)
    parser.add_argument("--analysis-mode", choices=["CATALOG", "RETROSPECTIVE_BACKTEST"], required=True)
    parser.add_argument("--market-context", type=Path)
    parser.add_argument("--start", required=True); parser.add_argument("--end", required=True)
    parser.add_argument("--limit", type=int, required=True); parser.add_argument("--per-day-cap", type=int, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--min-publishers", type=int, default=DEFAULT_MIN_PUBLISHERS)
    parser.add_argument("--min-articles", type=int, default=DEFAULT_MIN_ARTICLES)
    args = parser.parse_args(argv)
    try:
        result = create_candidates(**vars(args))
    except CandidateIntakeError as exc:
        parser.error(str(exc))
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
