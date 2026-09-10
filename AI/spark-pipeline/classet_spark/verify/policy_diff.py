"""Bounded Python/Spark policy parity check for local validation archives."""

from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

from pyspark.sql import DataFrame

from classet_spark.candidate_policy import (
    canonicalize_url,
    classify_candidate,
    clean_title,
    parse_themes,
    source_language,
    title_from_url,
)


POLICY_FIELDS = (
    "title",
    "canonicalUrl",
    "themes",
    "sourceLanguage",
    "koreaScope",
    "titleKoreaSignal",
    "koreanSourceSignal",
    "explicitEconomySignal",
    "themeEconomySignal",
    "globalImpactSignal",
    "hardNegativeSignal",
    "currentEventSignal",
    "transmissionChannels",
    "candidateReasons",
    "candidateScore",
)


def _local_path(value: str) -> Path:
    if re.match(r"^[a-zA-Z]:[\\/]", value):
        return Path(value)
    parts = urlsplit(value)
    if parts.scheme == "file":
        path = unquote(parts.path)
        if parts.netloc:
            path = f"//{parts.netloc}{path}"
        if len(path) >= 3 and path[0] == "/" and path[2] == ":":
            path = path[1:]
        return Path(path)
    if parts.scheme:
        raise ValueError("policy diff accepts local files only")
    return Path(value)


def _reference_rows(input_paths: list[str]) -> dict[tuple[str, int], dict[str, object]]:
    rows: dict[tuple[str, int], dict[str, object]] = {}
    for value in input_paths:
        path = _local_path(value)
        archive = path.name
        stream = "TRANSLINGUAL" if ".translation." in archive.casefold() else "ENGLISH"
        with ZipFile(path) as bundle:
            members = [item for item in bundle.namelist() if not item.endswith("/")]
            if len(members) != 1:
                continue
            with bundle.open(members[0]) as handle:
                for row_number, raw in enumerate(handle, start=1):
                    fields = raw.decode("utf-8", errors="replace").rstrip("\r\n").split("\t")
                    if len(fields) < 27:
                        continue
                    url = fields[4]
                    try:
                        datetime.strptime(fields[1][:8], "%Y%m%d")
                    except ValueError:
                        continue
                    if urlsplit(url).scheme.casefold() not in {"http", "https"}:
                        continue
                    title = clean_title(fields[26]) or title_from_url(url)
                    themes = parse_themes(fields[7], fields[8])
                    classified = classify_candidate(
                        title=title,
                        url=url,
                        themes=themes,
                        v2_locations=fields[10],
                        translation_info=fields[25],
                        domain=fields[3].casefold(),
                    )
                    rows[(archive, row_number)] = {
                        "title": title,
                        "canonicalUrl": canonicalize_url(url),
                        "themes": themes,
                        "sourceLanguage": source_language(fields[25], stream),
                        "koreaScope": classified["koreaScope"],
                        "titleKoreaSignal": classified["titleKoreaSignal"],
                        "koreanSourceSignal": classified["koreanSourceSignal"],
                        "explicitEconomySignal": classified["explicitEconomySignal"],
                        "themeEconomySignal": classified["themeEconomySignal"],
                        "globalImpactSignal": classified["globalImpactSignal"],
                        "hardNegativeSignal": classified["hardNegativeSignal"],
                        "currentEventSignal": classified["currentEventSignal"],
                        "transmissionChannels": classified["transmissionChannels"],
                        "candidateReasons": classified["candidateReasons"],
                        "candidateScore": classified["candidateScore"],
                    }
    return rows


def build_policy_diff_report(
    normalized: DataFrame,
    input_paths: list[str],
    *,
    max_examples: int = 20,
) -> dict[str, object]:
    """Compare bounded local input row-by-row; never use on a full historical run."""
    reference = _reference_rows(input_paths)
    spark_rows = {
        (row["sourceArchive"], row["rowNumber"]): {
            field: row[field]
            for field in POLICY_FIELDS
        }
        for row in normalized.select("sourceArchive", "rowNumber", *POLICY_FIELDS).collect()
    }
    mismatches: list[dict[str, object]] = []
    all_keys = sorted(set(reference) | set(spark_rows))
    for key in all_keys:
        expected = reference.get(key)
        actual = spark_rows.get(key)
        if expected == actual:
            continue
        differing = [
            field
            for field in POLICY_FIELDS
            if (expected or {}).get(field) != (actual or {}).get(field)
        ]
        if len(mismatches) < max_examples:
            mismatches.append({
                "sourceArchive": key[0],
                "rowNumber": key[1],
                "differingFields": differing,
                "python": expected,
                "spark": actual,
            })
    return {
        "reportType": "PYTHON_SPARK_POLICY_DIFF",
        "pythonRowCount": len(reference),
        "sparkRowCount": len(spark_rows),
        "comparedRowCount": len(all_keys),
        "mismatchCount": sum(1 for key in all_keys if reference.get(key) != spark_rows.get(key)),
        "status": "PASS" if not mismatches and len(reference) == len(spark_rows) else "FAIL",
        "examples": mismatches,
    }


def write_policy_diff_report(path: Path, report: dict[str, object]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
