"""Evaluator for the evidence-only relevance v2.5+ model contract."""

from __future__ import annotations

from datetime import date
from typing import Any


DECISIONS = {"PUBLISH_CANDIDATE", "NEEDS_REVIEW", "REJECT"}
EVENT_TYPES = {"MONETARY_POLICY", "FINANCIAL_MARKET_ACTION", "MARKET_REGULATION", "FISCAL_POLICY", "MACRO_RELEASE", "MARKET_STRESS", "ECONOMIC_EPISODE", "NONE"}
EVENT_STATUSES = {"REALIZED", "OFFICIALLY_ANNOUNCED", "EXPECTED", "UNKNOWN"}
CONNECTIONS = {"DIRECT", "TRANSMISSION", "NONE"}
SCOPES = {"DAILY", "MULTI_DAY", "STRUCTURAL", "UNKNOWN"}
TIMINGS = {"BEFORE_EVENT", "DURING_EVENT", "AFTER_EVENT", "MIXED", "UNKNOWN"}
DATE_BASES = {"EXPLICIT_SOURCE_DATE", "EXACT_TIME_CONVERTED_TO_KST", "PUBLISHED_AT_KST_FALLBACK", "UNKNOWN"}
CHANNELS = {"INTEREST_RATE", "INFLATION", "FX", "TRADE", "SUPPLY_CHAIN", "ENERGY", "EMPLOYMENT", "FINANCIAL_STABILITY", "INDUSTRIAL_PRODUCTION", "RISK_APPETITE", "FISCAL_POLICY"}
OUTPUT_KEYS = {"decision", "eventType", "eventStatus", "connectionType", "confidence", "eventStartDate", "eventEndDate", "dateBasis", "eventScope", "sourceTiming", "primaryChannel", "economicChannels", "reportedFactDrafts", "reportedMarketReactions", "uncertainties", "decisionReasons"}
DIRECT_TYPES = {"MONETARY_POLICY", "FINANCIAL_MARKET_ACTION", "MARKET_REGULATION", "MARKET_STRESS"}
TRANSMISSION_TYPES = {"FISCAL_POLICY", "MACRO_RELEASE", "ECONOMIC_EPISODE"}


def _array(value: Any, field: str, errors: list[str]) -> list[Any]:
    if not isinstance(value, list):
        errors.append(f"{field}: array required")
        return []
    return value


def _validate_evidence_statements(field: str, values: list[Any], sources: dict[str, Any], errors: list[str]) -> None:
    for index, statement in enumerate(values):
        if not isinstance(statement, dict) or set(statement) != {"text", "evidence"}:
            errors.append(f"{field}[{index}]: invalid object")
            continue
        if not isinstance(statement.get("text"), str) or not statement["text"].strip():
            errors.append(f"{field}[{index}].text: non-empty string required")
        evidence = _array(statement.get("evidence"), f"{field}[{index}].evidence", errors)
        if not evidence:
            errors.append(f"{field}[{index}].evidence: at least one item required")
        for evidence_index, item in enumerate(evidence):
            if not isinstance(item, dict) or set(item) != {"sourceId", "quote"}:
                errors.append(f"{field}[{index}].evidence[{evidence_index}]: invalid object")
                continue
            source = sources.get(item.get("sourceId"))
            quote = item.get("quote")
            if source is None:
                errors.append(f"{field}[{index}]: unknown sourceId")
            elif not isinstance(quote, str) or " ".join(quote.split()).casefold() not in " ".join(source["content"].split()).casefold():
                errors.append(f"{field}[{index}]: quote not found in source")


