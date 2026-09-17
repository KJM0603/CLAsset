"""Paired validation of the v2.9 system against a stored old-system run (S15P21A607-167).

Everything here is offline: it reads a server handoff directory (the 14-day run
artifacts), classifies each story's *old-system* outcome, draws the two samples
described in the plan (random for publish rate, stratified for diagnosis),
re-evaluates stored v2.8 outputs with the v2.8 family validator, and computes
report figures. No network, no GMS. The runner tool is the only place that
calls the model, and it imports from here.

Population = stories of the final run whose source fetch succeeded
(``sourceAttempts`` code ``SELECTED``). The sampling unit is the candidate
story; same-event stories are *not* merged before sampling.
"""
from __future__ import annotations

from datetime import datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import random

from .news_contract import finalize_and_validate
from .storage import digest

MANIFEST_SCHEMA = "paired-sample-manifest.v1"
OLD_SYSTEM_SCHEMA = "paired-old-system.v1"
RUN_RESULT_SCHEMA = "paired-run-result.v1"

PUBLISHED_LAYER = {"PUBLISHED", "PUBLISHED_PREPATCH_ONLY"}
POLICY_LAYER = {"REJECT", "NEEDS_REVIEW", "EVENT_OUTSIDE_REQUESTED_RANGE"}
FAILURE_LAYER = {"MODEL_CONTRACT_INVALID", "SEMANTIC_REVIEW_FAILED"}

# The validation command's mandatory settings (plan §1). Defaults in gms_options differ on purpose.
REQUIRED_SETTINGS = {
    "expectedModel": "gpt-5-nano",
    "reasoningEffort": "low",
    "completionCap": 4000,
    "promptCreditPerToken": 0.0005,
    "completionCreditPerToken": 0.004,
    "campaignMaxCredits": 2000.0,
}
# Cost hypotheses used only for the pre-run estimate (plan §4.1); real figures come from the ledger.
ESTIMATED_EXTRACT_CREDITS = 8.4
ESTIMATED_DATE_REPAIR_SHARE = 0.26
ESTIMATED_COMPLETION_CREDITS = 1.7
ASSUMED_PUBLISH_RATE_FOR_ESTIMATE = 0.15
CHARS_PER_TOKEN_ESTIMATE = 2


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def canonical_sha256(value) -> str:
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()


def _read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def source_id_for(url: str) -> str:
    return "SRC-" + digest(url.encode())[:20]


# --------------------------------------------------------------------------- population

def _published_story_keys(drafts_path: Path) -> dict[str, dict]:
    if not drafts_path.exists():
        return {}
    keys = {}
    for issue in _read_json(drafts_path).get("issues", []):
        key = (issue.get("selection") or {}).get("sparkStoryKey")
        if key:
            keys[key] = {"issueId": issue.get("issueId"), "title": issue.get("title"), "eventScope": issue.get("eventScope")}
    return keys


def _prediction_for(story_dir: Path, source_id: str) -> Path | None:
    predictions = sorted((story_dir / "predictions").glob("*.json")) if (story_dir / "predictions").exists() else []
    for path in predictions:
        record = _read_json(path)
        sources = record.get("input", {}).get("sources", [])
        if sources and sources[0].get("sourceId") == source_id:
            return path
    return predictions[0] if len(predictions) == 1 else None


def _repair_for(story_dir: Path, prediction_path: Path | None) -> Path | None:
    repairs = sorted((story_dir / "repairs").glob("*.json")) if (story_dir / "repairs").exists() else []
    if prediction_path is None or not repairs:
        return None
    stem = prediction_path.stem
    for path in repairs:
        original = str(_read_json(path).get("originalPrediction", ""))
        if original.replace("\\", "/").rstrip("/").endswith(stem + ".json") or stem in original:
            return path
    return repairs[0] if len(repairs) == 1 else None


