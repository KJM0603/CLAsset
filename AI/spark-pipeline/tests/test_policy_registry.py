from copy import deepcopy
from datetime import date

import pytest

from classet_spark.policy_registry import (
    PolicyRegistryError,
    active_entries,
    load_registry,
    terms_by_category,
    validate_lexicon,
)


def test_default_registry_is_draft_and_reproducible():
    first = load_registry()
    second = load_registry()
    assert first["registrySha256"] == second["registrySha256"]
    assert first["taxonomy"]["status"] == "DRAFT"
    assert first["lexicon"]["status"] == "DRAFT"
    assert len(first["taxonomy"]["categories"]) == 10
    assert active_entries(first, on_date=date(2026, 9, 16)) == []


def test_draft_terms_cover_governance_without_becoming_active():
    snapshot = load_registry()
    terms = terms_by_category(
        snapshot, on_date=date(2026, 9, 16), statuses=("DRAFT",),
    )
    governance = set(terms["CORPORATE_GOVERNANCE"])
    assert {"상법 개정", "상법개정안", "지배구조 개선", "자사주 소각"} <= governance


def test_active_entries_respect_temporal_validity():
    snapshot = load_registry()
    first = snapshot["lexicon"]["entries"][0]
    first["status"] = "ACTIVE"
    first["validFrom"] = "2024-01-01"
    first["validTo"] = "2024-12-31"
    assert active_entries(snapshot, on_date=date(2023, 12, 31)) == []
    assert active_entries(snapshot, on_date=date(2024, 6, 1)) == [first]
    assert active_entries(snapshot, on_date=date(2025, 1, 1)) == []


def test_lexicon_rejects_taxonomy_drift_and_overlapping_aliases():
    snapshot = load_registry()
    taxonomy = snapshot["taxonomy"]
    mismatched = deepcopy(snapshot["lexicon"])
    mismatched["taxonomyVersion"] = "another-version"
    with pytest.raises(PolicyRegistryError, match="LEXICON_TAXONOMY_VERSION_MISMATCH"):
        validate_lexicon(mismatched, taxonomy)

    overlapping = deepcopy(snapshot["lexicon"])
    duplicate = deepcopy(overlapping["entries"][0])
    duplicate["id"] = "rates-ko-overlapping-alias"
    duplicate["term"] = "통화 기준"
    duplicate["aliases"] = ["기준금리"]
    overlapping["entries"].append(duplicate)
    with pytest.raises(PolicyRegistryError, match="OVERLAPPING_TERM_VALIDITY"):
        validate_lexicon(overlapping, taxonomy)
