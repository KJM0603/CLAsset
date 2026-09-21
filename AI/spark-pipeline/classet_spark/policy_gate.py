"""Pure Phase-0 gates for recall, cost expansion, coverage and family merges."""
from __future__ import annotations

from dataclasses import asdict, dataclass
from statistics import mean
from typing import Iterable


class PolicyGateError(ValueError):
    pass


@dataclass(frozen=True)
class FrontGateThresholds:
    must_keep_rate: float = 1.0
    filter_negative_pass_rate: float = 0.25
    maximum_expansion: float = 2.0


def evaluate_front_gate(
    cases: Iterable[dict], *, baseline_detail: int, proposed_detail: int,
    baseline_candidates: int, proposed_candidates: int,
    thresholds: FrontGateThresholds = FrontGateThresholds(),
) -> dict:
    rows = list(cases)
    must_keep = [row for row in rows if row.get("label") == "MUST_KEEP"]
    negatives = [row for row in rows if row.get("label") == "FILTER_NEGATIVE"]
    if not must_keep or not negatives:
        raise PolicyGateError("MUST_KEEP_AND_FILTER_NEGATIVE_REQUIRED")
    if baseline_detail <= 0 or baseline_candidates <= 0:
        raise PolicyGateError("POSITIVE_BASELINES_REQUIRED")
    if proposed_detail < 0 or proposed_candidates < 0:
        raise PolicyGateError("NON_NEGATIVE_PROPOSED_COUNTS_REQUIRED")
    must_rate = sum(bool(row.get("passed")) for row in must_keep) / len(must_keep)
    negative_rate = sum(bool(row.get("passed")) for row in negatives) / len(negatives)
    detail_expansion = proposed_detail / baseline_detail
    candidate_expansion = proposed_candidates / baseline_candidates
    checks = {
        "mustKeep": must_rate >= thresholds.must_keep_rate,
        "filterNegative": negative_rate <= thresholds.filter_negative_pass_rate,
        "detailExpansion": detail_expansion <= thresholds.maximum_expansion,
        "candidateExpansion": candidate_expansion <= thresholds.maximum_expansion,
    }
    return {
        "thresholds": asdict(thresholds),
        "counts": {"mustKeep": len(must_keep), "filterNegative": len(negatives)},
        "metrics": {
            "mustKeepRate": must_rate,
            "filterNegativePassRate": negative_rate,
            "detailExpansion": detail_expansion,
            "candidateExpansion": candidate_expansion,
        },
        "checks": checks,
        "passed": all(checks.values()),
    }


def evaluate_pre_gms_reducer(
    *, overmerged_pairs: int, duplicate_pairs: int, merged_duplicate_pairs: int,
    baseline_calls: int, proposed_calls: int,
) -> dict:
    if min(overmerged_pairs, duplicate_pairs, merged_duplicate_pairs, baseline_calls, proposed_calls) < 0:
        raise PolicyGateError("NEGATIVE_COUNT")
    if duplicate_pairs <= 0 or baseline_calls <= 0:
        raise PolicyGateError("DUPLICATE_PAIRS_AND_BASELINE_CALLS_REQUIRED")
    if merged_duplicate_pairs > duplicate_pairs:
        raise PolicyGateError("MERGED_PAIRS_EXCEED_DUPLICATE_PAIRS")
    recall = merged_duplicate_pairs / duplicate_pairs
    reduction = (baseline_calls - proposed_calls) / baseline_calls
    checks = {"overmerge": overmerged_pairs == 0, "pairRecall": recall >= 0.50, "callReduction": reduction >= 0.10}
    return {"metrics": {"overmergedPairs": overmerged_pairs, "pairRecall": recall, "callReduction": reduction},
            "checks": checks, "passed": all(checks.values()), "decision": "ADOPT" if all(checks.values()) else "DO_NOT_ADOPT"}


def evaluate_post_gms_family(*, overmerged_pairs: int, duplicate_pairs: int, merged_duplicate_pairs: int) -> dict:
    if duplicate_pairs <= 0 or min(overmerged_pairs, merged_duplicate_pairs) < 0:
        raise PolicyGateError("VALID_PAIR_COUNTS_REQUIRED")
    if merged_duplicate_pairs > duplicate_pairs:
        raise PolicyGateError("MERGED_PAIRS_EXCEED_DUPLICATE_PAIRS")
    recall = merged_duplicate_pairs / duplicate_pairs
    checks = {"overmerge": overmerged_pairs == 0, "pairRecall": recall >= 0.80}
    return {"metrics": {"overmergedPairs": overmerged_pairs, "pairRecall": recall},
            "checks": checks, "passed": all(checks.values())}


def coverage_grade(*, slot_coverage: float, must_keep_presence: float, source_recovery: float) -> str:
    values = (slot_coverage, must_keep_presence, source_recovery)
    if any(value < 0 or value > 1 for value in values):
        raise PolicyGateError("COVERAGE_RATE_OUT_OF_RANGE")
    if slot_coverage >= 0.99 and must_keep_presence >= 0.90 and source_recovery >= 0.60:
        return "FULL"
    if slot_coverage >= 0.95 and must_keep_presence >= 0.75 and source_recovery >= 0.30:
        return "LIMITED"
    return "UNSUPPORTED"


def evaluate_explanation_quality(
    *, baseline_scores: Iterable[int], proposed_scores: Iterable[int],
    baseline_duplicate_rate: float, proposed_duplicate_rate: float,
    major_errors: int,
) -> dict:
    baseline = list(baseline_scores)
    proposed = list(proposed_scores)
    if len(baseline) != len(proposed) or len(proposed) < 30:
        raise PolicyGateError("PAIRED_30_INTERVALS_REQUIRED")
    if any(score not in {0, 1, 2, 3} for score in baseline + proposed):
        raise PolicyGateError("SCORE_OUT_OF_RANGE")
    if any(value < 0 or value > 1 for value in (baseline_duplicate_rate, proposed_duplicate_rate)):
        raise PolicyGateError("DUPLICATE_RATE_OUT_OF_RANGE")
    if major_errors < 0:
        raise PolicyGateError("MAJOR_ERRORS_MUST_BE_NON_NEGATIVE")
    mean_gain = mean(proposed) - mean(baseline)
    baseline_good = sum(score >= 2 for score in baseline) / len(baseline)
    proposed_good = sum(score >= 2 for score in proposed) / len(proposed)
    good_gain = proposed_good - baseline_good
    checks = {
        "meanGain": mean_gain >= 0.30,
        "goodIntervalGain": good_gain >= 0.10,
        "duplicateRate": proposed_duplicate_rate <= 0.10 and proposed_duplicate_rate <= baseline_duplicate_rate,
        "majorErrors": major_errors == 0,
    }
    return {"metrics": {"intervals": len(proposed), "meanGain": mean_gain, "goodIntervalGain": good_gain,
                        "baselineDuplicateRate": baseline_duplicate_rate, "proposedDuplicateRate": proposed_duplicate_rate,
                        "majorErrors": major_errors},
            "checks": checks, "passed": all(checks.values())}