def load_population(server_root: Path) -> dict:
    """Stories of the final run whose source was fetched, with their old-system outcome.

    ``server_root`` is the directory holding ``candidates/`` and ``news/`` as
    delivered by the data server (README-server-handoff.md layout).
    """
    server_root = Path(server_root)
    news = server_root / "news"
    candidates = _read_json(server_root / "candidates" / "candidates.json")
    entries = {entry["storyKey"]: entry for entry in candidates["candidates"]}
    result = _read_json(news / "collection-result.json")
    selected: dict[str, str] = {}
    for attempt in result.get("sourceAttempts", []):
        if attempt.get("code") == "SELECTED":
            selected[attempt["storyKey"]] = attempt["sourceId"]
    failures: dict[str, str] = {}
    for failure in result.get("failures", []):
        key, source_id = failure.get("storyKey"), failure.get("sourceId")
        if key in selected and (source_id is None or source_id == selected[key]):
            failures[key] = failure["code"]  # the collect()-stage code for the selected source wins (last write)
    published = _published_story_keys(news / "drafts.json")
    prepatch = _published_story_keys(news / "drafts-prepatch.json")
    stories = []
    for key in sorted(selected):
        entry = entries.get(key, {})
        source_id = selected[key]
        options = {source_id_for(option["url"]): option for option in entry.get("sourceOptions", [])}
        option = options.get(source_id, {})
        story_dir = news / "stories" / key
        prediction_path = _prediction_for(story_dir, source_id)
        repair_path = _repair_for(story_dir, prediction_path)
        if key in published:
            outcome = "PUBLISHED"
        elif key in prepatch:
            outcome = "PUBLISHED_PREPATCH_ONLY"
        else:
            outcome = failures.get(key, "UNKNOWN")
        layer = ("PUBLISHED" if outcome in PUBLISHED_LAYER else "POLICY" if outcome in POLICY_LAYER
                 else "FAILURE" if outcome in FAILURE_LAYER else "OTHER")
        content_sha = None
        published_at = None
        if prediction_path is not None:
            source = _read_json(prediction_path)["input"]["sources"][0]
            content_sha = digest(source.get("content", "").encode("utf-8"))
            published_at = source.get("publishedAt")
        stories.append({
            "storyKey": key, "sourceId": source_id, "url": option.get("url"), "title": option.get("title"),
            "domain": option.get("domain"), "language": option.get("sourceLanguage", "und"), "eventDate": entry.get("eventDate"),
            "intakeRank": (entry.get("selection") or {}).get("rank"), "publishedAt": published_at,
            "contentSha256": content_sha, "oldOutcome": outcome, "oldLayer": layer,
            "finalFailureCode": failures.get(key) if key not in published else None,
            "predictionPath": str(prediction_path.relative_to(server_root)).replace("\\", "/") if prediction_path else None,
            "repairPath": str(repair_path.relative_to(server_root)).replace("\\", "/") if repair_path else None,
            "oldIssue": published.get(key) or prepatch.get(key),
        })
    counts = {"candidateCount": len(candidates["candidates"]), "populationSize": len(stories),
              "byOutcome": _count(stories, "oldOutcome"), "byLayer": _count(stories, "oldLayer")}
    population_sha = canonical_sha256([[s["storyKey"], s["sourceId"], s["contentSha256"], s["oldOutcome"]] for s in stories])
    return {"serverRoot": server_root.name, "requestedRange": candidates.get("requestedRange"), "analysisMode": candidates.get("analysisMode"),
            "counts": counts, "populationSha256": population_sha, "stories": stories}


def _count(items, field) -> dict:
    counts: dict[str, int] = {}
    for item in items:
        counts[str(item.get(field))] = counts.get(str(item.get(field)), 0) + 1
    return dict(sorted(counts.items()))


# --------------------------------------------------------------------------- sampling

def _slim(story: dict, **extra) -> dict:
    keep = ("storyKey", "sourceId", "url", "title", "domain", "language", "eventDate", "intakeRank", "contentSha256", "oldOutcome", "oldLayer")
    return {**{key: story[key] for key in keep}, **extra}


