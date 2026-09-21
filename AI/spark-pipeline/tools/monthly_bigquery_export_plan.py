"""Create immutable monthly BigQuery detail-export plans without submitting queries.

The generated SQL uses the currently verified candidate-detail prefilter only.
The DRAFT market registry is pinned in the manifest for reproducibility but is
not applied until the sealed holdout and population gates approve it.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from hashlib import sha256
import json
from pathlib import Path

from classet_spark import FILTER_RULE_VERSION
from classet_spark.policy_registry import load_registry
from classet_spark.prefilter_policy import VERSION as PREFILTER_VERSION
from tools.bigquery_prefilter_probe import gate_ctes


VERSION = "monthly-bigquery-export-plan-v1"
SCHEMA = "bigquery-monthly-export-plan.v1"
DETAIL_COLUMNS = (
    "GKGRECORDID", "DATE", "SourceCollectionIdentifier", "SourceCommonName",
    "DocumentIdentifier", "Themes", "V2Themes", "V2Locations", "V2Persons",
    "V2Organizations", "V2Tone", "TranslationInfo", "Extras",
)


@dataclass(frozen=True)
class MonthWindow:
    month: str
    kst_start: datetime
    kst_end: datetime
    utc_start: datetime
    utc_end: datetime
    partition_start: date
    partition_end_exclusive: date


def _next_month(year: int, month: int) -> tuple[int, int]:
    return (year + 1, 1) if month == 12 else (year, month + 1)


def month_window(year: int, month: int) -> MonthWindow:
    if not 1 <= month <= 12:
        raise ValueError("MONTH_MUST_BE_1_TO_12")
    kst = timezone(timedelta(hours=9))
    next_year, next_month = _next_month(year, month)
    kst_start = datetime.combine(date(year, month, 1), time.min, kst)
    kst_end = datetime.combine(date(next_year, next_month, 1), time.min, kst)
    utc_start = kst_start.astimezone(timezone.utc)
    utc_end = kst_end.astimezone(timezone.utc)
    return MonthWindow(
        month=f"{year:04d}-{month:02d}",
        kst_start=kst_start,
        kst_end=kst_end,
        utc_start=utc_start,
        utc_end=utc_end,
        partition_start=utc_start.date(),
        partition_end_exclusive=utc_end.date() + timedelta(days=1),
    )


def build_detail_select_sql(window: MonthWindow) -> str:
    raw = f""" SELECT
 CAST(GKGRECORDID AS STRING) AS raw_gkgrecordid,
 CAST(DATE AS STRING) AS raw_date,
 SourceCollectionIdentifier AS raw_source_collection_identifier,
 IFNULL(SourceCommonName,'') AS raw_source_common_name,
 IFNULL(DocumentIdentifier,'') AS raw_document_identifier,
 IFNULL(Themes,'') AS raw_themes,
 IFNULL(V2Themes,'') AS raw_v2themes,
 IFNULL(V2Locations,'') AS raw_v2locations,
 IFNULL(V2Persons,'') AS raw_v2persons,
 IFNULL(V2Organizations,'') AS raw_v2organizations,
 IFNULL(V2Tone,'') AS raw_v2tone,
 IFNULL(TranslationInfo,'') AS raw_translation_info,
 IFNULL(REGEXP_EXTRACT(Extras,r'(?is)(<PAGE_TITLE>.*?</PAGE_TITLE>)'),'') AS raw_extras,
 IFNULL(DocumentIdentifier,'') AS url,
 IFNULL(SourceCommonName,'') AS domain,
 IFNULL(TranslationInfo,'') AS translation_info,
 IFNULL(REGEXP_EXTRACT(Extras,r'(?is)<PAGE_TITLE>(.*?)</PAGE_TITLE>'),'') AS title,
 BYTE_LENGTH(IFNULL(V2Themes,''))+BYTE_LENGTH(IFNULL(V2Locations,'')) AS baseline_field_bytes
 FROM `gdelt-bq.gdeltv2.gkg_partitioned`
 WHERE _PARTITIONTIME >= TIMESTAMP('{window.partition_start}')
 AND _PARTITIONTIME < TIMESTAMP('{window.partition_end_exclusive}')
 AND DATE >= {window.utc_start:%Y%m%d%H%M%S}
 AND DATE < {window.utc_end:%Y%m%d%H%M%S}"""
    selected = ",\n ".join((
        "raw_gkgrecordid AS GKGRECORDID",
        "raw_date AS DATE",
        "raw_source_collection_identifier AS SourceCollectionIdentifier",
        "raw_source_common_name AS SourceCommonName",
        "raw_document_identifier AS DocumentIdentifier",
        "raw_themes AS Themes",
        "raw_v2themes AS V2Themes",
        "raw_v2locations AS V2Locations",
        "raw_v2persons AS V2Persons",
        "raw_v2organizations AS V2Organizations",
        "raw_v2tone AS V2Tone",
        "raw_translation_info AS TranslationInfo",
        "raw_extras AS Extras",
    ))
    return gate_ctes(raw) + f"SELECT\n {selected}\nFROM gated\nWHERE sql_gate;\n"


def build_export_sql(select_sql: str, *, uri: str) -> str:
    if not uri.startswith("gs://") or "*" not in uri or "'" in uri:
        raise ValueError("EXPORT_URI_MUST_BE_SAFE_GS_WILDCARD")
    marker = "WITH raw AS ("
    index = select_sql.find(marker)
    if index < 0:
        raise ValueError("DETAIL_SELECT_MISSING_WITH_CLAUSE")
    prefix, query = select_sql[:index], select_sql[index:]
    query = query.rstrip()
    if not query.endswith(";"):
        raise ValueError("DETAIL_SELECT_MISSING_TERMINATOR")
    query = query[:-1]
    return prefix + f"""EXPORT DATA OPTIONS(
 uri='{uri}',
 format='JSON',
 compression='GZIP',
 overwrite=false
) AS
{query};
"""


def _digest(text: str) -> str:
    return sha256(text.encode("utf-8")).hexdigest()


def _iso(value: datetime) -> str:
    return value.isoformat(timespec="seconds")


def build_plan(
    *, year: int, start_month: int, end_month: int, project: str,
    location: str, gcs_prefix: str | None = None,
) -> tuple[dict, dict[str, str]]:
    if not 1 <= start_month <= end_month <= 12:
        raise ValueError("INVALID_MONTH_RANGE")
    if not project.strip() or not location.strip():
        raise ValueError("PROJECT_AND_LOCATION_REQUIRED")
    if gcs_prefix:
        if not gcs_prefix.startswith("gs://") or "'" in gcs_prefix or "*" in gcs_prefix:
            raise ValueError("GCS_PREFIX_MUST_BE_SAFE_AND_WILDCARD_FREE")
        gcs_prefix = gcs_prefix.rstrip("/")

    registry = load_registry()
    files: dict[str, str] = {}
    months = []
    for month_number in range(start_month, end_month + 1):
        window = month_window(year, month_number)
        folder = f"month={window.month}"
        select_path = f"{folder}/detail-select.sql"
        select_sql = build_detail_select_sql(window)
        files[select_path] = select_sql
        export_uri = None
        export_path = None
        export_sha = None
        if gcs_prefix:
            export_uri = f"{gcs_prefix}/year={year:04d}/month={month_number:02d}/part-*.json.gz"
            export_path = f"{folder}/detail-export.sql"
            export_sql = build_export_sql(select_sql, uri=export_uri)
            files[export_path] = export_sql
            export_sha = _digest(export_sql)
        months.append({
            "month": window.month,
            "state": "PLANNED_NO_QUERY_SUBMITTED",
            "kstRange": {"startInclusive": _iso(window.kst_start), "endExclusive": _iso(window.kst_end)},
            "utcRange": {"startInclusive": _iso(window.utc_start), "endExclusive": _iso(window.utc_end)},
            "partitionRange": {
                "startInclusive": window.partition_start.isoformat(),
                "endExclusive": window.partition_end_exclusive.isoformat(),
            },
            "detailSelect": {"path": select_path, "sha256": _digest(select_sql), "bytes": len(select_sql.encode("utf-8"))},
            "detailExport": {"path": export_path, "sha256": export_sha, "uri": export_uri},
            "dryRun": {"status": "PENDING", "bytesProcessed": None, "bytesBilled": None},
            "execution": {"status": "NOT_STARTED", "jobId": None, "rows": None, "bytesProcessed": None, "bytesBilled": None},
            "objects": [],
        })
    plan = {
        "schemaVersion": SCHEMA,
        "toolVersion": VERSION,
        "mode": "PLAN_ONLY_NO_QUERY_SUBMISSION",
        "project": project,
        "location": location,
        "year": year,
        "monthRange": {"start": start_month, "end": end_month},
        "detailColumns": list(DETAIL_COLUMNS),
        "policy": {
            "filterRuleVersion": FILTER_RULE_VERSION,
            "prefilterVersion": PREFILTER_VERSION,
            "registryMode": "DRAFT_PINNED_NOT_APPLIED",
            "registrySha256": registry["registrySha256"],
        },
        "months": months,
    }
    return plan, files


def write_plan(output: Path, plan: dict, files: dict[str, str]) -> Path:
    if output.exists():
        raise FileExistsError(f"REFUSING_TO_OVERWRITE_PLAN:{output}")
    output.mkdir(parents=True)
    for relative, content in sorted(files.items()):
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8", newline="\n")
    manifest = output / "export-plan.json"
    manifest.write_text(json.dumps(plan, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8", newline="\n")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument("--start-month", type=int, default=1)
    parser.add_argument("--end-month", type=int, default=12)
    parser.add_argument("--project", required=True)
    parser.add_argument("--location", default="US")
    parser.add_argument("--gcs-prefix", help="Optional gs:// prefix; creates EXPORT DATA SQL but never submits it")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        plan, files = build_plan(
            year=args.year,
            start_month=args.start_month,
            end_month=args.end_month,
            project=args.project,
            location=args.location,
            gcs_prefix=args.gcs_prefix,
        )
        manifest = write_plan(args.output, plan, files)
    except (ValueError, FileExistsError) as exc:
        parser.error(str(exc))
    print(json.dumps({"manifest": str(manifest), "months": len(plan["months"]), "mode": plan["mode"]}))


if __name__ == "__main__":
    main()
