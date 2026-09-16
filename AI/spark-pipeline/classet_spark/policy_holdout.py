"""Validation and sealing for private policy holdout cases.

The commitment deliberately contains no labels, titles, or evidence.  It can
therefore be committed before policy tuning without publishing the answers.
"""
from __future__ import annotations

from datetime import date, datetime
import hashlib
import json
from pathlib import Path
from typing import Any, Iterable


CASE_SCHEMA = "policy-goldset-case.v1"
COMMITMENT_SCHEMA = "policy-holdout-commitment.v1"
LABELS = {"MUST_KEEP", "FILTER_NEGATIVE", "AI_NEGATIVE", "MAY_KEEP"}


class HoldoutError(ValueError):
    """Raised when private evaluation data cannot be trusted."""


def _required_string(value: dict[str, Any], key: str, where: str) -> str:
    item = value.get(key)
    if not isinstance(item, str) or not item.strip():
        raise HoldoutError(f"{where}.{key}:REQUIRED_STRING")
    return item.strip()


def _timestamp(value: Any, where: str) -> datetime:
    if not isinstance(value, str):
        raise HoldoutError(f"{where}:REQUIRED_TIMESTAMP")
    normalized = value[:-1] + "+00:00" if value.endswith("Z") else value
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise HoldoutError(f"{where}:INVALID_TIMESTAMP") from exc
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise HoldoutError(f"{where}:TIMEZONE_REQUIRED")
    return parsed


def validate_cases(
    cases: Iterable[dict[str, Any]], *, minimum_cases: int = 1,
) -> list[dict[str, Any]]:
    rows = list(cases)
    if minimum_cases < 1:
        raise HoldoutError("MINIMUM_CASES_MUST_BE_POSITIVE")
    if len(rows) < minimum_cases:
        raise HoldoutError(f"HOLDOUT_MINIMUM_CASES_REQUIRED:{minimum_cases}")
    seen: set[str] = set()
    for index, row in enumerate(rows):
        where = f"cases[{index}]"
        if not isinstance(row, dict):
            raise HoldoutError(f"{where}:EXPECTED_OBJECT")
        if row.get("schemaVersion") != CASE_SCHEMA:
            raise HoldoutError(f"{where}.schemaVersion:UNSUPPORTED")
        case_id = _required_string(row, "caseId", where)
        if case_id in seen:
            raise HoldoutError(f"{where}.caseId:DUPLICATE:{case_id}")
        seen.add(case_id)
        observation_date = _required_string(row, "observationDate", where)
        try:
            date.fromisoformat(observation_date)
        except ValueError as exc:
            raise HoldoutError(f"{where}.observationDate:INVALID_DATE") from exc
        cutoff = _timestamp(row.get("observationCutoffAt"), f"{where}.observationCutoffAt")
        era = row.get("era")
        if not ((isinstance(era, str) and era.strip()) or (isinstance(era, int) and not isinstance(era, bool))):
            raise HoldoutError(f"{where}.era:NON_EMPTY_STRING_OR_INTEGER_REQUIRED")
        _required_string(row, "category", where)
        _required_string(row, "title", where)
        _required_string(row, "url", where)
        if row.get("label") not in LABELS:
            raise HoldoutError(f"{where}.label:INVALID")
        if not isinstance(row.get("expectedBigQuery"), bool):
            raise HoldoutError(f"{where}.expectedBigQuery:BOOLEAN_REQUIRED")
        if not isinstance(row.get("expectedSparkCandidate"), bool):
            raise HoldoutError(f"{where}.expectedSparkCandidate:BOOLEAN_REQUIRED")
        _required_string(row, "expectedAiDecision", where)
        evidence = row.get("evidence")
        if not isinstance(evidence, list) or not evidence:
            raise HoldoutError(f"{where}.evidence:NON_EMPTY_LIST_REQUIRED")
        for evidence_index, item in enumerate(evidence):
            evidence_where = f"{where}.evidence[{evidence_index}]"
            if not isinstance(item, dict):
                raise HoldoutError(f"{evidence_where}:EXPECTED_OBJECT")
            _required_string(item, "url", evidence_where)
            published_at = _timestamp(item.get("publishedAt"), f"{evidence_where}.publishedAt")
            if published_at > cutoff:
                raise HoldoutError(f"{evidence_where}:PUBLISHED_AFTER_OBSERVATION_CUTOFF")
        reviewers = row.get("reviewers")
        if not isinstance(reviewers, list) or len(reviewers) < 2:
            raise HoldoutError(f"{where}.reviewers:TWO_REVIEWERS_REQUIRED")
        normalized_reviewers = []
        for reviewer_index, reviewer in enumerate(reviewers):
            if not isinstance(reviewer, str) or not reviewer.strip():
                raise HoldoutError(f"{where}.reviewers[{reviewer_index}]:REQUIRED_STRING")
            normalized_reviewers.append(reviewer.strip().casefold())
        if len(set(normalized_reviewers)) < 2:
            raise HoldoutError(f"{where}.reviewers:TWO_DISTINCT_REVIEWERS_REQUIRED")
        _timestamp(row.get("reviewedAt"), f"{where}.reviewedAt")
    return rows


def read_jsonl(path: Path, *, minimum_cases: int = 1) -> tuple[bytes, list[dict[str, Any]]]:
    try:
        payload = path.read_bytes()
    except OSError as exc:
        raise HoldoutError(f"HOLDOUT_READ_FAILED:{path}:{exc}") from exc
    rows: list[dict[str, Any]] = []
    for line_number, raw_line in enumerate(payload.splitlines(), start=1):
        if not raw_line.strip():
            continue
        try:
            row = json.loads(raw_line)
        except json.JSONDecodeError as exc:
            raise HoldoutError(f"HOLDOUT_JSON_INVALID:{line_number}:{exc}") from exc
        if not isinstance(row, dict):
            raise HoldoutError(f"HOLDOUT_ROW_NOT_OBJECT:{line_number}")
        rows.append(row)
    return payload, validate_cases(rows, minimum_cases=minimum_cases)


def commitment_for(path: Path, *, minimum_cases: int = 1) -> dict[str, Any]:
    payload, rows = read_jsonl(path, minimum_cases=minimum_cases)
    return {
        "schemaVersion": COMMITMENT_SCHEMA,
        "algorithm": "sha256",
        "fileSha256": hashlib.sha256(payload).hexdigest(),
        "byteLength": len(payload),
        "caseCount": len(rows),
    }


def verify_commitment(
    path: Path, commitment: dict[str, Any], *, minimum_cases: int = 1,
) -> dict[str, Any]:
    if commitment.get("schemaVersion") != COMMITMENT_SCHEMA:
        raise HoldoutError("COMMITMENT_SCHEMA_UNSUPPORTED")
    actual = commitment_for(path, minimum_cases=minimum_cases)
    for key in ("algorithm", "fileSha256", "byteLength", "caseCount"):
        if commitment.get(key) != actual[key]:
            raise HoldoutError(f"COMMITMENT_MISMATCH:{key}")
    return actual