def select_samples(population: dict, *, seed: str, random_size: int = 40, reserve_to: int = 120,
                   policy_size: int = 10, failure_size: int = 10) -> dict:
    """Random sample (candidate-level, no merging) plus a stratified diagnostic sample.

    The random order is fixed by ``seed``; positions 1..random_size are the
    first pilot and positions random_size+1..reserve_to are pre-committed
    expansion candidates (plan §4.5) so nobody picks them after seeing results.
    """
    if random_size < 1 or reserve_to < random_size:
        raise ValueError("SAMPLE_SIZES_INVALID")
    stories = {s["storyKey"]: s for s in population["stories"]}
    keys = sorted(stories)
    order = list(keys)
    random.Random(f"{seed}|random").shuffle(order)
    order = order[:reserve_to]
    random_sample = [_slim(stories[k], position=i + 1, tier="PILOT" if i < random_size else "RESERVE") for i, k in enumerate(order)]
    published = [_slim(stories[k], layer="PUBLISHED", prepatchOnly=stories[k]["oldOutcome"] == "PUBLISHED_PREPATCH_ONLY")
                 for k in keys if stories[k]["oldLayer"] == "PUBLISHED"]
    policy_keys = [k for k in keys if stories[k]["oldLayer"] == "POLICY"]
    failure_keys = [k for k in keys if stories[k]["oldLayer"] == "FAILURE"]
    random.Random(f"{seed}|policy").shuffle(policy_keys)
    random.Random(f"{seed}|failure").shuffle(failure_keys)
    policy = [_slim(stories[k], layer="POLICY") for k in policy_keys[:policy_size]]
    failure = [_slim(stories[k], layer="FAILURE") for k in failure_keys[:failure_size]]
    stratified_keys = {s["storyKey"] for s in published + policy + failure}
    pilot_keys = {s["storyKey"] for s in random_sample if s["tier"] == "PILOT"}
    per_day: dict[str, int] = {}
    for key in pilot_keys | stratified_keys:
        day = stories[key]["eventDate"] or "?"
        per_day[day] = per_day.get(day, 0) + 1
    manifest = {
        "schemaVersion": MANIFEST_SCHEMA, "createdAt": utc_now(), "seed": seed,
        "serverRoot": population["serverRoot"], "requestedRange": population["requestedRange"],
        "populationSha256": population["populationSha256"], "populationSize": population["counts"]["populationSize"],
        "candidateCount": population["counts"]["candidateCount"], "populationByOutcome": population["counts"]["byOutcome"],
        "sizes": {"randomPilot": random_size, "randomReserveTo": reserve_to, "published": len(published), "policy": len(policy), "failure": len(failure)},
        "randomSample": random_sample,
        "stratified": {"published": published, "policy": policy, "failure": failure},
        "overlap": sorted(pilot_keys & stratified_keys),
        "distribution": {
            "pilotLanguages": _count([stories[k] for k in pilot_keys], "language"),
            "pilotOldOutcomes": _count([stories[k] for k in pilot_keys], "oldOutcome"),
            "perDayMax": max(per_day.values()) if per_day else 0, "distinctStories": len(pilot_keys | stratified_keys),
        },
    }
    manifest["manifestSha256"] = manifest_sha256(manifest)
    return manifest


def manifest_sha256(manifest: dict) -> str:
    return canonical_sha256({k: v for k, v in manifest.items() if k != "manifestSha256"})


def verify_manifest(manifest: dict, expected_sha: str | None, population: dict | None = None) -> None:
    if manifest.get("schemaVersion") != MANIFEST_SCHEMA:
        raise ValueError("MANIFEST_SCHEMA_MISMATCH")
    actual = manifest_sha256(manifest)
    if actual != manifest.get("manifestSha256") or (expected_sha is not None and actual != expected_sha.strip().lower()):
        raise ValueError("MANIFEST_SHA256_MISMATCH")
    if population is not None and population["populationSha256"] != manifest["populationSha256"]:
        raise ValueError("POPULATION_SHA256_MISMATCH")


def manifest_stories(manifest: dict, sample: str, *, tiers=("PILOT",)) -> list[dict]:
    """Stories to run for ``sample`` in {'random','stratified','all'}; each carries ``inRandom``/``inStratified``."""
    random_keys = {s["storyKey"] for s in manifest["randomSample"] if s["tier"] in tiers}
    stratified = [s for layer in ("published", "policy", "failure") for s in manifest["stratified"][layer]]
    stratified_keys = {s["storyKey"] for s in stratified}
    chosen: dict[str, dict] = {}
    if sample in {"random", "all"}:
        for story in manifest["randomSample"]:
            if story["tier"] in tiers:
                chosen[story["storyKey"]] = dict(story)
    if sample in {"stratified", "all"}:
        for story in stratified:
            chosen.setdefault(story["storyKey"], dict(story))
    for key, story in chosen.items():
        story["inRandom"] = key in random_keys
        story["inStratified"] = key in stratified_keys
        story["extractOnly"] = not story["inRandom"]
    return list(chosen.values())


# --------------------------------------------------------------------------- old-system evaluation

