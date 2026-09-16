"""Build a deterministic, network-free ``market-context.v1`` JSON artifact."""
from __future__ import annotations

import argparse
import csv
from datetime import date, datetime, time, timedelta, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
from typing import Any


class MarketContextError(ValueError):
    pass


def _require(condition: bool, code: str) -> None:
    if not condition:
        raise MarketContextError(code)


def _hash(value: dict[str, Any]) -> str:
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")).hexdigest()


def read_closes(path: str | Path) -> dict[str, int]:
    """Read the deliberately small date/close fixture format without network access."""
    closes: dict[str, int] = {}
    try:
        with Path(path).open(encoding="utf-8", newline="") as stream:
            reader = csv.DictReader(stream)
            _require(reader.fieldnames is not None and {"date", "close"} <= set(reader.fieldnames), "MARKET_CONTEXT_INVALID")
            for row in reader:
                day = date.fromisoformat((row.get("date") or "").strip()).isoformat()
                value = float((row.get("close") or "").replace(",", ""))
                _require(math.isfinite(value) and value > 0 and day not in closes, "MARKET_CONTEXT_INVALID")
                # Context carries a percentage, but source export records never do.
                closes[day] = int(value) if value.is_integer() else value
    except (OSError, ValueError, csv.Error) as exc:
        raise MarketContextError("MARKET_CONTEXT_INVALID") from exc
    _require(bool(closes), "MARKET_CONTEXT_INVALID")
    return closes


def _as_of(end: date, supplied: str | None) -> str:
    kst = timezone(timedelta(hours=9), name="Asia/Seoul")
    if supplied:
        parsed = datetime.fromisoformat(supplied.replace("Z", "+00:00"))
        _require(parsed.tzinfo is not None and parsed.astimezone(kst).date() == end, "MARKET_CONTEXT_INVALID")
        return parsed.isoformat().replace("+00:00", "Z")
    return datetime.combine(end, time(15, 30), tzinfo=kst).isoformat()


def build_market_context(
    closes: dict[str, int | float], *, start: str, end: str, types: list[str], financial_data_version: str,
    market_index: str = "KODEX 200", analysis_as_of_at: str | None = None,
) -> dict[str, Any]:
    first, last = date.fromisoformat(start), date.fromisoformat(end)
    _require(first <= last and bool(types) and isinstance(financial_data_version, str) and financial_data_version, "MARKET_CONTEXT_INVALID")
    normalized = {date.fromisoformat(key).isoformat(): value for key, value in closes.items()}
    coverage_start, coverage_end = min(normalized), max(normalized)
    _require(coverage_start <= start <= end <= coverage_end, "MARKET_CONTEXT_INVALID")
    previous = None
    movements: dict[str, float | None] = {}
    for item in sorted(normalized):
        movements[item] = None if previous is None else round((normalized[item] / previous - 1) * 100, 6)
        previous = normalized[item]
    in_interval = {item: move for item, move in movements.items() if start <= item <= end and move is not None}
    largest_positive = min((item for item, move in in_interval.items() if move == max(in_interval.values())), default=None) if in_interval else None
    largest_negative = min((item for item, move in in_interval.items() if move == min(in_interval.values())), default=None) if in_interval else None
    days = []
    cursor = date.fromisoformat(coverage_start)
    until = date.fromisoformat(coverage_end)
    while cursor <= until:
        item = cursor.isoformat()
        move = movements.get(item)
        if item not in normalized:
            rank = "NON_TRADING_DAY"
        elif item == largest_positive:
            rank = "LARGEST_POSITIVE"
        elif item == largest_negative:
            rank = "LARGEST_NEGATIVE"
        elif move is not None and abs(move) < 0.5:
            rank = "CALM_CONTROL"
        else:
            rank = "ORDINARY"
        days.append({"date": item, "movePct": move, "eventDayRank": rank})
        cursor += timedelta(days=1)
    as_of = _as_of(last, analysis_as_of_at)
    return {
        "schemaVersion": "market-context.v1", "contextId": f"market-context-{start}-{end}",
        "analysisMode": "RETROSPECTIVE_BACKTEST", "retrospective": True,
        "analysisAsOfAt": as_of, "financialDataAsOfAt": as_of,
        "interval": {"startDate": start, "endDate": end, "types": sorted(types), "returnPct": None, "marketIndex": market_index},
        "coverage": {"startDate": coverage_start, "endDate": coverage_end}, "financialDataVersion": financial_data_version,
        "dayRankPolicyVersion": "day-rank.v1", "days": days,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--closes", type=Path, required=True)
    parser.add_argument("--start", required=True); parser.add_argument("--end", required=True)
    parser.add_argument("--types", required=True, help="Comma-separated interval type names")
    parser.add_argument("--financial-data-version", required=True)
    parser.add_argument("--market-index", default="KODEX 200"); parser.add_argument("--analysis-as-of-at")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        context = build_market_context(
            read_closes(args.closes), start=args.start, end=args.end, types=[item for item in args.types.split(",") if item],
            financial_data_version=args.financial_data_version, market_index=args.market_index, analysis_as_of_at=args.analysis_as_of_at,
        )
    except MarketContextError as exc:
        parser.error(str(exc))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(context, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({"contextSha256": _hash(context), "output": str(args.output)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
