"""Pure offline lookup implementing GET /api/result/issues ordering semantics."""

from __future__ import annotations

from datetime import date
from math import isfinite
from typing import Any

from .contract import (
    ASSET_CLASSES,
    INTERVAL_TYPES,
    IssueDataUnavailable,
    NOTICE,
    ContractError,
    parse_date,
    require_list,
    require_object,
    require_string,
)


def _overlap_days(start_a: date, end_a: date, start_b: date, end_b: date) -> int:
    start = max(start_a, start_b)
    end = min(end_a, end_b)
    return max(0, (end - start).days + 1)


def validate_interval(interval: dict[str, Any]) -> None:
    def number(value: Any, path: str) -> None:
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
            raise ContractError(f"{path}: finite number required")

    interval_id = interval.get("intervalId")
    if not isinstance(interval_id, int) or isinstance(interval_id, bool) or interval_id <= 0:
        raise ContractError("interval.intervalId: positive integer required")
    types = require_list(interval.get("types"), "interval.types")
    if not types or any(value not in INTERVAL_TYPES for value in types):
        raise ContractError("interval.types: only MDD/DOWN20/UP20 are allowed")
    if len(set(types)) != len(types):
        raise ContractError("interval.types: duplicates are not allowed")
    start = parse_date(interval.get("startDate"), "interval.startDate")
    end = parse_date(interval.get("endDate"), "interval.endDate")
    if end < start:
        raise ContractError("interval.endDate: must be on or after startDate")
    number(interval.get("returnRate"), "interval.returnRate")
    assets = require_list(interval.get("assets"), "interval.assets")
    seen_asset_classes: set[str] = set()
    ratio_total = 0.0
    contribution_total = 0.0
    for index, raw_asset in enumerate(assets):
        asset = require_object(raw_asset, f"interval.assets[{index}]")
        if asset.get("assetClass") not in ASSET_CLASSES:
            raise ContractError(f"interval.assets[{index}].assetClass: invalid value")
        if asset["assetClass"] in seen_asset_classes:
            raise ContractError(f"interval.assets[{index}].assetClass: duplicate value")
        seen_asset_classes.add(asset["assetClass"])
        for field in ("ratio", "contribution"):
            number(asset.get(field), f"interval.assets[{index}].{field}")
        if not 0 <= asset["ratio"] <= 1:
            raise ContractError(f"interval.assets[{index}].ratio: must be between 0 and 1")
        # ERD: undefined return for an uninvested asset is NULL. A positive
        # holding can round to zero weight, so a numeric return remains valid.
        if asset.get("returnRate") is None:
            if "returnRate" not in asset or asset["ratio"] != 0 or asset["contribution"] != 0:
                raise ContractError(f"interval.assets[{index}].returnRate: null requires zero ratio and contribution")
        else:
            number(asset["returnRate"], f"interval.assets[{index}].returnRate")
        ratio_total += float(asset["ratio"])
        contribution_total += float(asset["contribution"])
    if assets and abs(ratio_total - 1.0) > 0.0001:
        raise ContractError("interval.assets[].ratio: sum must equal 1")
    if assets and abs(contribution_total - float(interval["returnRate"])) > 0.0004:
        raise ContractError("interval.assets[].contribution: sum must match interval.returnRate")


# An interval is *defined* by a price move: MDD, DOWN20 and UP20 all name a
# stretch of the portfolio's own return curve.  A MARKET_STRESS issue is the
# report of exactly such a move ("KOSPI falls 9%"), so inside one of these
# intervals it restates the thing the reader is already looking at instead of
# accounting for it.  In the 2020 drawdown it ranked first on every size
# signal -- 78 publishers, the only confirmed burst -- and pushed a genuine
# explanation out of the three visible slots.
#
# The extraction is kept: MARKET_STRESS has a real quantitative gate in the
# prompt (a 4%+ index move, a circuit breaker, a cross-market rout) and the
# snapshot stays auditable.  It is withheld only where the question is what
# explains the interval.  MARKET_CATALYST is deliberately not listed -- that
# type is an information shock named as the *cause* of a move.
NON_EXPLANATORY_EVENT_TYPES = frozenset({"MARKET_STRESS"})

