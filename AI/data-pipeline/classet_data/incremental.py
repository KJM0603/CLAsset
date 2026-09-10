"""Bounded scheduler tick with independent, durable source checkpoints.

This is at-least-once execution: a crash after pipeline.run returns may replay
that job. Existing collector caches and issue identities handle replay.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import json
import os
from pathlib import Path

KRX_DATASETS = {"kospi_stock", "kosdaq_stock", "etf", "bond_index", "gold"}
QUALITY_ISSUES = {"TOTAL_RETURN_DATA_INCOMPLETE", "PUBLICATION_AVAILABILITY_UNVERIFIED",
                  "UNIVERSE_AND_CALENDAR_UNVERIFIED", "EMPTY_RESPONSE_CALENDAR_UNVERIFIED",
                  "INVALID_NUMBER", "INVALID_OHLC", "DATE_MISMATCH", "MISSING_SOURCE_CODE",
                  "DUPLICATE_ASSET_DATE", "PROXY_NOT_UNIQUE", "INVALID_ROW", "INVALID_ECOS_ROW"}


SOURCE_GAP_CODES = {"PUBLICATION_TIMESTAMP_UNVERIFIED", "ARTICLE_BODY_UNAVAILABLE"}
TERMINAL_NEWS_CODES = {"REJECT", "NEEDS_REVIEW", "MODEL_CONTRACT_INVALID",
                       "SEMANTIC_REVIEW_FAILED", "KOREAN_TITLE_REQUIRED", "TITLE_REVIEW_FAILED"} | SOURCE_GAP_CODES


def plan_for_interval(start: str, end: str):
    """Convert inclusive Korean event dates to exact GDELT UTC coverage."""
    first, last = date.fromisoformat(start), date.fromisoformat(end)
    if last < first:
        raise ValueError("Interval end precedes start")
    kst = timezone(timedelta(hours=9))
    beginning = datetime.combine(first, datetime.min.time(), tzinfo=kst)
    ending = datetime.combine(last + timedelta(days=1), datetime.min.time(), tzinfo=kst)
    return {"start": start, "end": end,
            "news_start": _stamp(beginning.astimezone(timezone.utc)),
            "news_end": _stamp(ending.astimezone(timezone.utc))}


def _utc(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("News timestamps require an explicit UTC offset")
    parsed = parsed.astimezone(timezone.utc)
    if parsed.minute % 15 or parsed.second or parsed.microsecond:
        raise ValueError("News timestamps must align to a 15-minute boundary")
    return parsed


def _stamp(value):
    return value.isoformat().replace("+00:00", "Z")


def _save(path, state):
    temporary = path.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8") as stream:
        json.dump(state, stream, ensure_ascii=False, indent=2)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, path)


def finance_transport_ok(financial, start, end):
    """Receipts prove fetch coverage, not valid prices or production readiness."""
    receipts = {(r.get("dataset"), r.get("date")) for r in financial.get("rawFiles", [])}
    required = {(dataset, (start + timedelta(days=i)).isoformat())
                for i in range((end-start).days + 1) for dataset in KRX_DATASETS}
    if not required.issubset(receipts) or not any(r.get("dataset") == "ecos_call_rate" for r in financial.get("rawFiles", [])):
        return False
    return not any(item.get("code") not in QUALITY_ISSUES for item in financial.get("issues", []))


def tick(root: Path, *, start: str, end: str, news_start: str, news_end: str,
         batch_days=1, max_jobs=1, article_limit=5, extract=True, runner=None, dry_run=False):
    """Run at most max_jobs. Finance dates are inclusive KST; news is [start,end).

    Reinvoke with exactly the same range to resume. Extend via a separate root.
    Collection-only news remains pending until a later extract=True invocation.
    """
    first, last = date.fromisoformat(start), date.fromisoformat(end)
    ns, ne = _utc(news_start), _utc(news_end)
    if first > last or ns >= ne or not 1 <= batch_days <= 31 or not 1 <= max_jobs <= 96 or not 1 <= article_limit <= 50:
        raise ValueError("Invalid range or batch limit")
    root = Path(root)
    config = {"start": start, "end": end, "newsStartUtc": _stamp(ns), "newsEndExclusiveUtc": _stamp(ne),
              "batchDays": batch_days, "articleLimit": article_limit}
    if dry_run:
        checkpoint = root / "incremental-checkpoint.json"
        current = json.loads(checkpoint.read_text(encoding="utf-8")) if checkpoint.exists() else {}
        if current and current.get("config") != config:
            raise ValueError("CHECKPOINT_CONFIG_MISMATCH")
        fd = date.fromisoformat(current.get("nextFinanceDateKst", start))
        nt = _utc(current.get("nextNewsTimestampUtc", _stamp(ns)))
        return {"dryRun": True, "config": config, "checkpoint": str(checkpoint.resolve()),
                "lockPresent": (root / "incremental.lock").exists(), "maxJobs": max_jobs,
                "nextFinanceDateKst": fd.isoformat(), "nextNewsTimestampUtc": _stamp(nt),
                "financeComplete": fd > last, "newsComplete": nt >= ne,
                "willExtract": extract and nt < ne,
                "remainingNewsArchives": max(0, int((ne-nt).total_seconds() // 900)),
                "status": ("COMPLETE_WITH_GAPS" if current.get("sourceGaps") else "COMPLETE_PREVIEW") if fd > last and nt >= ne else "PLANNED"}
    root.mkdir(parents=True, exist_ok=True)
    lock = root / "incremental.lock"
    try:
        descriptor = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        raise RuntimeError("COLLECTOR_ALREADY_LOCKED") from None
    try:
        with os.fdopen(descriptor, "w") as stream:
            json.dump({"pid": os.getpid(), "createdAt": _stamp(datetime.now(timezone.utc))}, stream)
        path = root / "incremental-checkpoint.json"
        config = {"start": start, "end": end, "newsStartUtc": _stamp(ns), "newsEndExclusiveUtc": _stamp(ne),
                  "batchDays": batch_days, "articleLimit": article_limit}
        state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {
            "schemaVersion": 1, "config": config, "nextFinanceDateKst": start, "nextNewsTimestampUtc": _stamp(ns),
            "attempts": 0, "status": "PENDING", "productionReady": False,
            "completeHistoricalCoverage": False, "newsCoverage": "LIMITED_CANDIDATES_PER_ARCHIVE"}
        if state["config"] != config:
            raise ValueError("CHECKPOINT_CONFIG_MISMATCH")
        if runner is None:
            from .pipeline import run
            runner = run
        for _ in range(max_jobs):
            fd = date.fromisoformat(state["nextFinanceDateKst"])
            nt = _utc(state["nextNewsTimestampUtc"])
            if fd > last and nt >= ne:
                state["status"] = "COMPLETE_WITH_GAPS" if state.get("sourceGaps") else "COMPLETE_PREVIEW"
                break
            begin = min(fd, last)
            finish = min(begin + timedelta(days=batch_days-1), last)
            slot = min(nt, ne - timedelta(minutes=15))
            state["attempts"] += 1
            state["status"] = "RUNNING"
            _save(path, state)
            try:
                report = runner(root, begin.isoformat(), finish.isoformat(),
                                timestamp=slot.strftime("%Y%m%d%H%M%S"), article_limit=article_limit, extract=extract and nt < ne)
                financial, news = report.get("finance", {}), report.get("news", {})
                fok = finance_transport_ok(financial, begin, finish)
                nok = news.get("archive") == slot.strftime("%Y%m%d%H%M%S") + ".gkg.csv.zip" and bool(news.get("sha256"))
                # A successfully validated rejection needs no retry; fetch/model failures do.
                retry_failures = [f for f in news.get("failures", []) if f.get("code") not in TERMINAL_NEWS_CODES]
                terminal = [f for f in news.get("failures", []) if f.get("code") in TERMINAL_NEWS_CODES]
                gaps = [f for f in terminal if f.get("code") in SOURCE_GAP_CODES]
                stored_gaps = state.setdefault("sourceGaps", [])
                gap_keys = {(g["archiveTimestampUtc"], g.get("sourceId"), g["code"]) for g in stored_gaps}
                for gap in gaps:
                    key = (_stamp(slot), gap.get("sourceId"), gap["code"])
                    if key not in gap_keys:
                        stored_gaps.append({"archiveTimestampUtc": key[0], "sourceId": key[1], "code": key[2]})
                        gap_keys.add(key)
                state["sourceGapCount"] = len(stored_gaps)
                terminal_only = bool(terminal) and not retry_failures and news.get("attemptedCount", len(terminal)) == len(terminal)
                processed = nt >= ne or (extract and nok and not retry_failures and
                    (news.get("status") == "PROCESSED" or terminal_only))
                if fd <= last and fok:
                    state["nextFinanceDateKst"] = (finish + timedelta(days=1)).isoformat()
                if nt < ne and processed:
                    state["nextNewsTimestampUtc"] = _stamp(nt + timedelta(minutes=15))
                state["lastRunId"] = report.get("runId")
                state["lastAttempt"] = {"financeTransportSuccess": fok, "newsTransportSuccess": nok,
                    "newsProcessingComplete": processed, "newsStatus": news.get("status"),
                    "financeProductionReady": financial.get("productionReady", False),
                    "terminalReviewCount": len(terminal) - len(gaps), "sourceGapCount": len(gaps), "retryFailureCount": len(retry_failures),
                    "publishedCount": news.get("publishedCount", 0) if processed and nt < ne else 0}
                state["status"] = "READY_TO_RESUME" if fok and processed else "EXTRACTION_PENDING" if fok and nok and not extract else "RETRY_PENDING"
            except Exception as exc:
                state["status"] = "RETRY_PENDING"
                state["lastErrorCode"] = type(exc).__name__
            state["updatedAtUtc"] = _stamp(datetime.now(timezone.utc))
            if date.fromisoformat(state["nextFinanceDateKst"]) > last and _utc(state["nextNewsTimestampUtc"]) >= ne:
                state["status"] = "COMPLETE_WITH_GAPS" if state.get("sourceGaps") else "COMPLETE_PREVIEW"
            _save(path, state)
            if state["status"] in {"RETRY_PENDING", "EXTRACTION_PENDING", "COMPLETE_PREVIEW", "COMPLETE_WITH_GAPS"}:
                break
        _save(path, state)
        return state
    finally:
        lock.unlink()


def main(argv=None):
    import argparse
    parser = argparse.ArgumentParser(description="One resumable, bounded collection tick (no scheduler installation)")
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--start", required=True, help="Inclusive finance date, KST YYYY-MM-DD")
    parser.add_argument("--end", required=True, help="Inclusive finance date, KST YYYY-MM-DD")
    parser.add_argument("--news-start", required=True, help="Inclusive ISO timestamp with timezone")
    parser.add_argument("--news-end", required=True, help="Exclusive ISO timestamp with timezone")
    parser.add_argument("--batch-days", type=int, default=1)
    parser.add_argument("--max-jobs", type=int, default=1)
    parser.add_argument("--article-limit", type=int, default=5)
    parser.add_argument("--collect-only", action="store_true", help="Fetch archive; leave extraction checkpoint pending")
    parser.add_argument("--dry-run", action="store_true", help="Read plan only; no writes, lock or network calls")
    args = vars(parser.parse_args(argv))
    args["extract"] = not args.pop("collect_only")
    try:
        result = tick(**args)
    except (ValueError, RuntimeError) as exc:
        parser.error(str(exc))
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1 if result["status"] == "RETRY_PENDING" else 0


if __name__ == "__main__":
    raise SystemExit(main())