def evaluate_old_system(server_root: Path, story: dict) -> dict:
    """Re-evaluate the stored v2.8 output (and its repair) with the v2.8-family validator. No model calls."""
    server_root = Path(server_root)
    record = {"storyKey": story["storyKey"], "sourceId": story["sourceId"], "recordedOutcome": story["oldOutcome"],
              "decision": None, "firstPassErrors": [], "repaired": False, "errors": [], "model": None}
    if not story.get("predictionPath"):
        record["errors"] = ["PREDICTION_MISSING"]
        return record
    prediction = _read_json(server_root / story["predictionPath"])
    record["model"] = prediction.get("model")
    payload, raw = prediction["input"], prediction["rawOutput"]
    output, errors = finalize_and_validate(payload, raw, family="v2.8")
    record["firstPassErrors"] = list(errors)
    if errors and story.get("repairPath"):
        repaired = _read_json(server_root / story["repairPath"])["rawOutput"]
        output, errors = finalize_and_validate(payload, repaired, family="v2.8")
        record["repaired"] = True
    record["errors"] = list(errors)
    if not errors:
        record["decision"] = output["decision"]
        record.update({key: output.get(key) for key in ("confidence", "eventType", "eventStatus", "eventStartDate", "eventEndDate",
                                                        "dateBasis", "eventScope", "primaryChannel", "economicRelevance", "decisionReasons")})
        record["facts"] = [{"text": f["text"], "quotes": [e.get("quote") for e in f.get("evidence", [])]} for f in output.get("reportedFactDrafts", [])]
    return record


def old_source(server_root: Path, story: dict) -> dict:
    """The exact source payload the old system saw; the new system must see the same text."""
    prediction = _read_json(Path(server_root) / story["predictionPath"])
    source = prediction["input"]["sources"][0]
    if digest(source.get("content", "").encode("utf-8")) != story["contentSha256"]:
        raise ValueError("SOURCE_CONTENT_SHA256_MISMATCH")
    return source


# --------------------------------------------------------------------------- new-system evaluation

def evaluate_new_system(story_output: Path, source_id: str) -> dict | None:
    """Read the runner's decision record plus the finalized facts from the run's own cache."""
    story_output = Path(story_output)
    decision_path = story_output / "decisions" / (source_id + ".json")
    if not decision_path.exists():
        return None
    record = _read_json(decision_path)
    facts = []
    prediction = None
    for path in sorted((story_output / "predictions").glob("*.json")) if (story_output / "predictions").exists() else []:
        candidate = _read_json(path)
        if "rawOutput" in candidate and candidate["input"]["sources"][0]["sourceId"] == source_id:
            prediction = candidate
            break
    if prediction is not None and record.get("decision"):
        raw = prediction["rawOutput"]
        if record.get("repaired"):
            repairs = sorted((story_output / "repairs").glob("*.json")) if (story_output / "repairs").exists() else []
            if repairs:
                raw = _read_json(repairs[-1])["rawOutput"]
        output, errors = finalize_and_validate(prediction["input"], raw)
        if not errors:
            facts = [{"text": f["text"], "quotes": [e.get("quote") for e in f.get("evidence", [])]} for f in output.get("reportedFactDrafts", [])]
    record["facts"] = facts
    return record


# --------------------------------------------------------------------------- pre-run checks

def check_required_settings(*, expected_model, reasoning_effort, completion_cap, prompt_rate, completion_rate,
                            campaign_max_credits, max_credits, max_gms_calls, expected_max_calls, estimated_credits) -> list[str]:
    """Return the list of violations; empty means the run may start."""
    problems = []
    if expected_model != REQUIRED_SETTINGS["expectedModel"]:
        problems.append(f"expected-gms-model must be {REQUIRED_SETTINGS['expectedModel']} (got {expected_model})")
    if reasoning_effort != REQUIRED_SETTINGS["reasoningEffort"]:
        problems.append(f"gms-reasoning-effort must be {REQUIRED_SETTINGS['reasoningEffort']} (got {reasoning_effort})")
    if completion_cap != REQUIRED_SETTINGS["completionCap"]:
        problems.append(f"completion-cap must be {REQUIRED_SETTINGS['completionCap']} (got {completion_cap})")
    if not math.isclose(prompt_rate, REQUIRED_SETTINGS["promptCreditPerToken"]) or not math.isclose(completion_rate, REQUIRED_SETTINGS["completionCreditPerToken"]):
        problems.append(f"credit rates must be {REQUIRED_SETTINGS['promptCreditPerToken']}/{REQUIRED_SETTINGS['completionCreditPerToken']} (got {prompt_rate}/{completion_rate})")
    if campaign_max_credits > REQUIRED_SETTINGS["campaignMaxCredits"]:
        problems.append(f"gms-campaign-max-credits must not exceed {REQUIRED_SETTINGS['campaignMaxCredits']} (got {campaign_max_credits})")
    if campaign_max_credits < estimated_credits:
        problems.append(f"gms-campaign-max-credits {campaign_max_credits} is below the estimated need {estimated_credits}")
    if max_credits is not None and max_credits < estimated_credits:
        problems.append(f"max-credits {max_credits} is below the estimated need {estimated_credits} (run-level default 200 stops mid-sample)")
    if max_gms_calls is not None and max_gms_calls < expected_max_calls:
        problems.append(f"max-gms-calls {max_gms_calls} is below the expected maximum {expected_max_calls} (run-level default 8 stops mid-sample)")
    return problems