# ``RISK_APPETITE`` is what the extractor records when an event has no real
# economic channel at all -- the prompt names it the fallback for cases "with no
# separate real channel".  A MARKET_CATALYST carrying it alone is therefore an
# event the extractor could not connect to the economy through anything except
# sentiment, and in practice that set is the market's own move written up as
# news ("KOSPI tops 4520", "Asian shares rally", "Seoul leads the rebound") plus
# domestic political process stories.  Both restate or sit beside the interval
# rather than accounting for it.
#
# A catalyst that does name a channel stays: tariffs (TRADE), the won at 1,500
# (FX), crude on an OPEC decision (ENERGY) are genuine transmission paths even
# when the headline quotes a price move.
SENTIMENT_ONLY_CHANNELS = frozenset({"RISK_APPETITE"})


def _explains_interval(issue: dict[str, Any]) -> bool:
    """Whether this issue can account for a period, rather than restate it."""
    if issue.get("eventType") in NON_EXPLANATORY_EVENT_TYPES:
        return False
    channels = issue.get("macroVariables")
    if issue.get("eventType") == "MARKET_CATALYST" and isinstance(channels, list) and channels:
        return bool(set(channels) - SENTIMENT_ONLY_CHANNELS)
    return True


def _interval_order(pair: tuple[int, dict[str, Any]]) -> tuple:
    """Order the interval's issues by event size, not by what happened first.

    Overlap used to lead this ordering, but 25 of the 27 issues produced for
    2020 span a single day, so every match tied at one day and the sort fell
    through to ``eventStartDate``: the screen showed the three *earliest*
    issues of a period rather than its three largest.  In the 2020 drawdown
    that surfaced a quarantine notice and a cancelled flight while the story
    78 publishers carried -- the 9% KOSPI fall -- never appeared.

    ``burstEvidence`` leads because a confirmed spike is the one signal that an
    event drew unusual attention on its own day; ``publisherCount`` follows as
    the best available proxy for how widely it was actually reported.  Overlap
    stays as a later key so a genuinely longer-running story still outranks a
    same-sized one-day story.  Date and id remain last, so the order is total
    and reproducible.  Issues published before ``ranking`` existed simply sort
    after ranked ones instead of failing.
    """
    overlap, issue = pair
    ranking = issue.get("ranking") or {}
    publishers = ranking.get("publisherCount")
    articles = ranking.get("articleCount")
    return (
        0 if ranking.get("burstEvidence") == "CONFIRMED" else 1,
        -(publishers if isinstance(publishers, int) else 0),
        -(articles if isinstance(articles, int) else 0),
        -overlap,
        issue["eventStartDate"],
        issue["issueId"],
    )


def build_issue_response(
    snapshot: dict[str, Any], *, portfolio_id: int, result_id: int,
    expected_issue_data_version: str, interval: dict[str, Any]
) -> dict[str, Any]:
    """Return the v4.1 response, using no network or current-version lookup."""
    if not isinstance(portfolio_id, int) or portfolio_id <= 0:
        raise ContractError("portfolioId: positive integer required")
    if not isinstance(result_id, int) or result_id <= 0:
        raise ContractError("resultId: positive integer required")
    validate_interval(interval)
    version = require_string(snapshot.get("issueDataVersion"), "issueDataVersion")
    expected_version = require_string(expected_issue_data_version, "expectedIssueDataVersion")
    if version != expected_version:
        raise IssueDataUnavailable(
            f"ISSUE_DATA_UNAVAILABLE: expected {expected_version}, loaded {version}"
        )
    issues = require_list(snapshot.get("issues"), "issues")
    interval_start = parse_date(interval["startDate"], "interval.startDate")
    interval_end = parse_date(interval["endDate"], "interval.endDate")

    matched: list[tuple[int, dict[str, Any]]] = []
    for raw_issue in issues:
        issue = require_object(raw_issue, "issues[]")
        if issue.get("verification") != {"method": "AUTOMATED_EVIDENCE_CHECK", "status": "PUBLISHED"}:
            continue
        if not _explains_interval(issue):
            continue
        issue_start = parse_date(issue.get("eventStartDate"), "issue.eventStartDate")
        issue_end = parse_date(issue.get("eventEndDate"), "issue.eventEndDate")
        overlap = _overlap_days(interval_start, interval_end, issue_start, issue_end)
        if overlap >= 1:
            matched.append((overlap, issue))

    matched.sort(key=_interval_order)
    return {
        "portfolioId": portfolio_id,
        "resultId": result_id,
        "interval": interval,
        "issues": [issue for _, issue in matched[:3]],
        "notice": NOTICE,
        "issueDataVersion": version,
    }
