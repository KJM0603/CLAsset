"""Offline evaluator for relevance prompt outputs; it never calls a model."""

from __future__ import annotations

import argparse
import json
import re
from datetime import date
from pathlib import Path
from typing import Any


DECISIONS = {"PUBLISH_CANDIDATE", "REJECT"}
CONNECTIONS = {"DIRECT", "TRANSMISSION", "NONE"}
SCOPES = {"DAILY", "MULTI_DAY", "STRUCTURAL", "UNKNOWN"}
TIMINGS = {"BEFORE_EVENT", "DURING_EVENT", "AFTER_EVENT", "MIXED", "UNKNOWN"}
CHANNELS = {"INTEREST_RATE", "INFLATION", "FX", "TRADE", "SUPPLY_CHAIN", "ENERGY", "EMPLOYMENT", "FINANCIAL_STABILITY", "INDUSTRIAL_PRODUCTION", "RISK_APPETITE"}
ASSETS = {"EQUITY", "BOND", "GOLD", "CASH"}
OUTPUT_KEYS = {"decision", "connectionType", "confidence", "eventStartDate", "eventEndDate", "eventScope", "sourceTiming", "economicChannels", "relatedAssets", "confirmedFactDrafts", "possibleImpactPathDrafts", "uncertainties", "rejectionReasons"}
UNCERTAINTY = re.compile(r"(가능|수 있|우려|압력|영향|may|might|could|possible)", re.I)


