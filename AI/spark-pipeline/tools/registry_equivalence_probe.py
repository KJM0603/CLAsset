"""Generate no-write BigQuery probes from the DRAFT policy registry."""
from __future__ import annotations

import argparse
from datetime import date, datetime, time, timedelta, timezone
import json
from pathlib import Path

from classet_spark.policy_registry import load_registry
from classet_spark.registry_matcher import (
    matching_categories,
    re2_patterns_by_category,
)
from classet_spark.candidate_policy import title_from_url
from tools.bigquery_prefilter_probe import SPACE_RE, title_decoder_sql


VERSION = "registry-equivalence-probe-v1-experimental"


def fixture_rows(snapshot: dict, *, on_date: date) -> list[dict]:
    rows = []
    seen: set[str] = set()
    for entry in snapshot["lexicon"]["entries"]:
        for phrase_index, phrase in enumerate((entry["term"], *entry["aliases"])):
            key = f"{entry['id']}-{phrase_index}"
            title = f"Market update: {phrase}"
            rows.append({"key": key, "title": title, "url": "https://example.com/no-fallback"})
            seen.add(title)
    special = [
        ("nfkc", "ｐｏｌｉｃｙ　ｒａｔｅ outlook"),
        ("html", "상법 <b>개정</b> 논의"),
        ("unicode-space", "interest\u0085rate decision"),
        ("korean-suffix", "상법개정안은 국회를 통과했다"),
        ("english-boundary", "shareholder rightsizing software"),
        ("double-entity", "policy&amp;#32;rate outlook"),
        ("unknown-entity", "&MadeUpEntity; market bulletin"),
        ("negative", "local football club wins championship"),
    ]
    for key, title in special:
        if title not in seen:
            rows.append({"key": key, "title": title, "url": "https://example.com/no-fallback"})
    rows.append({
        "key": "url-slug-fallback",
        "title": "",
        "url": "https://example.com/corporate-governance-reform-approved.html",
    })
    for row in rows:
        reference_text = row["title"] or title_from_url(row["url"])
        row["expected_categories"] = matching_categories(reference_text, snapshot, on_date=on_date)
        row["expected_gate"] = bool(row["expected_categories"])
    return rows


def registry_ctes(raw_sql: str, snapshot: dict, *, on_date: date) -> str:
    patterns = re2_patterns_by_category(snapshot, on_date=on_date)
    expressions = ",\n  ".join(
        f"REGEXP_CONTAINS(text,{json.dumps(pattern, ensure_ascii=True)}) AS match_{index}"
        for index, pattern in enumerate(patterns.values())
    )
    structs = ",\n    ".join(
        f"STRUCT('{category}' AS category, match_{index} AS matched)"
        for index, category in enumerate(patterns)
    )
    return title_decoder_sql() + f"""WITH raw AS (
{raw_sql}
), decoded_rows AS (
 SELECT * EXCEPT(title), decode_gate_title(title) AS decoded FROM raw
), cleaned AS (
 SELECT * EXCEPT(decoded),
  TRIM(REGEXP_REPLACE(REGEXP_REPLACE(NORMALIZE(decoded.text,NFKC),r'<[^>]+>',''),r'{SPACE_RE}',' ')) AS clean_title,
  decoded.uncertain AS title_decode_uncertain
 FROM decoded_rows
), normalized AS (
 SELECT * EXCEPT(clean_title,title_decode_uncertain),
  NORMALIZE_AND_CASEFOLD(
   IF(clean_title!='',clean_title,REGEXP_REPLACE(url,r'[-_+]',' ')),
   NFKC
  ) AS text,
  (title_decode_uncertain OR (clean_title='' AND REGEXP_CONTAINS(url,r'%|[\\x{{0000}}-\\x{{0020}}]'))) AS decode_uncertain
 FROM cleaned
), signals AS (
 SELECT *,
  {expressions}
 FROM normalized
), matched AS (
 SELECT *, ARRAY(
  SELECT category FROM UNNEST([
    {structs}
  ]) WHERE matched ORDER BY category
 ) AS sql_categories
 FROM signals
)
"""


