"""Run the fixed relevance suite through GMS and score its real outputs."""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from .gms_client import GMSClient
from .prompt_eval import evaluate as evaluate_v2, load_suite
from .prompt_eval_v25 import evaluate as evaluate_v25
from .relevance_policy import finalize_relevance_output
from .settings import GMSSettings


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run relevance-v2 against SSAFY GMS")
    parser.add_argument("--prompt", type=Path, required=True)
    parser.add_argument("--schema", type=Path, required=True)
    parser.add_argument("--cases", type=Path, required=True)
    parser.add_argument("--predictions", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args()

    settings = GMSSettings()
    prompt = args.prompt.read_text(encoding="utf-8")
    schema = json.loads(args.schema.read_text(encoding="utf-8"))
    suite = load_suite(args.cases)
    client = GMSClient(settings)

    prediction_rows = []
    predictions = {}
    for case in suite["cases"]:
        raw_output = client.complete_json(
            developer_prompt=prompt,
            user_payload=case["input"],
            output_schema=schema,
        )
        output = finalize_relevance_output(raw_output) if suite.get("postprocessorVersion") == "2.7" else raw_output
        prediction_rows.append({"caseId": case["caseId"], "output": output, "rawOutput": raw_output})
        predictions[case["caseId"]] = output

    args.predictions.parent.mkdir(parents=True, exist_ok=True)
    args.predictions.write_text(
        "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in prediction_rows),
        encoding="utf-8",
    )
    evaluator = evaluate_v25 if suite.get("evaluatorVersion") == "2.5" else evaluate_v2
    report = evaluator(suite, predictions)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    manifest = {
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "provider": "SSAFY_GMS",
        "endpoint": settings.chat_completions_url,
        "model": settings.model,
        "promptSha256": _sha256(prompt),
        "schemaSha256": _sha256(json.dumps(schema, ensure_ascii=False, sort_keys=True)),
        "datasetVersion": suite["datasetVersion"],
        "postprocessorVersion": suite.get("postprocessorVersion"),
        "caseCount": len(suite["cases"]),
        "passed": report["passed"],
    }
    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"model": settings.model, "cases": len(suite["cases"]), "passed": report["passed"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
