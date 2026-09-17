"""Measure a DRAFT registry on an existing BigQuery detail JSONL export.

The resulting retention is conditional on the upstream export gate; it is not
the retention rate of the full GDELT population.
"""
from __future__ import annotations

import argparse
from collections import Counter
import gzip
from hashlib import sha256
import json
from pathlib import Path

from classet_spark.candidate_policy import clean_title, title_from_url
from classet_spark.policy_registry import load_registry
from classet_spark.registry_matcher import matching_categories


VERSION = "registry-detail-export-measure-v1"


def _open_text(path: Path):
    if path.suffix == ".gz":
        return gzip.open(path, "rt", encoding="utf-8")
    return path.open("rt", encoding="utf-8")


def measure(path: Path) -> dict:
    snapshot = load_registry()
    category_counts: Counter[str] = Counter()
    event_dates: Counter[str] = Counter()
    raw_rows = matched_rows = missing_titles = url_fallback_rows = 0
    with _open_text(path) as stream:
        for line_number, line in enumerate(stream, start=1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"INVALID_JSON:{line_number}:{exc}") from exc
            raw_rows += 1
            extras = row.get("Extras") or ""
            url = row.get("DocumentIdentifier") or ""
            title = clean_title(extras)
            if not title:
                missing_titles += 1
                title = title_from_url(url)
                if title:
                    url_fallback_rows += 1
            raw_date = str(row.get("DATE") or "")
            observation_date = _date_from_gdelt(raw_date, line_number)
            event_dates[observation_date.isoformat()] += 1
            categories = matching_categories(
                title or url,
                snapshot,
                on_date=observation_date,
            )
            if categories:
                matched_rows += 1
                category_counts.update(categories)
    return {
        "schemaVersion": "registry-detail-export-measure.v1",
        "toolVersion": VERSION,
        "input": {
            "path": str(path),
            "sha256": _sha256_file(path),
            "population": "UPSTREAM_DETAIL_EXPORT_ROWS_NOT_FULL_GDELT",
        },
        "registrySha256": snapshot["registrySha256"],
        "counts": {
            "rows": raw_rows,
            "matchedRows": matched_rows,
            "missingTitles": missing_titles,
            "urlFallbackRows": url_fallback_rows,
        },
        "retainedPctWithinDetailExport": round(100 * matched_rows / raw_rows, 4) if raw_rows else 0,
        "categoryRows": dict(sorted(category_counts.items())),
        "sourceDateRows": dict(sorted(event_dates.items())),
    }


def _sha256_file(path: Path) -> str:
    digest = sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _date_from_gdelt(raw: str, line_number: int):
    from datetime import datetime, timedelta, timezone

    if len(raw) != 14 or not raw.isdigit():
        raise ValueError(f"INVALID_GDELT_DATE:{line_number}:{raw}")
    observed_utc = datetime.strptime(raw, "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
    return (observed_utc + timedelta(hours=9)).date()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = measure(args.input)
    rendered = json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    if args.output:
        if args.output.exists():
            parser.error(f"output already exists: {args.output}")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    print(rendered, end="")


if __name__ == "__main__":
    main()