def validate_prediction(case: dict[str, Any], output: Any) -> list[str]:
    if not isinstance(output, dict):
        return ["output: object required"]
    errors: list[str] = []
    if set(output) != OUTPUT_KEYS:
        missing = OUTPUT_KEYS - set(output)
        extra = set(output) - OUTPUT_KEYS
        if missing:
            errors.append("output: missing " + ", ".join(sorted(missing)))
        if extra:
            errors.append("output: unexpected " + ", ".join(sorted(extra)))

    decision = output.get("decision")
    event_type = output.get("eventType")
    event_status = output.get("eventStatus")
    connection = output.get("connectionType")
    confidence = output.get("confidence")
    primary = output.get("primaryChannel")
    if decision not in DECISIONS:
        errors.append("decision: invalid value")
    if event_type not in EVENT_TYPES:
        errors.append("eventType: invalid value")
    if event_status not in EVENT_STATUSES:
        errors.append("eventStatus: invalid value")
    if connection not in CONNECTIONS:
        errors.append("connectionType: invalid value")
    if output.get("eventScope") not in SCOPES:
        errors.append("eventScope: invalid value")
    if output.get("sourceTiming") not in TIMINGS:
        errors.append("sourceTiming: invalid value")
    if output.get("dateBasis") not in DATE_BASES:
        errors.append("dateBasis: invalid value")
    if not isinstance(confidence, (int, float)) or isinstance(confidence, bool) or not 0 <= confidence <= 1:
        errors.append("confidence: number between 0 and 1 required")

    parsed_dates: list[date | None] = []
    for field in ("eventStartDate", "eventEndDate"):
        value = output.get(field)
        if value is None:
            parsed_dates.append(None)
        elif isinstance(value, str):
            try:
                parsed_dates.append(date.fromisoformat(value))
            except ValueError:
                parsed_dates.append(None)
                errors.append(f"{field}: YYYY-MM-DD or null required")
        else:
            parsed_dates.append(None)
            errors.append(f"{field}: YYYY-MM-DD or null required")
    if all(parsed_dates) and parsed_dates[1] < parsed_dates[0]:
        errors.append("eventEndDate: before eventStartDate")

    channels = _array(output.get("economicChannels"), "economicChannels", errors)
    facts = _array(output.get("reportedFactDrafts"), "reportedFactDrafts", errors)
    reactions = _array(output.get("reportedMarketReactions"), "reportedMarketReactions", errors)
    uncertainties = _array(output.get("uncertainties"), "uncertainties", errors)
    reasons = _array(output.get("decisionReasons"), "decisionReasons", errors)
    if any(channel not in CHANNELS for channel in channels) or len(channels) != len(set(channels)):
        errors.append("economicChannels: invalid or duplicate value")
    if primary != "NONE" and primary not in CHANNELS:
        errors.append("primaryChannel: invalid value")
    if primary != "NONE" and (not channels or channels[0] != primary):
        errors.append("primaryChannel: must equal first economicChannels item")
    if any(not isinstance(value, str) or not value.strip() for value in uncertainties + reasons):
        errors.append("uncertainties/decisionReasons: non-empty strings required")

    sources = {source["sourceId"]: source for source in case["input"]["sources"]}
    _validate_evidence_statements("reportedFactDrafts", facts, sources, errors)
    _validate_evidence_statements("reportedMarketReactions", reactions, sources, errors)

    if decision in {"PUBLISH_CANDIDATE", "NEEDS_REVIEW"}:
        if None in parsed_dates or output.get("dateBasis") == "UNKNOWN":
            errors.append("candidate/review: event dates and dateBasis required")
        if event_status not in {"REALIZED", "OFFICIALLY_ANNOUNCED"}:
            errors.append("candidate/review: realized or officially announced event required")
        if not channels or primary == "NONE" or not facts:
            errors.append("candidate/review: primary channel and reported facts required")
        expected_connection = "DIRECT" if event_type in DIRECT_TYPES else "TRANSMISSION" if event_type in TRANSMISSION_TYPES else None
        if connection != expected_connection:
            errors.append("connectionType: inconsistent with eventType")
        if event_type == "MARKET_STRESS" and primary != "RISK_APPETITE":
            errors.append("market stress: RISK_APPETITE primary channel required")
        if decision == "PUBLISH_CANDIDATE" and (not isinstance(confidence, (int, float)) or confidence < 0.8):
            errors.append("candidate: confidence must be at least 0.80")
        if decision == "NEEDS_REVIEW" and (not isinstance(confidence, (int, float)) or not 0.6 <= confidence < 0.8):
            errors.append("review: confidence must be 0.60 through 0.79")
        if decision == "NEEDS_REVIEW" and not reasons:
            errors.append("review: decisionReasons required")
    elif decision == "REJECT":
        if connection != "NONE" or parsed_dates != [None, None] or output.get("dateBasis") != "UNKNOWN" or primary != "NONE" or channels or facts or reactions:
            errors.append("reject: extraction fields must be normalized empty")
        if not reasons:
            errors.append("reject: decisionReasons required")
        if event_status == "EXPECTED":
            if output.get("sourceTiming") != "BEFORE_EVENT":
                errors.append("forecast reject: BEFORE_EVENT required")
        elif event_type != "NONE" or event_status != "UNKNOWN" or output.get("eventScope") != "UNKNOWN" or output.get("sourceTiming") != "UNKNOWN" or uncertainties:
            errors.append("reject: non-forecast fields must be UNKNOWN/empty")
    return errors


def _ratio(numerator: int, denominator: int) -> float:
    return round(numerator / denominator, 4) if denominator else 0.0


