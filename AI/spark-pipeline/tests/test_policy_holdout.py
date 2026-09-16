import json

import pytest

from classet_spark.policy_holdout import HoldoutError, commitment_for, verify_commitment


def case(**overrides):
    value = {
        "schemaVersion": "policy-goldset-case.v1",
        "caseId": "case-001",
        "observationDate": "2024-12-03",
        "observationCutoffAt": "2024-12-03T23:59:59+09:00",
        "era": 2024,
        "category": "GEOPOLITICAL_RISK",
        "title": "South Korea declares emergency martial law",
        "url": "https://example.com/story",
        "label": "MUST_KEEP",
        "expectedBigQuery": True,
        "expectedSparkCandidate": True,
        "expectedAiDecision": "KEEP",
        "evidence": [
            {"url": "https://example.com/evidence", "publishedAt": "2024-12-03T22:00:00+09:00"},
        ],
        "reviewers": ["reviewer-a", "reviewer-b"],
        "reviewedAt": "2026-09-16T19:00:00+09:00",
    }
    value.update(overrides)
    return value


def write_jsonl(path, rows):
    path.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows), encoding="utf-8")


def test_commitment_discloses_no_answers_and_detects_tampering(tmp_path):
    private = tmp_path / "holdout.private.jsonl"
    write_jsonl(private, [case()])
    commitment = commitment_for(private)
    assert commitment["caseCount"] == 1
    serialized = json.dumps(commitment)
    assert "MUST_KEEP" not in serialized
    assert "martial" not in serialized
    assert verify_commitment(private, commitment) == commitment

    write_jsonl(private, [case(title="Changed after sealing")])
    with pytest.raises(HoldoutError, match="COMMITMENT_MISMATCH:fileSha256"):
        verify_commitment(private, commitment)


def test_holdout_rejects_evidence_that_was_not_available_at_cutoff(tmp_path):
    private = tmp_path / "holdout.private.jsonl"
    write_jsonl(
        private,
        [case(evidence=[{"url": "https://example.com/later", "publishedAt": "2024-12-04T00:00:00+09:00"}])],
    )
    with pytest.raises(HoldoutError, match="PUBLISHED_AFTER_OBSERVATION_CUTOFF"):
        commitment_for(private)


def test_holdout_requires_timezone_and_unique_case_ids(tmp_path):
    no_timezone = tmp_path / "no-timezone.jsonl"
    write_jsonl(no_timezone, [case(observationCutoffAt="2024-12-03T23:59:59")])
    with pytest.raises(HoldoutError, match="TIMEZONE_REQUIRED"):
        commitment_for(no_timezone)

    duplicate = tmp_path / "duplicate.jsonl"
    write_jsonl(duplicate, [case(), case()])
    with pytest.raises(HoldoutError, match="DUPLICATE"):
        commitment_for(duplicate)


def test_holdout_requires_two_distinct_reviewers_and_cli_scale(tmp_path):
    one_reviewer = tmp_path / "one-reviewer.jsonl"
    write_jsonl(one_reviewer, [case(reviewers=["reviewer-a"])])
    with pytest.raises(HoldoutError, match="TWO_REVIEWERS_REQUIRED"):
        commitment_for(one_reviewer)

    duplicate_reviewer = tmp_path / "duplicate-reviewer.jsonl"
    write_jsonl(duplicate_reviewer, [case(reviewers=["reviewer-a", "Reviewer-A"])])
    with pytest.raises(HoldoutError, match="TWO_DISTINCT_REVIEWERS_REQUIRED"):
        commitment_for(duplicate_reviewer)

    too_small = tmp_path / "too-small.jsonl"
    write_jsonl(too_small, [case()])
    with pytest.raises(HoldoutError, match="HOLDOUT_MINIMUM_CASES_REQUIRED:20"):
        commitment_for(too_small, minimum_cases=20)
