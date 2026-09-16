"""One bounded offline run; source failures remain visible and never become sample data."""
from __future__ import annotations

from datetime import date
from pathlib import Path
import json
import os
import uuid

from dotenv import dotenv_values
from classet_news.settings import DEFAULT_GMS_MODEL

from . import finance, news
from .candidate_intake import create_candidates
from .storage import Store, write_json
from .gms_budget import GmsBudget
from .gms_campaign import campaign_budget

AI_ROOT = Path(__file__).resolve().parents[2]


def _run(
    root: Path, start: str, end: str, *, timestamp=None, article_limit=5, extract=True,
    finance_manifest: Path | None = None, spark_intake_export: Path | None = None, spark_per_day_cap: int | None = None,
    gms_budget: GmsBudget | None = None, gms_completion_cap: int = 1500, gms_per_day_cap: int = 2,
    gms_story_cap: int = 20, gms_min_publishers: int = 1, gms_min_articles: int = 1,
    expected_gms_model: str = DEFAULT_GMS_MODEL, gms_cache_dir: Path | None = None,
    gms_reasoning_effort: str | None = None,
) -> dict:
    start_day, end_day = date.fromisoformat(start), date.fromisoformat(end)
    if end_day < start_day or (end_day - start_day).days > 30:
        raise ValueError("금융 수집 기간은 시작일 이상, 최대 31일이어야 합니다.")
    if extract:
        news.require_gms_model(expected_gms_model)
    store = Store(root)
    run_id = news.utc_now().replace(":", "").replace("-", "") + "-" + uuid.uuid4().hex[:8]
    directory = root / "runs" / run_id
    result = {"runId": run_id, "status": "RUNNING", "startedAt": news.utc_now(), "finishedAt": None,
              "requestedPeriod": {"startDate": start, "endDate": end}, "finance": {"status": "PENDING"},
              "news": {"status": "PENDING"}, "errors": []}
    store.save_run(result)
    settings = {**dotenv_values(AI_ROOT / ".env"), **os.environ}
    try:
        # Cache is shared across runs; the immutable run manifest records the observed hashes.
        if finance_manifest is None:
            financial = finance.collect(start, end, root / "cache" / "finance", settings)
        else:
            financial = json.loads(finance_manifest.read_text(encoding="utf-8"))
            if financial.get("requestedPeriod") != {"startDate": start, "endDate": end}:
                raise ValueError("FINANCE_MANIFEST_PERIOD_MISMATCH")
            # Reusing a collector report never promotes its observations into an approved version.
            financial["productionReady"] = False
            result["financeInputManifest"] = str(finance_manifest.resolve())
        financial["recordCount"] = len(financial["records"])
        financial["records"] = [{**row, "type": row["assetType"], "code": row["sourceCode"]} for row in financial["records"]]
        financial["financialDataVersion"] = None
        financial["dataStatus"] = "VALIDATING" if financial["recordCount"] else "BUILDING"
        result["finance"] = financial
        write_json(directory / "finance.json", financial)
    except Exception as exc:
        result["finance"] = {"status": "FAILED", "recordCount": 0, "records": [], "issues": []}
        result["errors"].append({"stage": "finance", "code": type(exc).__name__})
    store.save_run(result)
    try:
        if spark_intake_export is None:
            collected = news.collect(root / "cache" / "news" / (timestamp or "latest"), "gdelt-preview-" + run_id,
                                     timestamp=timestamp, limit=min(article_limit, gms_story_cap), extract=extract,
                                     budget=gms_budget, completion_cap=gms_completion_cap, expected_model=expected_gms_model,
                                     cache_root=gms_cache_dir, reasoning_effort=gms_reasoning_effort)
        else:
            if timestamp is not None:
                raise ValueError("SPARK_INTAKE_AND_GDELT_TIMESTAMP_CONFLICT")
            candidate_directory = directory / "spark-candidates"
            intake = create_candidates(
                spark_intake_export, candidate_directory, analysis_mode="CATALOG", start=start, end=end,
                market_context=None, limit=article_limit, per_day_cap=spark_per_day_cap or article_limit,
                min_publishers=gms_min_publishers, min_articles=gms_min_articles,
            )
            intake_summary = {
                "source": "SPARK_INTAKE", "selectedCount": intake["selectedCount"],
                "intakeManifestSha256": intake["intakeManifestSha256"], "path": intake["path"],
            }
            if extract:
                collected = news.collect_historical(
                    root / "cache" / "news" / "spark" / run_id, "spark-preview-" + run_id,
                    candidates_path=candidate_directory / "candidates.json", analysis_mode="CATALOG",
                    budget=gms_budget, completion_cap=gms_completion_cap, per_day_cap=gms_per_day_cap,
                    story_cap=gms_story_cap, min_publishers=gms_min_publishers, min_articles=gms_min_articles,
                    expected_model=expected_gms_model, cache_root=gms_cache_dir, reasoning_effort=gms_reasoning_effort,
                )
            else:
                collected = {
                    "status": "EXTRACTION_PENDING", "candidateCount": intake["selectedCount"], "publishedCount": 0,
                    "issues": [], "publicationScope": "LOCAL_PREVIEW_ONLY",
                }
            collected["candidateIntake"] = intake_summary
        snapshot = collected.pop("snapshot", None)
        if snapshot is not None:
            store.publish_issues(snapshot)
            write_json(directory / "issue-snapshot.json", snapshot)
        result["news"] = collected
        write_json(directory / "news.json", collected)
    except news.GMSModelMismatch:
        # A later guard is still fatal if settings change after preflight.
        result["news"] = {"status": "FAILED", "candidateCount": 0, "publishedCount": 0}
        result["errors"].append({"stage": "news", "code": "GMS_MODEL_MISMATCH"})
        result["status"] = "FAILED"
        result["finishedAt"] = news.utc_now()
        write_json(directory / "manifest.json", result)
        store.save_run(result)
        raise
    except Exception as exc:
        result["news"] = {"status": "FAILED", "candidateCount": 0, "publishedCount": 0, "issues": [], "candidates": []}
        result["errors"].append({"stage": "news", "code": type(exc).__name__})
    result["status"] = "PARTIAL" if result["errors"] or not result["finance"].get("productionReady") or result["news"].get("status") != "PROCESSED" else "COMPLETED"
    result["finishedAt"] = news.utc_now()
    write_json(directory / "manifest.json", result)
    store.save_run(result)
    return result


def run(root: Path, start: str, end: str, *, extract=True, gms_budget: GmsBudget | None = None,
        gms_campaign_dir: Path | None = None, gms_campaign_max_credits: float = 200, **kwargs) -> dict:
    """Integrated calls share a persistent campaign, unless a guarded caller supplies one."""
    if not extract or gms_budget is not None:
        return _run(root, start, end, extract=extract, gms_budget=gms_budget, **kwargs)
    with campaign_budget(gms_campaign_dir or root / "gms-campaign", campaign_max_credits=gms_campaign_max_credits,
                         max_calls=8, max_estimated_credits=200, default_completion_cap=kwargs.get("gms_completion_cap", 1500)) as budget:
        return _run(root, start, end, extract=True, gms_budget=budget, **kwargs)