def estimate_calls_and_credits(stories: list[dict], *, prompt_chars: int, completion_cap: int, prompt_rate: float, completion_rate: float) -> dict:
    """Pre-run estimate (hypotheses) and the per-call worst-case reservation the guard will hold."""
    random_count = sum(1 for s in stories if s.get("inRandom"))
    extract_only = len(stories) - random_count
    max_calls = random_count * 5 + extract_only * 2  # extract + repair (+ review, translate, title review for random)
    expected_publish = math.ceil(random_count * ASSUMED_PUBLISH_RATE_FOR_ESTIMATE)
    estimated = (len(stories) * ESTIMATED_EXTRACT_CREDITS * (1 + ESTIMATED_DATE_REPAIR_SHARE)
                 + expected_publish * ESTIMATED_COMPLETION_CREDITS)
    worst_case_per_call = prompt_chars / CHARS_PER_TOKEN_ESTIMATE * prompt_rate + completion_cap * completion_rate
    return {"stories": len(stories), "randomStories": random_count, "extractOnlyStories": extract_only,
            "expectedMaxCalls": max_calls, "estimatedCredits": round(estimated, 1),
            "worstCaseReservationPerCall": round(worst_case_per_call, 2),
            "assumptions": {"extractCredits": ESTIMATED_EXTRACT_CREDITS, "dateRepairShare": ESTIMATED_DATE_REPAIR_SHARE,
                            "completionCreditsPerPublished": ESTIMATED_COMPLETION_CREDITS, "publishRateForEstimate": ASSUMED_PUBLISH_RATE_FOR_ESTIMATE}}


# --------------------------------------------------------------------------- statistics and reporting rules

def clopper_pearson(k: int, n: int, alpha: float = 0.05) -> tuple[float, float]:
    """Exact binomial confidence interval without scipy (bisection on the binomial CDF)."""
    if n <= 0 or k < 0 or k > n:
        raise ValueError("BINOMIAL_ARGS_INVALID")

    def cdf(p: float, upto: int) -> float:
        return sum(math.comb(n, i) * p ** i * (1 - p) ** (n - i) for i in range(upto + 1))

    def solve(target, lo, hi, tail_upper):
        for _ in range(200):
            mid = (lo + hi) / 2
            value = cdf(mid, k - 1) if tail_upper else cdf(mid, k)
            if tail_upper:
                lo, hi = (mid, hi) if value > target else (lo, mid)
            else:
                lo, hi = (lo, mid) if value < target else (mid, hi)
        return (lo + hi) / 2

    lower = 0.0 if k == 0 else solve(1 - alpha / 2, 0.0, 1.0, tail_upper=True)
    upper = 1.0 if k == n else solve(alpha / 2, 0.0, 1.0, tail_upper=False)
    return lower, upper


def publish_rate_block(k: int, n: int, total_cost: float, *, censored_pending: int = 0) -> dict:
    """Plan §5: rate with CI; cost per published only when k >= 1; optimistic floor labelled as such."""
    lower, upper = clopper_pearson(k, n)
    block = {"published": k, "n": n, "rate": k / n, "ci95": [round(lower, 4), round(upper, 4)],
             "costTotal": round(total_cost, 2), "costPerAttempt": round(total_cost / n, 2),
             "censored": censored_pending > 0, "pendingCompletion": censored_pending}
    if k >= 1:
        block["costPerPublished"] = round(total_cost / k, 2)
    else:
        block["costPerPublished"] = "산출 불가"
        block["optimisticFloorNotCostPerPublished"] = round(total_cost / upper, 2) if upper > 0 else None
    return block


def transition_matrix(pairs: list[tuple[str | None, str | None]]) -> dict:
    matrix: dict[str, dict[str, int]] = {}
    for old, new in pairs:
        row = matrix.setdefault(str(old), {})
        row[str(new)] = row.get(str(new), 0) + 1
    return {k: dict(sorted(v.items())) for k, v in sorted(matrix.items())}