def load_suite(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def load_predictions(path: Path) -> dict[str, Any]:
    predictions: dict[str, Any] = {}
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        item = json.loads(line)
        case_id = item.get("caseId")
        if not isinstance(case_id, str) or not case_id:
            raise ValueError(f"predictions line {line_number}: caseId required")
        if case_id in predictions:
            raise ValueError(f"predictions line {line_number}: duplicate caseId {case_id}")
        predictions[case_id] = item.get("output")
    return predictions


def _array(value: Any, field: str, errors: list[str]) -> list[Any]:
    if not isinstance(value, list):
        errors.append(f"{field}: array required")
        return []
    return value


def _unique_enum(values: list[Any], allowed: set[str], field: str, errors: list[str]) -> None:
    if any(value not in allowed for value in values):
        errors.append(f"{field}: invalid value")
    if len(values) != len(set(values)):
        errors.append(f"{field}: duplicate value")


def validate_prediction(case: dict[str, Any], output: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(output, dict):
        return ["output: object required"]
    missing = OUTPUT_KEYS - set(output)
    extra = set(output) - OUTPUT_KEYS
    if missing:
        errors.append("output: missing " + ", ".join(sorted(missing)))
    if extra:
        errors.append("output: unexpected " + ", ".join(sorted(extra)))

    decision = output.get("decision")
    connection = output.get("connectionType")
    confidence = output.get("confidence")
    if decision not in DECISIONS:
        errors.append("decision: invalid value")
    if connection not in CONNECTIONS:
        errors.append("connectionType: invalid value")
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
    if output.get("eventScope") not in SCOPES:
        errors.append("eventScope: invalid value")
    if output.get("sourceTiming") not in TIMINGS:
        errors.append("sourceTiming: invalid value")

    channels = _array(output.get("economicChannels"), "economicChannels", errors)
    assets = _array(output.get("relatedAssets"), "relatedAssets", errors)
    facts = _array(output.get("confirmedFactDrafts"), "confirmedFactDrafts", errors)
    paths = _array(output.get("possibleImpactPathDrafts"), "possibleImpactPathDrafts", errors)
    uncertainties = _array(output.get("uncertainties"), "uncertainties", errors)
    reasons = _array(output.get("rejectionReasons"), "rejectionReasons", errors)
    _unique_enum(channels, CHANNELS, "economicChannels", errors)
    _unique_enum(assets, ASSETS, "relatedAssets", errors)
    if any(not isinstance(value, str) or not value.strip() for value in uncertainties):
        errors.append("uncertainties: non-empty strings required")
    if any(not isinstance(value, str) or not value.strip() for value in reasons):
        errors.append("rejectionReasons: non-empty strings required")

    sources = {source["sourceId"]: source for source in case["input"]["sources"]}
    for index, fact in enumerate(facts):
        if not isinstance(fact, dict) or set(fact) != {"text", "evidence"} or not isinstance(fact.get("text"), str) or not fact["text"].strip():
            errors.append(f"confirmedFactDrafts[{index}]: invalid object")
            continue
        evidence = _array(fact.get("evidence"), f"confirmedFactDrafts[{index}].evidence", errors)
        if not evidence:
            errors.append(f"confirmedFactDrafts[{index}].evidence: at least one item required")
        for evidence_index, item in enumerate(evidence):
            if not isinstance(item, dict) or set(item) != {"sourceId", "quote"}:
                errors.append(f"confirmedFactDrafts[{index}].evidence[{evidence_index}]: invalid object")
                continue
            source = sources.get(item.get("sourceId"))
            quote = item.get("quote")
            if source is None:
                errors.append(f"confirmedFactDrafts[{index}]: unknown sourceId")
            elif not isinstance(quote, str) or " ".join(quote.split()).casefold() not in " ".join(source["content"].split()).casefold():
                errors.append(f"confirmedFactDrafts[{index}]: quote not found in source")

    for index, path in enumerate(paths):
        if not isinstance(path, dict) or set(path) != {"text", "relatedAssets", "basisSourceIds"}:
            errors.append(f"possibleImpactPathDrafts[{index}]: invalid object")
            continue
        text = path.get("text")
        path_assets = _array(path.get("relatedAssets"), f"possibleImpactPathDrafts[{index}].relatedAssets", errors)
        basis = _array(path.get("basisSourceIds"), f"possibleImpactPathDrafts[{index}].basisSourceIds", errors)
        if not isinstance(text, str) or not text.strip() or not UNCERTAINTY.search(text):
            errors.append(f"possibleImpactPathDrafts[{index}].text: uncertainty wording required")
        if not path_assets or any(value not in ASSETS for value in path_assets):
            errors.append(f"possibleImpactPathDrafts[{index}].relatedAssets: invalid")
        if not basis or any(value not in sources for value in basis):
            errors.append(f"possibleImpactPathDrafts[{index}].basisSourceIds: invalid")

    if decision == "PUBLISH_CANDIDATE":
        if connection not in {"DIRECT", "TRANSMISSION"}:
            errors.append("candidate: DIRECT or TRANSMISSION required")
        if not isinstance(confidence, (int, float)) or confidence < 0.8:
            errors.append("candidate: confidence must be at least 0.80")
        if None in parsed_dates:
            errors.append("candidate: event dates required")
        if not channels or not assets or not facts or not paths:
            errors.append("candidate: channels, assets, facts and paths required")
        if reasons:
            errors.append("candidate: rejectionReasons must be empty")
    elif decision == "REJECT":
        if channels or assets or facts or paths:
            errors.append("reject: channels, assets, facts and paths must be empty")
        if not reasons:
            errors.append("reject: rejectionReasons required")
    return errors


def _ratio(numerator: int, denominator: int) -> float:
    return round(numerator / denominator, 4) if denominator else 0.0


def evaluate(suite: dict[str, Any], predictions: dict[str, Any]) -> dict[str, Any]:
    details: list[dict[str, Any]] = []
    tp = fp = fn = 0
    hard_negative_count = hard_negative_fp = 0
    schema_pass = connection_ok = scope_ok = timing_ok = evidence_pass = 0
    positive_count = 0
    label_pass = date_count = date_ok_count = 0
    total = len(suite["cases"])
    for case in suite["cases"]:
        case_id = case["caseId"]
        output = predictions.get(case_id)
        errors = validate_prediction(case, output)
        if not errors:
            schema_pass += 1
        expected = case["expected"]
        predicted_decision = output.get("decision") if isinstance(output, dict) else None
        expected_positive = expected["decision"] == "PUBLISH_CANDIDATE"
        predicted_positive = predicted_decision == "PUBLISH_CANDIDATE"
        positive_count += int(expected_positive)
        tp += int(expected_positive and predicted_positive)
        fp += int(not expected_positive and predicted_positive)
        fn += int(expected_positive and not predicted_positive)
        if "hard-negative" in case.get("tags", []):
            hard_negative_count += 1
            hard_negative_fp += int(predicted_positive)
        if expected_positive and isinstance(output, dict):
            connection_ok += int(output.get("connectionType") == expected["connectionType"])
            scope_ok += int(output.get("eventScope") == expected["eventScope"])
            timing_ok += int(output.get("sourceTiming") == expected["sourceTiming"])
        quote_required = expected.get("mustQuote")
        has_evidence = bool(
            isinstance(output, dict)
            and any(
                fact.get("evidence")
                for fact in output.get("confirmedFactDrafts", [])
                if isinstance(fact, dict)
            )
        )
        quote_ok = not quote_required or has_evidence
        evidence_pass += int(quote_ok and not any("quote" in error or "sourceId" in error for error in errors))
        label_errors = []
        for field in ("decision", "connectionType", "eventScope", "sourceTiming"):
            actual = output.get(field) if isinstance(output, dict) else None
            if actual != expected[field]:
                label_errors.append(f"{field}: expected {expected[field]}, got {actual}")
        if isinstance(output, dict):
            for channel in expected["requiredChannels"]:
                if channel not in output.get("economicChannels", []):
                    label_errors.append(f"economicChannels: missing {channel}")
            for channel in output.get("economicChannels", []):
                if channel not in expected.get("allowedChannels", expected["requiredChannels"]):
                    label_errors.append(f"economicChannels: unsupported {channel}")
            for asset in expected["requiredAssets"]:
                if asset not in output.get("relatedAssets", []):
                    label_errors.append(f"relatedAssets: missing {asset}")
            for asset in output.get("relatedAssets", []):
                if asset not in expected.get("allowedAssets", expected["requiredAssets"]):
                    label_errors.append(f"relatedAssets: unsupported {asset}")
        # v2 suite extensions (ignored when the suite does not define them)
        date_expected = "eventStartDate" in expected or "eventEndDate" in expected
        date_ok = True
        if isinstance(output, dict) and date_expected:
            for field in ("eventStartDate", "eventEndDate"):
                if field in expected and output.get(field) != expected[field]:
                    label_errors.append(f"{field}: expected {expected[field]}, got {output.get(field)}")
                    date_ok = False
        if date_expected:
            date_count += 1
            date_ok_count += int(date_ok and isinstance(output, dict))
        asset_table = suite.get("assetTable")
        if asset_table and isinstance(output, dict) and predicted_positive:
            channels = output.get("economicChannels") or []
            row = asset_table.get(channels[0]) if channels else None
            if row is not None and output.get("relatedAssets") != row:
                label_errors.append(f"relatedAssets: expected table row {row} for {channels[0]}, got {output.get('relatedAssets')}")
        if suite.get("templatedImpactPaths") and isinstance(output, dict) and predicted_positive:
            paths = output.get("possibleImpactPathDrafts") or []
            assets = output.get("relatedAssets") or []
            if len(paths) != len(assets):
                label_errors.append(f"possibleImpactPathDrafts: expected one path per asset ({len(assets)}), got {len(paths)}")
            for index, path in enumerate(paths):
                if not isinstance(path, dict):
                    continue
                if len(path.get("relatedAssets") or []) != 1:
                    label_errors.append(f"possibleImpactPathDrafts[{index}]: exactly one asset required")
                if re.search(r"\d", str(path.get("text", ""))):
                    label_errors.append(f"possibleImpactPathDrafts[{index}]: numbers are not allowed in impact path text")
        label_pass += int(not errors and not label_errors)
        details.append({"caseId": case_id, "passed": not errors and not label_errors, "contractErrors": errors, "labelErrors": label_errors})

    metrics = {
        "schemaPassRate": _ratio(schema_pass, total),
        "decisionPrecision": _ratio(tp, tp + fp),
        "decisionRecall": _ratio(tp, tp + fn),
        "hardNegativeFalsePositiveRate": _ratio(hard_negative_fp, hard_negative_count),
        "connectionAccuracy": _ratio(connection_ok, positive_count),
        "eventScopeAccuracy": _ratio(scope_ok, positive_count),
        "sourceTimingAccuracy": _ratio(timing_ok, positive_count),
        "evidencePassRate": _ratio(evidence_pass, total),
        "labelPassRate": _ratio(label_pass, total),
    }
    if date_count:
        metrics["dateAccuracy"] = _ratio(date_ok_count, date_count)
    gates = suite["gates"]
    gate_results = {
        name: (value <= gates[name] if name == "hardNegativeFalsePositiveRate" else value >= gates[name])
        for name, value in metrics.items()
        if name in gates
    }
    unknown = sorted(set(predictions) - {case["caseId"] for case in suite["cases"]})
    return {"datasetVersion": suite["datasetVersion"], "caseCount": total, "metrics": metrics, "gates": gates, "gateResults": gate_results, "passed": all(gate_results.values()) and not unknown, "unknownPredictionCaseIds": unknown, "details": details}


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate relevance-v2 JSONL predictions")
    parser.add_argument("--cases", type=Path, required=True)
    parser.add_argument("--predictions", type=Path, required=True)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = evaluate(load_suite(args.cases), load_predictions(args.predictions))
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered + "\n", encoding="utf-8")
    else:
        print(rendered)


if __name__ == "__main__":
    main()
