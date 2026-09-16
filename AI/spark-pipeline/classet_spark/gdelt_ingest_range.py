"""Resume-safe sequential driver for Job0 over an inclusive KST date range.

Each day is delegated to :func:`classet_spark.gdelt_hdfs_ingest.run_ingest`,
which already parallelises within the day, so days are processed strictly one
after another.  A day whose ``ingest-manifest.json`` already exists in HDFS is
skipped, and ``range-ledger.json`` is rewritten after every day so a crash
leaves a usable partial file and a ``nextDate`` to resume from.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import subprocess
import time
from typing import Any, Callable

from classet_spark.gdelt_hdfs_ingest import (
    LEDGER_FILENAME,
    MANIFEST_FILENAME,
    HdfsError,
    IngestError,
    MasterEntry,
    Runner,
    add_ingest_arguments,
    load_masterfilelists,
    run_ingest,
    validate_ingest_arguments,
)


RANGE_LEDGER_SCHEMA_VERSION = "gdelt-ingest-range-ledger.v1"
RANGE_LEDGER_FILENAME = "range-ledger.json"

DAY_STATUS_SKIPPED = "SKIPPED_EXISTING"
DAY_STATUS_FAILED = "FAILED"
COMPLETED_DAY_STATUSES = frozenset({"PUBLISHED_TO_HDFS", "DOWNLOADED", "DRY_RUN", DAY_STATUS_SKIPPED})

IngestFn = Callable[..., dict[str, Any]]
Clock = Callable[[], datetime]


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def iter_days(start: date, end: date) -> list[date]:
    if end < start:
        raise ValueError("--end must not be earlier than --start")
    return [start + timedelta(days=offset) for offset in range((end - start).days + 1)]


def day_namespace(args: argparse.Namespace, day: date) -> argparse.Namespace:
    """Build the per-day Job0 namespace from the range arguments."""
    return argparse.Namespace(
        date=day.isoformat(),
        cache_dir=args.cache_dir,
        hdfs_root=args.hdfs_root,
        streams=list(args.streams),
        base_url=args.base_url,
        hdfs_command=args.hdfs_command,
        retries=args.retries,
        timeout_seconds=args.timeout_seconds,
        pause_seconds=args.pause_seconds,
        download_workers=args.download_workers,
        masterfilelist=list(args.masterfilelist or []),
        allow_missing_slots=bool(args.allow_missing_slots),
        download_only=bool(args.download_only),
        dry_run=bool(args.dry_run),
    )


def manifest_exists(hdfs_root: str, day: date, *, hdfs_command: str, runner: Runner) -> bool:
    """True when ``<hdfs-root>/date=<day>/ingest-manifest.json`` is already published."""
    target = f"{hdfs_root.rstrip('/')}/date={day.isoformat()}/{MANIFEST_FILENAME}"
    command = [hdfs_command, "dfs", "-test", "-e", target]
    try:
        completed = runner(command, check=False, text=True, capture_output=True)
    except OSError as exc:
        raise HdfsError(f"HDFS command failed: {' '.join(command)} ({type(exc).__name__})") from exc
    if completed.returncode == 0:
        return True
    if completed.returncode == 1:
        return False
    raise HdfsError(f"could not inspect HDFS manifest: {target}")


def _error_document(exc: BaseException) -> dict[str, Any]:
    """Bounded error facts only: code, class name, HTTP status.  Never the message body."""
    if isinstance(exc, IngestError):
        code = exc.code
    elif isinstance(exc, ValueError):
        code = "INVALID_ARGUMENT"
    else:
        code = "UNEXPECTED_ERROR"
    return {
        "code": code,
        "errorType": type(exc).__name__,
        "httpStatus": getattr(exc, "http_status", None),
    }


def _read_day_ledger(path: Path) -> dict[str, Any] | None:
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return document if isinstance(document, dict) else None


def _day_ledger_summary(path: Path) -> tuple[int | None, dict[str, int] | None, int | None]:
    """Return (bytes, slotStatusCounts, archiveCount) from a day ledger when readable."""
    document = _read_day_ledger(path)
    if document is None:
        return None, None, None
    slots = document.get("slots") or []
    total_bytes = sum(int(slot.get("size_bytes") or 0) for slot in slots if isinstance(slot, dict))
    counts = document.get("slotStatusCounts")
    archive_count = document.get("archiveCount")
    return total_bytes, counts if isinstance(counts, dict) else None, archive_count if isinstance(archive_count, int) else None


def _totals(days: list[dict[str, Any]]) -> dict[str, Any]:
    status_counts: dict[str, int] = {}
    slot_counts: dict[str, int] = {}
    archive_count = 0
    total_bytes = 0
    download_seconds = 0.0
    hdfs_seconds = 0.0
    for record in days:
        status_counts[record["status"]] = status_counts.get(record["status"], 0) + 1
        archive_count += record.get("archiveCount") or 0
        total_bytes += record.get("bytes") or 0
        for status, count in (record.get("slotStatusCounts") or {}).items():
            slot_counts[status] = slot_counts.get(status, 0) + int(count)
        durations = record.get("durationsSeconds") or {}
        download_seconds += durations.get("downloadAndVerify") or 0.0
        hdfs_seconds += durations.get("hdfsUpload") or 0.0
    return {
        "days": len(days),
        "dayStatusCounts": status_counts,
        "slotStatusCounts": slot_counts,
        "archiveCount": archive_count,
        "bytes": total_bytes,
        "durationsSeconds": {
            "downloadAndVerify": round(download_seconds, 3),
            "hdfsUpload": round(hdfs_seconds, 3),
        },
    }


def _next_date(all_days: list[date], records: list[dict[str, Any]]) -> str | None:
    completed = {record["date"] for record in records if record["status"] in COMPLETED_DAY_STATUSES}
    for day in all_days:
        if day.isoformat() not in completed:
            return day.isoformat()
    return None


def _write_range_ledger(path: Path, document: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{time.monotonic_ns()}.tmp")
    temporary.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def run_range(
    args: argparse.Namespace,
    *,
    ingest: IngestFn = run_ingest,
    runner: Runner = subprocess.run,
    masterfilelist_loader: Callable[..., dict[str, MasterEntry]] = load_masterfilelists,
    clock: Clock = _utc_now,
) -> dict[str, Any]:
    start = date.fromisoformat(args.start)
    end = date.fromisoformat(args.end)
    all_days = iter_days(start, end)
    max_days = getattr(args, "max_days", None)
    if max_days is not None and max_days < 1:
        raise ValueError("--max-days must be at least 1")
    continue_on_error = bool(getattr(args, "continue_on_error", False))
    skip_hdfs_check = bool(args.download_only or args.dry_run)
    mode = "dry-run" if args.dry_run else "download-only" if args.download_only else "publish"
    ledger_path = Path(args.ledger_dir).resolve() / RANGE_LEDGER_FILENAME
    cache_root = Path(args.cache_dir).resolve()

    records: list[dict[str, Any]] = []
    started_at = clock()
    document: dict[str, Any] = {
        "schemaVersion": RANGE_LEDGER_SCHEMA_VERSION,
        "requestedRange": {"start": start.isoformat(), "end": end.isoformat(), "timezone": "Asia/Seoul", "dayCount": len(all_days)},
        "mode": mode,
        "hdfsRoot": args.hdfs_root,
        "cacheDir": str(cache_root),
        "allowMissingSlots": bool(args.allow_missing_slots),
        "masterfilelistSources": list(args.masterfilelist or []),
        "maxDays": max_days,
        "continueOnError": continue_on_error,
        "startedAt": _iso(started_at),
        "updatedAt": _iso(started_at),
        "completedAt": None,
        "stopped": False,
        "stopReason": None,
        "nextDate": _next_date(all_days, records),
        "totals": _totals(records),
        "days": records,
    }

    def flush(*, finished: bool = False) -> None:
        now = clock()
        document["updatedAt"] = _iso(now)
        if finished:
            document["completedAt"] = _iso(now)
        document["nextDate"] = _next_date(all_days, records)
        document["totals"] = _totals(records)
        _write_range_ledger(ledger_path, document)

    flush()

    masterfilelist: dict[str, MasterEntry] | None = None
    if args.masterfilelist and not args.dry_run:
        # The lists are ~100 MB each; load once for the whole range.
        masterfilelist = masterfilelist_loader(list(args.masterfilelist), timeout_seconds=args.timeout_seconds)

    attempted = 0
    for day in all_days:
        if max_days is not None and attempted >= max_days:
            document["stopped"] = True
            document["stopReason"] = "MAX_DAYS_REACHED"
            break
        day_started = clock()
        day_ledger = cache_root / f"date={day.isoformat()}" / LEDGER_FILENAME
        record: dict[str, Any] = {
            "date": day.isoformat(),
            "status": None,
            "startedAt": _iso(day_started),
            "completedAt": None,
            "durationsSeconds": None,
            "archiveCount": None,
            "bytes": None,
            "slotStatusCounts": None,
            "error": None,
            "ledgerPath": str(day_ledger),
            "hdfsDestination": f"{args.hdfs_root.rstrip('/')}/date={day.isoformat()}",
        }
        try:
            if not skip_hdfs_check and manifest_exists(args.hdfs_root, day, hdfs_command=args.hdfs_command, runner=runner):
                record["status"] = DAY_STATUS_SKIPPED
            else:
                result = ingest(day_namespace(args, day), masterfilelist=masterfilelist)
                record["status"] = result.get("status")
                record["durationsSeconds"] = result.get("durationsSeconds")
                record["archiveCount"] = result.get("archiveCount")
                record["slotStatusCounts"] = result.get("slotStatusCounts")
                if result.get("ledger"):
                    record["ledgerPath"] = result["ledger"]
        except Exception as exc:  # noqa: BLE001 - every failure must land in the ledger
            record["status"] = DAY_STATUS_FAILED
            record["error"] = _error_document(exc)
        if record["status"] != DAY_STATUS_SKIPPED:
            attempted += 1
        if record["status"] not in (DAY_STATUS_SKIPPED, "DRY_RUN"):
            total_bytes, counts, archive_count = _day_ledger_summary(Path(record["ledgerPath"]))
            record["bytes"] = total_bytes
            if record["slotStatusCounts"] is None:
                record["slotStatusCounts"] = counts
            if record["archiveCount"] is None:
                record["archiveCount"] = archive_count
        record["completedAt"] = _iso(clock())
        records.append(record)
        if record["status"] == DAY_STATUS_FAILED and not continue_on_error:
            document["stopped"] = True
            document["stopReason"] = "FAILED_DAY"
            flush()
            break
        flush()

    failed = sum(1 for record in records if record["status"] == DAY_STATUS_FAILED)
    document["failedDays"] = failed
    document["exitCode"] = 1 if failed else 0
    document["ledgerPath"] = str(ledger_path)
    flush(finished=True)
    return document


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run Job0 sequentially over an inclusive KST date range, skipping days already published to HDFS")
    parser.add_argument("--start", required=True, help="First KST calendar date, YYYY-MM-DD (inclusive)")
    parser.add_argument("--end", required=True, help="Last KST calendar date, YYYY-MM-DD (inclusive)")
    parser.add_argument("--ledger-dir", required=True, help="Local directory for range-ledger.json (rewritten after every day)")
    parser.add_argument("--max-days", type=int, default=None, help="Process at most this many days that are not already published")
    parser.add_argument("--continue-on-error", action="store_true", help="Record a FAILED day and continue instead of stopping at the first failure")
    add_ingest_arguments(parser)
    return parser


def main() -> None:
    args = build_parser().parse_args()
    validate_ingest_arguments(args)
    try:
        document = run_range(args)
    except (IngestError, ValueError) as exc:
        raise SystemExit(str(exc)) from exc
    summary = {key: document[key] for key in ("requestedRange", "mode", "nextDate", "stopped", "stopReason", "failedDays", "totals", "ledgerPath")}
    print(json.dumps(summary, ensure_ascii=False))
    if document["exitCode"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
