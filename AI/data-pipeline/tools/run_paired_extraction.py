"""1-2: run the v2.9 system on the sampled stories with the mandatory validation settings.

Before any model call the tool verifies the manifest hash, the population hash,
every required setting (model, effort, cap, rates, campaign and run-level
limits) and prints the expected maximum call count and the per-call worst-case
reservation. Any violation exits without a call. ``--dry-run`` stops there but
still writes ``old-system.json`` (stored v2.8 outputs re-evaluated, no calls).

The new system sees exactly the text the old system saw (``input.sources`` of
the stored prediction), so the comparison is text-identical. Stories only in
the stratified sample run extract-only; random-sample stories run the full
completion path.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "news-pipeline"))

from classet_data import paired_validation as pv  # noqa: E402
from classet_data.gms_options import add_gms_options, budget_from_args  # noqa: E402
from classet_data.storage import write_json  # noqa: E402

CONSECUTIVE_FAILURE_STOP = 3
STOP_CODES_PREFIXES = ("GMS_TRANSPORT_", "GMS_HTTP_", "GMS_OUTPUT_TRUNCATED", "GMS_INVALID_JSON", "GMS_REFUSAL", "GMS_CONTENT_FILTER")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--server-root", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--manifest-sha256", required=True, help="Hash printed by select_paired_samples; mismatch refuses to start")
    parser.add_argument("--sample", choices=["random", "stratified", "all"], default="all")
    parser.add_argument("--tiers", default="PILOT", help="Comma-separated random tiers to include (PILOT, RESERVE)")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--dry-run", action="store_true")
    add_gms_options(parser, require_campaign=False)
    return parser


def prepare(args) -> tuple[dict, list[dict], dict, list[str]]:
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    population = pv.load_population(args.server_root)
    pv.verify_manifest(manifest, args.manifest_sha256, population)
    stories = pv.manifest_stories(manifest, args.sample, tiers=tuple(t.strip() for t in args.tiers.split(",") if t.strip()))
    by_key = {s["storyKey"]: s for s in population["stories"]}
    for story in stories:
        story.update({k: by_key[story["storyKey"]][k] for k in ("predictionPath", "repairPath", "publishedAt")})
    prompt_chars = max((len(pv.old_source(args.server_root, s).get("content", "")) for s in stories), default=0) + 20_000
    estimate = pv.estimate_calls_and_credits(stories, prompt_chars=prompt_chars, completion_cap=args.completion_cap,
                                             prompt_rate=args.prompt_credit_per_token, completion_rate=args.completion_credit_per_token)
    problems = pv.check_required_settings(
        expected_model=args.expected_gms_model, reasoning_effort=args.gms_reasoning_effort, completion_cap=args.completion_cap,
        prompt_rate=args.prompt_credit_per_token, completion_rate=args.completion_credit_per_token,
        campaign_max_credits=args.gms_campaign_max_credits, max_credits=args.max_credits, max_gms_calls=args.max_gms_calls,
        expected_max_calls=estimate["expectedMaxCalls"], estimated_credits=estimate["estimatedCredits"])
    if args.gms_campaign_dir is None:
        problems.append("gms-campaign-dir is required (a dedicated directory for this ticket)")
    return manifest, stories, estimate, problems


def write_old_system(args, stories: list[dict]) -> None:
    records = [pv.evaluate_old_system(args.server_root, s) for s in stories]
    write_json(args.output / "old-system.json", {"schemaVersion": pv.OLD_SYSTEM_SCHEMA, "generatedAt": pv.utc_now(),
                                                 "serverRoot": str(args.server_root.name), "records": records})


def _utf8_stdout() -> None:
    """Windows consoles default to cp949; the tools print Korean and box characters."""
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def main(argv: list[str] | None = None) -> int:
    _utf8_stdout()
    args = build_parser().parse_args(argv)
    args.output.mkdir(parents=True, exist_ok=True)
    manifest, stories, estimate, problems = prepare(args)
    plan = {"manifestSha256": manifest["manifestSha256"], "populationSha256": manifest["populationSha256"], "sample": args.sample,
            "tiers": args.tiers, "estimate": estimate,
            "settings": {"expectedModel": args.expected_gms_model, "reasoningEffort": args.gms_reasoning_effort,
                         "completionCap": args.completion_cap, "rates": [args.prompt_credit_per_token, args.completion_credit_per_token],
                         "campaignMaxCredits": args.gms_campaign_max_credits, "maxCredits": args.max_credits, "maxGmsCalls": args.max_gms_calls,
                         "perDayCap": "n/a (manifest-driven)", "storyCap": "n/a (manifest-driven)"},
            "problems": problems, "dryRun": args.dry_run}
    write_old_system(args, stories)
    write_json(args.output / "run-plan.json", plan)
    print(json.dumps(plan, ensure_ascii=False, indent=2))
    if problems:
        print("REFUSED: required settings not met; no GMS call was made", file=sys.stderr)
        return 2
    if args.dry_run:
        return 0

    from classet_data.news import collect  # imported late so dry-run never touches GMS settings

    results, ledger, consecutive_failures, stopped = [], [], 0, None
    with budget_from_args(args) as budget:
        for story in stories:
            if stopped:
                results.append({"storyKey": story["storyKey"], "status": "SKIPPED", "reason": stopped})
                continue
            source = pv.old_source(args.server_root, story)  # raises on content hash mismatch -> stop condition
            story_output = args.output / "stories" / story["storyKey"]
            result = collect(
                story_output, args.version, limit=1,
                candidates=[{"url": source["url"], "title": source["title"], "domain": source["publisher"]}],
                prepared_sources={source["url"]: source}, analysis_mode="CATALOG", cluster_id=story["storyKey"],
                selection_extra={"sparkStoryKey": story["storyKey"], "intakeRank": story.get("intakeRank"), "pairedSample": True},
                requested_range=manifest.get("requestedRange"), budget=budget, completion_cap=args.completion_cap,
                cache_root=args.gms_cache_dir, expected_model=args.expected_gms_model, reasoning_effort=args.gms_reasoning_effort,
                extract_only=story["extractOnly"],
            )
            calls = [{"storyKey": story["storyKey"], **call} for call in result.get("gmsCalls", [])]
            ledger.extend(calls)
            codes = [f.get("code") for f in result.get("failures", [])]
            provider_failure = any(str(code).startswith(STOP_CODES_PREFIXES) for code in codes)
            consecutive_failures = consecutive_failures + 1 if provider_failure else 0
            results.append({"storyKey": story["storyKey"], "sourceId": story["sourceId"], "inRandom": story["inRandom"],
                            "inStratified": story["inStratified"], "extractOnly": story["extractOnly"], "status": result.get("status"),
                            "publishedCount": result.get("publishedCount", 0), "failureCodes": codes,
                            "decision": pv.evaluate_new_system(story_output, story["sourceId"])})
            if result.get("status") == "BUDGET_STOPPED":
                stopped = "GMS_BUDGET_EXCEEDED"
            elif consecutive_failures >= CONSECUTIVE_FAILURE_STOP:
                stopped = "CONSECUTIVE_PROVIDER_FAILURES"
        snapshot = budget.snapshot()
    write_json(args.output / "paired-run-result.json", {
        "schemaVersion": pv.RUN_RESULT_SCHEMA, "generatedAt": pv.utc_now(), "version": args.version, "sample": args.sample, "tiers": args.tiers,
        "manifestSha256": manifest["manifestSha256"], "stopped": stopped, "stories": results, "gmsBudget": snapshot,
        "settings": plan["settings"]})
    write_json(args.output / "gms-usage-ledger.json", {"schemaVersion": "gms-usage-ledger.v1", "generatedAt": pv.utc_now(),
                                                       "budget": snapshot, "calls": ledger})
    print(json.dumps({"stories": len(results), "stopped": stopped, "calls": len([c for c in ledger if not c.get("cacheHit")]),
                      "estimatedCredits": snapshot.get("totals", {}).get("estimatedCredits") if isinstance(snapshot, dict) else None}, ensure_ascii=False))
    return 0 if not stopped else 3


if __name__ == "__main__":
    raise SystemExit(main())
