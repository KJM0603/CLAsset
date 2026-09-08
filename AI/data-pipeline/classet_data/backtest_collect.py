"""Bounded official-source historical acquisition for the requested validation runs."""
from __future__ import annotations

import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
import json
import os
from pathlib import Path
import time

from dotenv import dotenv_values

from .finance import DATASETS, _raw, _krx_shape, collect as collect_finance, normalize_krx
from .storage import write_json

ROOT = Path(__file__).resolve().parents[1] / "output/backtest-validation"
PERIODS = {"september-2025": ("2025-09-01", "2025-09-30"), "five-years": ("2020-01-01", "2024-12-31")}
SELECTED = {"kospi_stock": {"005930", "005380"}, "etf": {"069500"}}


def settings():
    return {**dotenv_values(Path(__file__).resolve().parents[2] / ".env"), **os.environ,
            "timeout_seconds": 12, "retries": 1, "request_interval_seconds": .25}


def acquire(period: str, workers: int = 4):
    start, end = map(date.fromisoformat, PERIODS[period])
    config = settings()
    if not config.get("KRX_AUTH_KEY"):
        raise ValueError("KRX_AUTH_KEY missing")
    jobs = []
    day = start
    while day <= end:
        if day.weekday() < 5:
            jobs.extend((day.isoformat(), dataset) for dataset in ("kospi_stock", "etf", "bond_index", "gold"))
        day += timedelta(days=1)
    output = ROOT / period
    report = {"period": period, "requestedPeriod": {"startDate": str(start), "endDate": str(end)},
              "records": [], "rawFiles": [], "errors": [], "closedDateCandidates": [], "completedJobs": 0,
              "totalJobs": len(jobs), "status": "COLLECTING", "source": "KRX_OPEN_API"}

    def fetch_one(job):
        day, dataset = job
        try:
            endpoint = DATASETS[dataset][0]
            payload, raw = _raw(ROOT / "cache", Path("krx") / dataset / (day.replace("-", "") + ".json"),
                                f"https://data-dbg.krx.co.kr/svc/apis/{endpoint}?basDd={day.replace('-', '')}",
                                {"AUTH_KEY": config["KRX_AUTH_KEY"]}, config, _krx_shape)
            rows = payload["OutBlock_1"]
            selected = [row for row in rows if row.get("ISU_CD") in SELECTED[dataset]] if dataset in SELECTED else rows
            records, errors = normalize_krx(dataset, selected, day)
            if rows and dataset in SELECTED and len(selected) != len(SELECTED[dataset]):
                errors.append({"code": "REQUESTED_ASSET_MISSING", "dataset": dataset, "date": day})
            return {"records": records, "errors": errors, "raw": {**raw, "dataset": dataset, "date": day, "rowCount": len(rows)}}
        except Exception as exc:
            return {"records": [], "errors": [{"code": str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__, "dataset": dataset, "date": day}]}

    # A small first batch prevents thousands of failed calls when credentials or connectivity fail.
    preflight = [("2025-09-01", dataset) for dataset in ("kospi_stock", "etf", "bond_index", "gold")]
    for job in preflight:
        probe = fetch_one(job)
        if "raw" not in probe or not probe["records"]:
            write_json(output / "preflight-failure.json", probe)
            raise RuntimeError("FINANCIAL_PREFLIGHT_FAILED")
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for result in pool.map(fetch_one, jobs):
            report["completedJobs"] += 1
            report["records"].extend(result["records"])
            report["errors"].extend(result["errors"])
            if "raw" in result:
                report["rawFiles"].append(result["raw"])
            if report["completedJobs"] % 40 == 0 or report["completedJobs"] == len(jobs):
                write_json(output / "finance.json", report)
                print(json.dumps({"period": period, "completed": report["completedJobs"], "total": len(jobs),
                                  "records": len(report["records"]), "errors": len(report["errors"])}), flush=True)
    stock_dates = {item["date"]: item["rowCount"] for item in report["rawFiles"] if item["dataset"] == "kospi_stock"}
    report["tradingDates"] = sorted(day for day, count in stock_dates.items() if count)
    report["closedDateCandidates"] = sorted(day for day, count in stock_dates.items() if not count)
    report["status"] = "COLLECTED" if not report["errors"] else "INCOMPLETE"
    report["recordCounts"] = dict(Counter(row["assetType"] for row in report["records"]))
    write_json(output / "finance.json", report)
    # ECOS observations use a separate bounded history request; never download the KRX feeds again.
    cash_config = {**config, "KRX_AUTH_KEY": "", "max_days": 2200}
    previous = os.environ.pop("KRX_AUTH_KEY", None)
    try:
        cash = collect_finance(str(start), str(end), ROOT / "cache", cash_config)
    finally:
        if previous is not None:
            os.environ["KRX_AUTH_KEY"] = previous
    cash["issues"] = [issue for issue in cash["issues"] if issue.get("dataset") == "ecos_call_rate"]
    write_json(output / "cash.json", cash)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--period", choices=PERIODS, required=True)
    parser.add_argument("--workers", type=int, choices=range(1, 5), default=4)
    args = parser.parse_args()
    acquire(args.period, args.workers)