def build_fixture_sql(snapshot: dict, *, on_date: date) -> str:
    rows = fixture_rows(snapshot, on_date=on_date)
    structs = []
    for row in rows:
        structs.append(
            "STRUCT("
            + f"{json.dumps(row['key'])} AS key, "
            + f"{json.dumps(row['title'], ensure_ascii=True)} AS title, "
            + f"{json.dumps(row['url'], ensure_ascii=True)} AS url, "
            + f"{json.dumps(row['expected_categories'])} AS expected_categories, "
            + ("TRUE" if row["expected_gate"] else "FALSE")
            + " AS expected_gate)"
        )
    raw = " SELECT * FROM UNNEST([\n" + ",\n".join(structs) + "\n ])"
    digest = snapshot["registrySha256"]
    return registry_ctes(raw, snapshot, on_date=on_date) + f"""SELECT
 '{digest}' AS registry_sha256,
 COUNT(*) AS fixture_rows,
 COUNTIF(expected_gate AND NOT (decode_uncertain OR ARRAY_LENGTH(sql_categories)>0)) AS missed_python_rows,
 COUNTIF(NOT decode_uncertain AND TO_JSON_STRING(expected_categories)!=TO_JSON_STRING(sql_categories)) AS category_mismatch_rows,
 COUNTIF(NOT expected_gate AND (decode_uncertain OR ARRAY_LENGTH(sql_categories)>0)) AS fail_open_extra_rows,
 ARRAY_AGG(IF(expected_gate AND NOT (decode_uncertain OR ARRAY_LENGTH(sql_categories)>0),key,NULL)
  IGNORE NULLS LIMIT 20) AS missed_keys,
 ARRAY_AGG(IF(NOT decode_uncertain AND TO_JSON_STRING(expected_categories)!=TO_JSON_STRING(sql_categories),key,NULL)
  IGNORE NULLS LIMIT 20) AS category_mismatch_keys
FROM matched;
"""


def build_day_probe_sql(snapshot: dict, *, day: date) -> str:
    kst = timezone(timedelta(hours=9))
    start_utc = datetime.combine(day, time.min, kst).astimezone(timezone.utc)
    end_utc = start_utc + timedelta(days=1)
    partition_start = start_utc.date()
    partition_end = end_utc.date() + timedelta(days=1)
    raw = f""" SELECT CAST(GKGRECORDID AS STRING) AS key,
 IFNULL(DocumentIdentifier,'') AS url,
 IFNULL(REGEXP_EXTRACT(Extras,r'(?is)<PAGE_TITLE>(.*?)</PAGE_TITLE>'),'') AS title
 FROM `gdelt-bq.gdeltv2.gkg_partitioned`
 WHERE _PARTITIONTIME >= TIMESTAMP('{partition_start}')
 AND _PARTITIONTIME < TIMESTAMP('{partition_end}')
 AND DATE >= {start_utc:%Y%m%d%H%M%S} AND DATE < {end_utc:%Y%m%d%H%M%S}"""
    digest = snapshot["registrySha256"]
    patterns = re2_patterns_by_category(snapshot, on_date=day)
    category_counts = ",\n ".join(
        f"COUNTIF('{category}' IN UNNEST(sql_categories)) AS category_{index}_rows"
        for index, category in enumerate(patterns)
    )
    return registry_ctes(raw, snapshot, on_date=day) + f"""SELECT
 '{digest}' AS registry_sha256,
 COUNT(*) AS raw_rows,
 COUNTIF(decode_uncertain) AS uncertain_rows,
 COUNTIF(decode_uncertain OR ARRAY_LENGTH(sql_categories)>0) AS conservative_gate_rows,
 {category_counts}
FROM matched;
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--fixtures", action="store_true")
    group.add_argument("--day", type=date.fromisoformat, help="One KST calendar day")
    parser.add_argument("--on-date", type=date.fromisoformat, default=date(2026, 7, 31))
    parser.add_argument("--output", type=Path, help="Write generated SQL to a new file instead of stdout")
    args = parser.parse_args()
    snapshot = load_registry()
    if args.fixtures:
        sql = build_fixture_sql(snapshot, on_date=args.on_date)
    else:
        sql = build_day_probe_sql(snapshot, day=args.day)
    if args.output:
        if args.output.exists():
            parser.error(f"output already exists: {args.output}")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(sql, encoding="utf-8")
        print(json.dumps({"output": str(args.output), "bytes": len(sql.encode('utf-8'))}))
    else:
        print(sql)


if __name__ == "__main__":
    main()
