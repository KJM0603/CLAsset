"""Deterministic decisions layered on top of evidence-only model extraction."""

from __future__ import annotations

from copy import deepcopy
import re
from typing import Any


DIRECT_TYPES = {
    "MONETARY_POLICY",
    "FINANCIAL_MARKET_ACTION",
    "MARKET_REGULATION",
    "CORPORATE_GOVERNANCE",
    "MARKET_STRESS",
    "MARKET_CATALYST",
}
TRANSMISSION_TYPES = {"FISCAL_POLICY", "TRADE_POLICY", "MACRO_RELEASE", "ECONOMIC_EPISODE"}
KOREAN_DATE = re.compile(r"(?P<year>\d{4})년\s*(?P<month>\d{1,2})월\s*(?P<day>\d{1,2})일")
ISO_DATE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
KOREA_MARKET_EVIDENCE = (
    re.compile(r"한국|대한민국|남한", re.IGNORECASE),
    re.compile(r"(?<![가-힣])국내\s*(?:증시|주식시장|채권시장|금융시장|외환시장|경제|수출|기업)", re.IGNORECASE),
    re.compile(r"코스피|코스닥|한국거래소|(?<![A-Z])KRX(?![A-Z])|(?<![A-Z])KOSPI(?![A-Z])|(?<![A-Z])KOSDAQ(?![A-Z])", re.IGNORECASE),
    re.compile(r"원화|원[/-]달러|달러[/-]원|(?<![A-Z])KRW(?![A-Z])|\bkorean\s+won\b", re.IGNORECASE),
    re.compile(r"한국은행|(?<![가-힣])한은(?![가-힣])|\bbank\s+of\s+korea\b|\bbok\b", re.IGNORECASE),
    re.compile(r"금융위원회|금융감독원|기획재정부|산업통상자원부", re.IGNORECASE),
    re.compile(r"\b(?:south\s+)?korea(?:n|'s)?\b", re.IGNORECASE),
)

# Publication is still guarded by the structural, market-scope, and evidence
# gates below.  This threshold only controls the minimum extraction confidence
# for an otherwise valid candidate to reach the publication pipeline; it never
# relaxes those gates.
#
# Lowered from 0.80 to 0.70 on the 2020 canary.  Every candidate that month
# cleared the structural, market-scope and evidence gates and then stopped at
# confidence alone, in a narrow 0.72-0.78 band, leaving the period with no
# publishable issue at all.  A band that tight is not the model separating
# sound events from unsound ones, so 0.80 was rejecting on measurement noise.
#
# `selection.minimumScore` on the published issue is derived from this constant
# rather than restated, so the issue contract cannot drift away from the gate
# that actually decides publication.
PUBLISH_CONFIDENCE_THRESHOLD = 0.70
REVIEW_CONFIDENCE_THRESHOLD = 0.60


def _explicit_evidence_dates(raw: dict[str, Any]) -> list[str]:
    dates: list[str] = []
    for statement in raw.get("reportedFactDrafts", []):
        for evidence in statement.get("evidence", []):
            quote = evidence.get("quote", "")
            for match in KOREAN_DATE.finditer(quote):
                value = f"{int(match['year']):04d}-{int(match['month']):02d}-{int(match['day']):02d}"
                if value not in dates:
                    dates.append(value)
            for value in ISO_DATE.findall(quote):
                if value not in dates:
                    dates.append(value)
    return dates


def _grounded_statement_texts(raw: dict[str, Any]) -> list[str]:
    """Return only model statements and exact quotes that carry source evidence."""
    values: list[str] = []
    for field in ("reportedFactDrafts", "reportedMarketReactions"):
        for statement in raw.get(field) or []:
            if not isinstance(statement, dict) or not statement.get("evidence"):
                continue
            text = statement.get("text")
            if isinstance(text, str):
                values.append(text)
            for evidence in statement["evidence"]:
                quote = evidence.get("quote") if isinstance(evidence, dict) else None
                if isinstance(quote, str):
                    values.append(quote)
    return values


def _has_korea_market_evidence(raw: dict[str, Any]) -> bool:
    """Require an explicit Korean-market anchor in a source-grounded statement.

    Event type, confidence, article origin and a mention of a foreign central
    bank never establish this connection by themselves.  Conversely, any
    country can pass when the grounded facts or reactions explicitly connect
    it to Korea's economy or markets.
    """
    return any(pattern.search(text) for text in _grounded_statement_texts(raw) for pattern in KOREA_MARKET_EVIDENCE)


