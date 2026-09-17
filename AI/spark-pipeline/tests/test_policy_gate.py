import pytest

from classet_spark.policy_gate import (
    PolicyGateError,
    coverage_grade,
    evaluate_explanation_quality,
    evaluate_front_gate,
    evaluate_post_gms_family,
    evaluate_pre_gms_reducer,
)


def test_front_gate_requires_recall_and_cost_constraints_together():
    passed = evaluate_front_gate(
        [
            {"label": "MUST_KEEP", "passed": True},
            {"label": "MUST_KEEP", "passed": True},
            {"label": "FILTER_NEGATIVE", "passed": False},
            {"label": "FILTER_NEGATIVE", "passed": False},
            {"label": "FILTER_NEGATIVE", "passed": False},
            {"label": "FILTER_NEGATIVE", "passed": True},
        ],
        baseline_detail=100,
        proposed_detail=180,
        baseline_candidates=50,
        proposed_candidates=90,
    )
    assert passed["passed"] is True
    too_expensive = evaluate_front_gate(
        [
            {"label": "MUST_KEEP", "passed": True},
            {"label": "FILTER_NEGATIVE", "passed": False},
        ],
        baseline_detail=100,
        proposed_detail=201,
        baseline_candidates=50,
        proposed_candidates=90,
    )
    assert too_expensive["checks"]["detailExpansion"] is False
    assert too_expensive["passed"] is False


def test_front_gate_refuses_an_unmeasurable_goldset():
    with pytest.raises(PolicyGateError, match="MUST_KEEP_AND_FILTER_NEGATIVE_REQUIRED"):
        evaluate_front_gate(
            [{"label": "MUST_KEEP", "passed": True}],
            baseline_detail=1,
            proposed_detail=1,
            baseline_candidates=1,
            proposed_candidates=1,
        )


def test_pre_gms_reducer_has_an_explicit_do_not_adopt_outcome():
    useful = evaluate_pre_gms_reducer(
        overmerged_pairs=0,
        duplicate_pairs=10,
        merged_duplicate_pairs=6,
        baseline_calls=100,
        proposed_calls=80,
    )
    assert useful["decision"] == "ADOPT"
    no_op = evaluate_pre_gms_reducer(
        overmerged_pairs=0,
        duplicate_pairs=10,
        merged_duplicate_pairs=0,
        baseline_calls=100,
        proposed_calls=100,
    )
    assert no_op["decision"] == "DO_NOT_ADOPT"


def test_post_gms_family_requires_high_recall_and_zero_overmerge():
    assert evaluate_post_gms_family(
        overmerged_pairs=0, duplicate_pairs=10, merged_duplicate_pairs=8,
    )["passed"]
    assert not evaluate_post_gms_family(
        overmerged_pairs=1, duplicate_pairs=10, merged_duplicate_pairs=10,
    )["passed"]


def test_coverage_grade_can_reduce_the_supported_year_range():
    assert coverage_grade(slot_coverage=0.999, must_keep_presence=0.95, source_recovery=0.70) == "FULL"
    assert coverage_grade(slot_coverage=0.96, must_keep_presence=0.80, source_recovery=0.35) == "LIMITED"
    assert coverage_grade(slot_coverage=0.94, must_keep_presence=0.99, source_recovery=0.99) == "UNSUPPORTED"


def test_product_quality_is_paired_and_requires_30_intervals():
    result = evaluate_explanation_quality(
        baseline_scores=[1] * 30,
        proposed_scores=[2] * 30,
        baseline_duplicate_rate=0.20,
        proposed_duplicate_rate=0.05,
        major_errors=0,
    )
    assert result["passed"]
    with pytest.raises(PolicyGateError, match="PAIRED_30_INTERVALS_REQUIRED"):
        evaluate_explanation_quality(
            baseline_scores=[1] * 10,
            proposed_scores=[2] * 10,
            baseline_duplicate_rate=0.20,
            proposed_duplicate_rate=0.05,
            major_errors=0,
        )
