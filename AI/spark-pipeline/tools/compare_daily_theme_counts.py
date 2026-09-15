"""Diff a BigQuery daily_theme_counts result against a Spark daily_theme_counts dump.

Both sides are JSONL (one object per line, e.g. ``df.toJSON()`` or a BigQuery
JSONL export) or CSV with a header.  Rows are keyed by
``(eventDate, stream, theme, koreaScope)``; the compared measures are
``uniqueUrlCount``, ``publisherCount`` and ``avgTone``.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path


KEY = ("eventDate", "stream", "theme", "koreaScope")
MEASURES = ("uniqueUrlCount", "publisherCount", "avgTone")


def _key(row: dict) -> tuple[str, ...]:
    return tuple("" if row.get(name) is None else str(row[name])[:10] if name == "eventDate" else str(row[name]) for name in KEY)


def _count(value, name: str) -> int:
    """Counts must be exact non-negative integers; 3.9 is a broken export, not 3."""
    if isinstance(value, bool):
        raise ValueError(f"INVALID_COUNT:{name}")
    if isinstance(value, int):
        number = value
    elif isinstance(value, float):
        if not value.is_integer():
            raise ValueError(f"INVALID_COUNT:{name}")
        number = int(value)
    elif isinstance(value, str) and value.strip().lstrip("-").isdigit():
        number = int(value.strip())
    else:
        raise ValueError(f"INVALID_COUNT:{name}")
    if number < 0:
        raise ValueError(f"INVALID_COUNT:{name}")
    return number


def _measure(row: dict, name: str):
    value = row.get(name)
    if value is None or value == "":
        if name == "avgTone":
            return None
        raise ValueError(f"MISSING_COUNT:{name}")
    return float(value) if name == "avgTone" else _count(value, name)


def validate_rows(rows: list[dict], side: str) -> None:
    """Every row must carry the key and measure columns; silence is not equality."""
    if not rows:
        raise ValueError(f"EMPTY_INPUT:{side}")
    required = KEY + MEASURES
    for index, row in enumerate(rows, start=1):
        missing = [name for name in required if name not in row]
        if missing:
            raise ValueError(f"MISSING_COLUMNS:{side}:row{index}:" + ",".join(missing))
        for name in KEY:
            if row[name] is None or str(row[name]) == "":
                raise ValueError(f"MISSING_KEY:{side}:row{index}:{name}")
        for name in MEASURES:
            _measure(row, name)


def load_rows(path: str | Path) -> list[dict]:
    path = Path(path)
    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() == ".csv":
        return list(csv.DictReader(text.splitlines()))
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def compare(left: list[dict], right: list[dict], *, tone_tolerance: float = 1e-6) -> dict:
    """Return per-key diffs and totals; ``left`` is BigQuery, ``right`` is Spark."""
    validate_rows(left, "bigquery")
    validate_rows(right, "spark")
    left_by_key = {_key(row): row for row in left}
    right_by_key = {_key(row): row for row in right}
    if len(left_by_key) != len(left) or len(right_by_key) != len(right):
        raise ValueError("DUPLICATE_KEYS")
    only_left = sorted(set(left_by_key) - set(right_by_key))
    only_right = sorted(set(right_by_key) - set(left_by_key))
    diffs = []
    for key in sorted(set(left_by_key) & set(right_by_key)):
        for name in MEASURES:
            a = _measure(left_by_key[key], name)
            b = _measure(right_by_key[key], name)
            if a == b:
                continue
            if name == "avgTone" and a is not None and b is not None and abs(a - b) <= tone_tolerance:
                continue
            diffs.append({"key": dict(zip(KEY, key)), "measure": name, "bigquery": a, "spark": b})

    def totals(rows: list[dict]) -> dict:
        return {
            "rows": len(rows),
            "uniqueUrlCount": sum(_measure(row, "uniqueUrlCount") or 0 for row in rows),
            "publisherCount": sum(_measure(row, "publisherCount") or 0 for row in rows),
        }

    return {
        "bigqueryTotals": totals(left),
        "sparkTotals": totals(right),
        "commonKeys": len(set(left_by_key) & set(right_by_key)),
        "onlyBigQuery": [dict(zip(KEY, key)) for key in only_left],
        "onlySpark": [dict(zip(KEY, key)) for key in only_right],
        "measureDiffs": diffs,
        "identical": not only_left and not only_right and not diffs,
    }


def format_report(report: dict, limit: int = 20) -> str:
    lines = [
        f"bigquery: {report['bigqueryTotals']}",
        f"spark:    {report['sparkTotals']}",
        f"common keys: {report['commonKeys']}  only bigquery: {len(report['onlyBigQuery'])}  "
        f"only spark: {len(report['onlySpark'])}  measure diffs: {len(report['measureDiffs'])}",
    ]
    for label in ("onlyBigQuery", "onlySpark"):
        for item in report[label][:limit]:
            lines.append(f"  {label}: {item}")
    for item in report["measureDiffs"][:limit]:
        lines.append(f"  diff {item['key']} {item['measure']}: bigquery={item['bigquery']} spark={item['spark']}")
    lines.append("IDENTICAL" if report["identical"] else "DIFFERENT")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bigquery", required=True, help="BigQuery result (JSONL or CSV)")
    parser.add_argument("--spark", required=True, help="Spark daily_theme_counts dump (JSONL or CSV)")
    parser.add_argument("--limit", type=int, default=20, help="Rows of each diff class to print")
    parser.add_argument("--json", type=Path, help="Optional path for the full report as JSON")
    args = parser.parse_args(argv)
    report = compare(load_rows(args.bigquery), load_rows(args.spark))
    print(format_report(report, args.limit))
    if args.json:
        args.json.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if report["identical"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