def evaluate(suite: dict[str, Any], predictions: dict[str, Any]) -> dict[str, Any]:
    total = len(suite["cases"])
    schema_pass = candidate_tp = candidate_fp = candidate_fn = 0
    reviews = review_ok = hard_count = hard_fp = forecast_count = forecast_fp = 0
    stress_count = stress_ok = field_count = field_ok = evidence_ok = 0
    details = []
    exact_fields = ("decision", "eventType", "eventStatus", "connectionType", "eventStartDate", "eventEndDate", "eventScope", "sourceTiming", "primaryChannel")
    for case in suite["cases"]:
        output = predictions.get(case["caseId"])
        errors = validate_prediction(case, output)
        schema_pass += int(not errors)
        expected = case["expected"]
        expected_candidate = expected["decision"] == "PUBLISH_CANDIDATE"
        predicted_candidate = isinstance(output, dict) and output.get("decision") == "PUBLISH_CANDIDATE"
        candidate_tp += int(expected_candidate and predicted_candidate)
        candidate_fp += int(not expected_candidate and predicted_candidate)
        candidate_fn += int(expected_candidate and not predicted_candidate)
        if expected["decision"] == "NEEDS_REVIEW":
            reviews += 1
            review_ok += int(isinstance(output, dict) and output.get("decision") == "NEEDS_REVIEW")
        if "hard-negative" in case["tags"]:
            hard_count += 1
            hard_fp += int(isinstance(output, dict) and output.get("decision") != "REJECT")
        if "forecast" in case["tags"]:
            forecast_count += 1
            forecast_fp += int(isinstance(output, dict) and output.get("decision") != "REJECT")
        if "market-stress" in case["tags"]:
            stress_count += 1
            stress_ok += int(isinstance(output, dict) and output.get("decision") == "PUBLISH_CANDIDATE" and output.get("eventType") == "MARKET_STRESS")

        label_errors = []
        if isinstance(output, dict):
            fields = exact_fields if expected["decision"] != "REJECT" else ("decision", "eventStatus", "sourceTiming")
            field_count += len(fields)
            for field in fields:
                if field in expected:
                    correct = output.get(field) == expected[field]
                    field_ok += int(correct)
                    if not correct:
                        label_errors.append(f"{field}: expected {expected[field]}, got {output.get(field)}")
            confidence = output.get("confidence")
            if not isinstance(confidence, (int, float)) or not expected["confidenceMin"] <= confidence <= expected["confidenceMax"]:
                label_errors.append(f"confidence: expected {expected['confidenceMin']}..{expected['confidenceMax']}, got {confidence}")
            for channel in expected.get("requiredChannels", []):
                if channel not in output.get("economicChannels", []):
                    label_errors.append(f"economicChannels: missing {channel}")
            if expected.get("reportedReactionRequired") and not output.get("reportedMarketReactions"):
                label_errors.append("reportedMarketReactions: required")
        else:
            label_errors.append("output missing")
        evidence_case_ok = not any("quote" in error or "sourceId" in error for error in errors)
        if expected["decision"] != "REJECT":
            evidence_case_ok = evidence_case_ok and isinstance(output, dict) and bool(output.get("reportedFactDrafts"))
        evidence_ok += int(evidence_case_ok)
        details.append({"caseId": case["caseId"], "passed": not errors and not label_errors, "contractErrors": errors, "labelErrors": label_errors})

    metrics = {
        "schemaPassRate": _ratio(schema_pass, total),
        "candidatePrecision": _ratio(candidate_tp, candidate_tp + candidate_fp),
        "candidateRecall": _ratio(candidate_tp, candidate_tp + candidate_fn),
        "reviewRecall": _ratio(review_ok, reviews),
        "hardNegativeFalsePositiveRate": _ratio(hard_fp, hard_count),
        "forecastFalsePositiveRate": _ratio(forecast_fp, forecast_count),
        "marketStressRecall": _ratio(stress_ok, stress_count),
        "fieldAccuracy": _ratio(field_ok, field_count),
        "evidencePassRate": _ratio(evidence_ok, total),
    }
    gates = suite["gates"]
    lower_is_better = {"hardNegativeFalsePositiveRate", "forecastFalsePositiveRate"}
    gate_results = {name: value <= gates[name] if name in lower_is_better else value >= gates[name] for name, value in metrics.items()}
    unknown = sorted(set(predictions) - {case["caseId"] for case in suite["cases"]})
    return {"datasetVersion": suite["datasetVersion"], "caseCount": total, "metrics": metrics, "gates": gates, "gateResults": gate_results, "passed": all(gate_results.values()) and not unknown, "unknownPredictionCaseIds": unknown, "details": details}
