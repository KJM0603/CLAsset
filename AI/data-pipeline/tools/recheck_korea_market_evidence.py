"""Offline counterfactual for the Korea-market evidence publication gate.

Reads preserved v2.8 server outputs and v2.9 paired-run outputs.  It never
uses the network or GMS.  Historical v2.8 validation remains unchanged; this
tool separately asks what the current deterministic policy would decide.
"""
from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path

from classet_data.news_contract import finalize_and_validate
from classet_data.paired_validation import load_population
from classet_news.relevance_policy import finalize_relevance_output


def read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def current_v28_decision(server_root: Path, story: dict) -> dict:
    if not story.get("predictionPath"):
        return {"decision": None, "errors": ["PREDICTION_MISSING"]}
    prediction = read(server_root / story["predictionPath"])
    payload, raw = prediction["input"], prediction["rawOutput"]
    _, errors = finalize_and_validate(payload, raw, family="v2.8")
    if errors and story.get("repairPath"):
        raw = read(server_root / story["repairPath"])["rawOutput"]
        _, errors = finalize_and_validate(payload, raw, family="v2.8")
    if errors:
        return {"decision": None, "errors": errors}
    output = finalize_relevance_output(raw)
    return {
        "decision": output["decision"],
        "marketScope": raw.get("marketScope"),
        "eventType": raw.get("eventType"),
        "reasons": output.get("decisionReasons", []),
        "errors": [],
    }


def raw_prediction(cache_root: Path, source_id: str) -> dict | None:
    for path in sorted((cache_root / "predictions").glob("*.json")):
        value = read(path)
        sources = value.get("input", {}).get("sources", [])
        if "rawOutput" in value and sources and sources[0].get("sourceId") == source_id:
            return value
    return None


def current_v29_decision(cache_root: Path, source_id: str) -> dict:
    prediction = raw_prediction(cache_root, source_id)
    if prediction is None:
        return {"decision": None, "errors": ["PREDICTION_MISSING"]}
    payload, raw = prediction["input"], prediction["rawOutput"]
    output, errors = finalize_and_validate(payload, raw)
    if errors:
        for path in sorted((cache_root / "repairs").glob("*.json"), reverse=True):
            candidate = read(path)
            sources = candidate.get("input", {}).get("sources", [])
            if sources and sources[0].get("sourceId") != source_id:
                continue
            output, errors = finalize_and_validate(payload, candidate["rawOutput"])
            if not errors:
                break
    return {
        "decision": None if errors else output["decision"],
        "marketScope": raw.get("marketScope"),
        "eventType": raw.get("eventType"),
        "reasons": [] if errors else output.get("decisionReasons", []),
        "errors": list(errors),
    }


def run(server_root: Path, paired_run: Path, paired_cache: Path) -> dict:
    population = load_population(server_root)
    published = [story for story in population["stories"] if story["oldOutcome"] in {"PUBLISHED", "PUBLISHED_PREPATCH_ONLY"}]
    server_rows = []
    for story in published:
        result = current_v28_decision(server_root, story)
        server_rows.append({
            "storyKey": story["storyKey"], "title": story.get("title"),
            "oldOutcome": story["oldOutcome"], **result,
        })

    paired_result = read(paired_run / "paired-run-result.json")
    paired_rows = []
    for story in paired_result["stories"]:
        result = current_v29_decision(paired_cache, story["sourceId"])
        paired_rows.append({
            "storyKey": story["storyKey"],
            "oldDecision": (story.get("decision") or {}).get("decision"),
            **result,
        })

    return {
        "mode": "OFFLINE_NO_GMS",
        "serverPublished": {
            "input": len(server_rows),
            "currentDecisions": dict(sorted(Counter(row["decision"] for row in server_rows).items(), key=lambda item: str(item[0]))),
            "rows": server_rows,
        },
        "paired": {
            "input": len(paired_rows),
            "oldDecisions": dict(sorted(Counter(row["oldDecision"] for row in paired_rows).items(), key=lambda item: str(item[0]))),
            "currentDecisions": dict(sorted(Counter(row["decision"] for row in paired_rows).items(), key=lambda item: str(item[0]))),
            "rows": paired_rows,
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--server-root", type=Path, required=True)
    parser.add_argument("--paired-run", type=Path, required=True)
    parser.add_argument("--paired-cache", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = run(args.server_root, args.paired_run, args.paired_cache)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "output": str(args.output),
        "serverPublished": {key: value for key, value in report["serverPublished"].items() if key != "rows"},
        "paired": {key: value for key, value in report["paired"].items() if key != "rows"},
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