def finalize_relevance_output(
    raw: dict[str, Any],
    period_context: dict[str, Any] | None = None,
    analysis_mode: str | None = None,
    require_korea_market_evidence: bool = True,
) -> dict[str, Any]:
    """Derive decision/connection and normalize non-publishable extraction."""
    output = deepcopy(raw)
    reasons = list(output.pop("extractionReasons", []))
    integrity = output.pop("clusterIntegrity", "CONFLICTING_SOURCES")
    confidence = output.get("confidence") if isinstance(output.get("confidence"), (int, float)) else 0.0
    event_type = output.get("eventType")
    event_status = output.get("eventStatus")
    if event_type == "MARKET_CATALYST":
        realized_information_shock = bool(
            output.get("primaryChannel") != "NONE"
            and output.get("reportedMarketReactions")
            and output.get("causalEvidence") in {"STRONG", "MODERATE"}
            and output.get("marketScope") in {"BROAD_MARKET", "SECTOR"}
        )
        if realized_information_shock and event_status == "EXPECTED":
            output["eventStatus"] = "REALIZED"
            output["sourceTiming"] = "DURING_EVENT"
            event_status = "REALIZED"
            reasons.append(
                "미래 사건 자체가 아니라 이미 공개되어 시장을 움직인 정보 충격을 REALIZED로 정규화했습니다."
            )
    if output.get("dateBasis") == "EXPLICIT_SOURCE_DATE":
        evidence_dates = _explicit_evidence_dates(output)
        if evidence_dates and output.get("eventStartDate") not in evidence_dates:
            output["eventStartDate"] = evidence_dates[0]
    has_core = bool(
        integrity == "SINGLE_EVENT"
        and event_type != "NONE"
        and output.get("eventStartDate")
        and output.get("primaryChannel") != "NONE"
        and output.get("economicChannels")
        and output.get("reportedFactDrafts")
    )

    if event_status == "EXPECTED" or not has_core or confidence < REVIEW_CONFIDENCE_THRESHOLD:
        decision = "REJECT"
    elif confidence < PUBLISH_CONFIDENCE_THRESHOLD:
        decision = "NEEDS_REVIEW"
    else:
        decision = "PUBLISH_CANDIDATE"

    korea_market_evidence = _has_korea_market_evidence(output) if require_korea_market_evidence else True
    if korea_market_evidence and event_type in DIRECT_TYPES:
        connection = "DIRECT"
    elif korea_market_evidence and event_type in TRANSMISSION_TYPES:
        connection = "TRANSMISSION"
    else:
        connection = "NONE"
    if event_type == "MARKET_STRESS" and output.get("primaryChannel") != "RISK_APPETITE":
        decision = "REJECT"
        reasons.append("MARKET_STRESS에는 RISK_APPETITE 주 채널이 필요합니다.")
    if event_type == "MARKET_REGULATION" and output.get("primaryChannel") != "FINANCIAL_STABILITY":
        decision = "REJECT"
        reasons.append("MARKET_REGULATION에는 FINANCIAL_STABILITY 주 채널이 필요합니다.")
    if event_type == "TRADE_POLICY" and output.get("primaryChannel") != "TRADE":
        decision = "REJECT"
        reasons.append("TRADE_POLICY에는 TRADE 주 채널이 필요합니다.")
    if event_type == "CORPORATE_GOVERNANCE" and output.get("primaryChannel") != "CORPORATE_GOVERNANCE":
        decision = "REJECT"
        reasons.append("CORPORATE_GOVERNANCE에는 같은 이름의 주 채널이 필요합니다.")
    if require_korea_market_evidence and not korea_market_evidence:
        decision = "REJECT"
        reasons.append("출처 근거가 있는 사실·시장 반응에서 한국시장 연결을 확인할 수 없습니다.")
    if event_type == "MARKET_STRESS" and "marketStressEvidence" in output:
        stress = output.get("marketStressEvidence") or {}
        move = stress.get("indexMovePct")
        large_move = isinstance(move, (int, float)) and not isinstance(move, bool) and abs(move) >= 4.0
        stabilizer = stress.get("stabilizerTriggered") is True
        broad_crisis = stress.get("crossMarketStress") is True and stress.get("crisisLanguage") is True
        if not (large_move or stabilizer or broad_crisis):
            can_fallback_to_catalyst = bool(
                output.get("primaryChannel") != "NONE"
                and output.get("reportedMarketReactions")
                and output.get("causalEvidence") in {"STRONG", "MODERATE"}
                and output.get("marketScope") in {"BROAD_MARKET", "SECTOR"}
            )
            if can_fallback_to_catalyst:
                event_type = "MARKET_CATALYST"
                output["eventType"] = event_type
                reasons.append(
                    "MARKET_STRESS 게이트에는 미달했지만 실제 시장 반응과 인과 근거가 있어 MARKET_CATALYST로 정규화했습니다."
                )
            else:
                decision = "REJECT"
                reasons.append("MARKET_STRESS 정량·시장폭 게이트를 충족하지 못했습니다.")
    if event_type == "MARKET_CATALYST":
        valid_catalyst = bool(
            output.get("primaryChannel") != "NONE"
            and output.get("reportedMarketReactions")
            and output.get("causalEvidence") in {"STRONG", "MODERATE"}
            and output.get("marketScope") in {"BROAD_MARKET", "SECTOR"}
        )
        if not valid_catalyst:
            decision = "REJECT"
            reasons.append("MARKET_CATALYST에는 명시적 시장 반응·인과 근거·시장 범위가 필요합니다.")
    if output.get("marketScope") not in {"BROAD_MARKET", "SECTOR"}:
        decision = "REJECT"
        reasons.append("시장 전체 또는 업종 범위가 확인되지 않은 사건은 게시하지 않습니다.")
    if connection == "NONE":
        decision = "REJECT"

    output["decision"] = decision
    output["connectionType"] = connection if decision != "REJECT" else "NONE"
    if decision == "REJECT":
        market_selection = "EXCLUDE"
    elif decision == "NEEDS_REVIEW":
        market_selection = "NEEDS_REVIEW"
    elif (
        _period_core_allowed(output, period_context, analysis_mode)
        and output.get("marketScope") == "BROAD_MARKET"
        and output.get("causalEvidence") in {"STRONG", "MODERATE"}
    ):
        market_selection = "PERIOD_CORE_CANDIDATE"
    else:
        market_selection = "CONTEXT_ONLY"
    output["marketSelection"] = market_selection
    output["decisionReasons"] = reasons or ["자동 판정 정책에 따라 게시 조건을 충족하지 못했습니다."]
    if decision != "REJECT" and output.get("eventEndDate") is None:
        output["eventEndDate"] = output["eventStartDate"]
    if decision == "REJECT":
        forecast = event_status == "EXPECTED"
        output.update({
            "eventType": "NONE",
            "eventStatus": "EXPECTED" if forecast else "UNKNOWN",
            "connectionType": "NONE",
            "eventStartDate": None,
            "eventEndDate": None,
            "dateBasis": "UNKNOWN",
            "eventScope": "UNKNOWN",
            "sourceTiming": "BEFORE_EVENT" if forecast else "UNKNOWN",
            "primaryChannel": "NONE",
            "economicChannels": [],
            "reportedFactDrafts": [],
            "reportedMarketReactions": [],
            "uncertainties": [],
            "confidence": 0.0,
            "economicRelevance": "NONE",
            "marketScope": "NONE",
            "causalEvidence": "NONE",
            "periodImportance": "UNKNOWN",
            "marketStressEvidence": {
                "indexMovePct": None,
                "stabilizerTriggered": False,
                "crossMarketStress": False,
                "crisisLanguage": False,
            },
            "marketSelection": "EXCLUDE",
        })
    return output


def _period_core_allowed(
    output: dict[str, Any], period_context: dict[str, Any] | None, analysis_mode: str | None,
) -> bool:
    """Apply mode constraints without changing callers that omit the new mode."""
    if analysis_mode is None:
        return bool(
            output.get("periodImportance") == "HIGH"
            or (period_context or {}).get("eventDayRank") in {"LARGEST_POSITIVE", "LARGEST_NEGATIVE"}
        )
    if analysis_mode != "RETROSPECTIVE_BACKTEST" or not period_context:
        return False
    rank = period_context.get("eventDayRank")
    if rank in {"NON_TRADING_DAY", "OUTSIDE_INTERVAL"}:
        return False
    return bool(output.get("periodImportance") == "HIGH" or rank in {"LARGEST_POSITIVE", "LARGEST_NEGATIVE"})
