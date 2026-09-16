"""Conservative candidate-detail gates; never use these for baseline data.

Apply after full-population dedup within the same scope as the Spark run.
These predicates are necessary conditions, not final burst determinations.
"""
from __future__ import annotations

from .candidate_policy import WATCH_CHANNELS

VERSION = "candidate-detail-v1-experimental"


def economy_or_korea_watch(signals: dict) -> bool:
    """Preserve every reference candidate and every possible burst candidate."""
    watch = bool(set(signals["transmissionChannels"]) & WATCH_CHANNELS)
    return bool(signals["explicitEconomySignal"] or (
        watch and (signals["titleKoreaSignal"] or signals["koreanSourceSignal"])
    ))


def possible_burst(signals: dict) -> bool:
    """Mirror build_candidates' article eligibility before its burst join."""
    return bool(
        signals["currentEventSignal"]
        and not signals["hardNegativeSignal"]
        and signals["explicitEconomySignal"]
        and signals["themeEconomySignal"]
        and (signals["titleKoreaSignal"] or signals["koreanSourceSignal"] or signals["globalImpactSignal"])
    )


def candidate_or_possible_burst(signals: dict) -> bool:
    """Tight gate, conditional on reference/Spark feature equivalence."""
    return bool(signals["candidateReasons"]) or possible_burst(signals)
