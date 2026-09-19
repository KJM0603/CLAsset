"""Evidence-bound validation for publishable economic issues."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from .contract import (
    ASSET_CLASSES,
    SOURCE_TYPES,
    ContractError,
    parse_date,
    parse_utc,
    require_http_url,
    require_list,
    require_object,
    require_string,
)


# The four burst gradings Spark can assign to a cluster.  CONFIRMED means the
# day's coverage actually spiked against its own 28-day baseline.
BURST_EVIDENCE = {"CONFIRMED", "NOT_CONFIRMED", "INSUFFICIENT_BASELINE", "NOT_EVALUATED"}

PROHIBITED_PATTERNS = [
    ("deterministic_causality", re.compile(r"(유일한 원인|직접적인 원인이다|때문에 (?:반드시 )?(?:상승|하락)했다|caused the market to)" , re.I)),
    ("investment_recommendation", re.compile(r"(매수하라|매도하라|투자해야 한다|수익을 보장|guaranteed return|you should (?:buy|sell))", re.I)),
    ("future_return_claim", re.compile(r"((?:반드시|확실히) (?:오를|내릴) 것이다|will definitely (?:rise|fall))", re.I)),
]
UNCERTAINTY_PATTERN = re.compile(r"(가능|수 있|우려|압력|영향을 줄|may|might|could|possible)", re.I)


def _normalized_text(value: str) -> str:
    return " ".join(value.split()).casefold()


def _check_prohibited(text: str, field: str, errors: list[str]) -> None:
    for code, pattern in PROHIBITED_PATTERNS:
        if pattern.search(text):
            errors.append(f"{field}: {code}")


def validate_issue(issue: dict[str, Any], generated_at: datetime) -> list[str]:
    """Return all validation errors; an empty list means publishable."""
    errors: list[str] = []
    try:
        issue_id = issue.get("issueId")
        if not isinstance(issue_id, int) or isinstance(issue_id, bool) or issue_id <= 0:
            errors.append("issueId: positive integer required")

        require_string(issue.get("issueKey"), "issueKey")
        title = require_string(issue.get("title"), "title")
        _check_prohibited(title, "title", errors)
        event_start = parse_date(issue.get("eventStartDate"), "eventStartDate")
        event_end = parse_date(issue.get("eventEndDate"), "eventEndDate")
        if event_end < event_start:
            errors.append("eventEndDate: must be on or after eventStartDate")

        bridge = require_object(issue.get("economicBridge"), "economicBridge")
        if bridge.get("status") != "PASS":
            errors.append("economicBridge.status: PASS required")
        if not require_list(bridge.get("channels"), "economicBridge.channels"):
            errors.append("economicBridge.channels: at least one channel required")

        selection = require_object(issue.get("selection"), "selection")
        score = selection.get("score")
        minimum_score = selection.get("minimumScore")
        if not isinstance(score, (int, float)) or isinstance(score, bool) or not 0 <= score <= 1:
            errors.append("selection.score: number between 0 and 1 required")
        if not isinstance(minimum_score, (int, float)) or isinstance(minimum_score, bool) or not 0 <= minimum_score <= 1:
            errors.append("selection.minimumScore: number between 0 and 1 required")
        if isinstance(score, (int, float)) and isinstance(minimum_score, (int, float)) and score < minimum_score:
            errors.append("selection.score: below minimumScore")
        if "features" in selection:
            # These become the reader-facing order, so a bad value here would
            # silently reorder the screen rather than fail visibly.
            features = require_object(selection["features"], "selection.features")
            for field in ("publisherCount", "articleCount"):
                value = features.get(field)
                if value is not None and (isinstance(value, bool) or not isinstance(value, int) or value < 0):
                    errors.append(f"selection.features.{field}: non-negative integer required")
            burst = features.get("burstEvidence")
            if burst is not None and burst not in BURST_EVIDENCE:
                errors.append("selection.features.burstEvidence: invalid value")

        sources = require_list(issue.get("sources"), "sources")
        if not sources:
            errors.append("sources: at least one source required")
        sources_by_id: dict[str, dict[str, Any]] = {}
        for index, raw_source in enumerate(sources):
            source = require_object(raw_source, f"sources[{index}]")
            source_id = require_string(source.get("sourceId"), f"sources[{index}].sourceId")
            if source_id in sources_by_id:
                errors.append(f"sources[{index}].sourceId: duplicate {source_id}")
            sources_by_id[source_id] = source
            require_string(source.get("publisher"), f"sources[{index}].publisher")
            require_string(source.get("title"), f"sources[{index}].title")
            require_http_url(source.get("url"), f"sources[{index}].url")
            published_at = parse_utc(source.get("publishedAt"), f"sources[{index}].publishedAt")
            if published_at > generated_at:
                errors.append(f"sources[{index}].publishedAt: later than generatedAt")
            if source.get("sourceType") not in SOURCE_TYPES:
                errors.append(f"sources[{index}].sourceType: invalid value")
            if "retrieval" in source:
                # An archived body is disclosed, never inferred from the URL.
                # The capture must not postdate the snapshot's own article, and
                # a reader has to be able to see which copy was actually read.
                retrieval = require_object(source["retrieval"], f"sources[{index}].retrieval")
                if retrieval.get("method") != "ARCHIVE_SNAPSHOT":
                    errors.append(f"sources[{index}].retrieval.method: ARCHIVE_SNAPSHOT required")
                if retrieval.get("archive") != "WEB_ARCHIVE":
                    errors.append(f"sources[{index}].retrieval.archive: unknown archive")
                require_http_url(retrieval.get("snapshotUrl"), f"sources[{index}].retrieval.snapshotUrl")
                captured_at = parse_utc(retrieval.get("capturedAt"), f"sources[{index}].retrieval.capturedAt")
                if captured_at > generated_at:
                    errors.append(f"sources[{index}].retrieval.capturedAt: later than generatedAt")
                if captured_at < published_at:
                    errors.append(f"sources[{index}].retrieval.capturedAt: earlier than publishedAt")
            require_string(source.get("content"), f"sources[{index}].content")

        facts = require_list(issue.get("confirmedFacts"), "confirmedFacts")
        if not facts:
            errors.append("confirmedFacts: at least one evidence-bound fact required")
        for fact_index, raw_fact in enumerate(facts):
            fact = require_object(raw_fact, f"confirmedFacts[{fact_index}]")
            fact_text = require_string(fact.get("text"), f"confirmedFacts[{fact_index}].text")
            _check_prohibited(fact_text, f"confirmedFacts[{fact_index}].text", errors)
            evidence = require_list(fact.get("evidence"), f"confirmedFacts[{fact_index}].evidence")
            if not evidence:
                errors.append(f"confirmedFacts[{fact_index}].evidence: at least one item required")
            seen_fact_sources: set[str] = set()
            for evidence_index, raw_evidence in enumerate(evidence):
                evidence_item = require_object(raw_evidence, f"confirmedFacts[{fact_index}].evidence[{evidence_index}]")
                source_id = require_string(evidence_item.get("sourceId"), "evidence.sourceId")
                quote = require_string(evidence_item.get("quote"), "evidence.quote")
                if source_id not in sources_by_id:
                    errors.append(f"confirmedFacts[{fact_index}]: unknown sourceId {source_id}")
                    continue
                if source_id in seen_fact_sources:
                    errors.append(f"confirmedFacts[{fact_index}]: duplicate sourceId {source_id}")
                seen_fact_sources.add(source_id)
                source_content = require_string(sources_by_id[source_id].get("content"), "source.content")
                if _normalized_text(quote) not in _normalized_text(source_content):
                    errors.append(f"confirmedFacts[{fact_index}]: quote not found in source {source_id}")

        related_assets = require_list(issue.get("relatedAssets"), "relatedAssets")
        if not related_assets:
            errors.append("relatedAssets: at least one asset class required")
        if any(asset not in ASSET_CLASSES for asset in related_assets):
            errors.append("relatedAssets: only EQUITY/BOND/GOLD/CASH are allowed")
        if len(set(related_assets)) != len(related_assets):
            errors.append("relatedAssets: duplicates are not allowed")

        for field in ("macroVariables", "affectedIndustries", "uncertainties"):
            values = require_list(issue.get(field), field)
            for index, value in enumerate(values):
                require_string(value, f"{field}[{index}]")

        paths = require_list(issue.get("possibleImpactPaths"), "possibleImpactPaths")
        for path_index, raw_path in enumerate(paths):
            path = require_object(raw_path, f"possibleImpactPaths[{path_index}]")
            text = require_string(path.get("text"), f"possibleImpactPaths[{path_index}].text")
            _check_prohibited(text, f"possibleImpactPaths[{path_index}].text", errors)
            if not UNCERTAINTY_PATTERN.search(text):
                errors.append(f"possibleImpactPaths[{path_index}].text: uncertainty wording required")
            assets = require_list(path.get("relatedAssets"), f"possibleImpactPaths[{path_index}].relatedAssets")
            if not assets or any(asset not in ASSET_CLASSES for asset in assets):
                errors.append(f"possibleImpactPaths[{path_index}].relatedAssets: invalid asset class")

        dedup = require_object(issue.get("deduplication"), "deduplication")
        require_string(dedup.get("storyKey"), "deduplication.storyKey")
        require_list(dedup.get("sourceVariants"), "deduplication.sourceVariants")
    except ContractError as exc:
        errors.append(str(exc))
    return errors
