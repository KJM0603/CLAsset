"""Generate bounded, read-only BigQuery experiments; never submit queries.

This is NOT the production dedup/baseline/export path. Temporary title decoding
is single-pass; unsupported references are retained rather than guessed.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, time, timedelta, timezone
from html.entities import html5
import json
import re

from classet_spark import candidate_policy as policy
from classet_spark.prefilter_policy import economy_or_korea_watch

VERSION = "bigquery-detail-probe-v2-experimental"
SPACE_RE = r"[\s\p{Z}\x{0085}\x{000B}\x{001C}-\x{001F}]+"
COMMON_ENTITIES = (
    "amp;", "amp", "AMP;", "AMP", "lt;", "lt", "LT;", "LT", "gt;", "gt",
    "GT;", "GT", "quot;", "quot", "QUOT;", "QUOT", "apos;", "nbsp;", "nbsp",
    "rsquo;", "lsquo;", "rdquo;", "ldquo;", "ndash;", "mdash;", "hellip;",
    "bull;", "middot;", "copy;", "copy", "reg;", "reg", "trade;", "euro;",
    "pound;", "yen;", "laquo;", "raquo;",
)


def term_regex(words: tuple[str, ...] | list[str]) -> str:
    if any("'" in word or any(ord(char) < 32 for char in word) for word in words):
        raise ValueError("UNSAFE_SQL_REGEX_TERM")
    terms = [re.escape(word.casefold()).replace(r"\ ", SPACE_RE) for word in words]
    return r"(^|[^0-9a-z])(" + "|".join(terms) + r")([^0-9a-z]|$)"


def title_decoder_sql() -> str:
    names = json.dumps({key: html5[key] for key in COMMON_ENTITIES}, ensure_ascii=True)
    return '''CREATE TEMP FUNCTION decode_gate_title(value STRING)
RETURNS STRUCT<text STRING, uncertain BOOL>
LANGUAGE js AS r"""
const names = ''' + names + r''';
let uncertain = false;
const text = (value || '').replace(
  /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[^\t\n\f <&#;]{1,32};?)/g,
  function(all, token) {
    if (token[0] === '#') {
      const hex = token[1] === 'x' || token[1] === 'X';
      const cp = parseInt(token.slice(hex ? 2 : 1).replace(/;$/,''), hex ? 16 : 10);
      if (!isFinite(cp) || cp <= 0 || cp > 0x10ffff ||
          (cp >= 0xd800 && cp <= 0xdfff) || (cp >= 0x7f && cp <= 0x9f) ||
          (cp >= 0xfdd0 && cp <= 0xfdef) || ((cp & 0xffff) >= 0xfffe) ||
          (cp < 0x20 && cp !== 9 && cp !== 10 && cp !== 12 && cp !== 13)) {
        uncertain = true; return all;
      }
      return String.fromCodePoint(cp);
    }
    if (Object.prototype.hasOwnProperty.call(names, token)) return names[token];
    uncertain = true; return all;
  });
return {text: text, uncertain: uncertain};
""";
'''


def gate_ctes(raw_sql: str) -> str:
    patterns = {
        "economy": term_regex(policy.ECONOMY_TERMS),
        "korea": term_regex(policy.KOREA_TERMS),
        "watch": term_regex([
            word for channel, words in policy.TRANSMISSION_TERMS.items()
            if channel in policy.WATCH_CHANNELS for word in words
        ]),
    }
    # v5.3 repairs the operating source policy; align this new probe version.
    # Historical v1 SQL results (including its wider source set) remain evidence
    # of that version only, not a measurement of this regenerated query.
    domains = "(^|\\.)(" + "|".join(re.escape(d) for d in policy.KOREAN_SOURCE_DOMAINS) + ")$"
    expressions = ",\n ".join(
        f"(REGEXP_CONTAINS(text,r'{pattern}') OR "
        f"(title='' AND REGEXP_CONTAINS(slug_text,r'{pattern}'))) AS {name}"
        for name, pattern in patterns.items()
    )
    return title_decoder_sql() + f"""WITH raw AS (
{raw_sql}
), decoded_rows AS (
 SELECT * EXCEPT(title), decode_gate_title(title) AS decoded FROM raw
), cleaned AS (
 SELECT * EXCEPT(decoded),
 TRIM(REGEXP_REPLACE(REGEXP_REPLACE(NORMALIZE(decoded.text,NFKC),r'<[^>]+>',''),r'{SPACE_RE}',' ')) AS title,
 decoded.uncertain AS decode_uncertain FROM decoded_rows
), normalized AS (
 SELECT *, NORMALIZE_AND_CASEFOLD(IF(title!='',title,url),NFKC) AS text,
 NORMALIZE_AND_CASEFOLD(REGEXP_REPLACE(url,r'[-_+]',' '),NFKC) AS slug_text,
 (decode_uncertain OR (title='' AND REGEXP_CONTAINS(url,r'%|[\\x{{0000}}-\\x{{0020}}]'))) AS uncertain,
 (REGEXP_CONTAINS(LOWER(translation_info),r'(^|;)srclc:kor(;|$)') OR REGEXP_CONTAINS(LOWER(domain),r'{domains}')) AS korean_source
 FROM cleaned
), signals AS (
 SELECT *, {expressions} FROM normalized
), gated AS (
 SELECT *, (economy OR (watch AND (korea OR korean_source))) AS lexical_gate,
 (uncertain OR economy OR (watch AND (korea OR korean_source))) AS sql_gate FROM signals
)
"""


def build_probe_sql(start: date, end: date, *, kst: bool = False) -> str:
    if not 1 <= (end - start).days <= 14:
        raise ValueError("PROBE_RANGE_MUST_BE_1_TO_14_DAYS")
    zone = timezone(timedelta(hours=9)) if kst else timezone.utc
    start_utc = datetime.combine(start, time.min, zone).astimezone(timezone.utc)
    end_utc = datetime.combine(end, time.min, zone).astimezone(timezone.utc)
    # Include every intersecting UTC partition, then restrict DATE precisely.
    partition_start = start_utc.date()
    partition_end = end_utc.date() + (timedelta(days=1) if end_utc.time() != time.min else timedelta())
    raw = f""" SELECT DATE, IFNULL(DocumentIdentifier,'') AS url,
 IFNULL(SourceCommonName,'') AS domain, IFNULL(TranslationInfo,'') AS translation_info,
 IFNULL(REGEXP_EXTRACT(Extras,r'(?is)<PAGE_TITLE>(.*?)</PAGE_TITLE>'),'') AS title,
 BYTE_LENGTH(IFNULL(V2Themes,''))+BYTE_LENGTH(IFNULL(V2Locations,'')) AS baseline_field_bytes
 FROM `gdelt-bq.gdeltv2.gkg_partitioned`
 WHERE _PARTITIONTIME >= TIMESTAMP('{partition_start}') AND _PARTITIONTIME < TIMESTAMP('{partition_end}')
 AND DATE >= {start_utc:%Y%m%d%H%M%S} AND DATE < {end_utc:%Y%m%d%H%M%S}"""
    return gate_ctes(raw) + """SELECT COUNT(*) AS raw_rows, COUNT(DISTINCT url) AS exact_unique_urls,
 COUNTIF(title='') AS missing_titles, COUNTIF(uncertain) AS uncertain_rows,
 COUNTIF(lexical_gate) AS lexical_gate_rows, COUNTIF(sql_gate) AS conservative_gate_rows,
 ROUND(100*SAFE_DIVIDE(COUNTIF(sql_gate),COUNT(*)),4) AS retained_pct,
 COUNTIF(REGEXP_CONTAINS(LOWER(translation_info),r'(^|;)srclc:[a-z]{3}(;|$)')) AS translated_rows,
 SUM(baseline_field_bytes) AS baseline_field_bytes
FROM gated;
"""


def reference_fixture_rows() -> list[dict]:
    cases = [(f"vocab-{i}", f"<PAGE_TITLE>South Korea {word} update</PAGE_TITLE>",
              "https://example.com/news/123", "example.com", "")
             for i, word in enumerate(policy.ECONOMY_TERMS)]
    cases += [(f"watch-{i}", f"<PAGE_TITLE>South Korea {word} update</PAGE_TITLE>",
               "https://example.com/news/123", "example.com", "")
              for i, word in enumerate(word for channel, words in policy.TRANSMISSION_TERMS.items()
                                      if channel in policy.WATCH_CHANNELS for word in words)]
    cases += [(f"source-{i}", "<PAGE_TITLE>Outbreak update</PAGE_TITLE>",
               "https://example.com/news/123", domain, "")
              for i, domain in enumerate(policy.KOREAN_SOURCE_DOMAINS)]
    cases += [
        ("numeric", "<PAGE_TITLE>&#101;conomy update</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("hex", "<PAGE_TITLE>&#x65;conomy update</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("tags", "<PAGE_TITLE><b>eco</b>nomy update</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("fullwidth", "<PAGE_TITLE>ｅｃｏｎｏｍｙ update</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("spaces", "<PAGE_TITLE>interest\u0085rate update</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("double-entity", "<PAGE_TITLE>economy&amp;#120;</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("unknown-entity", "<PAGE_TITLE>&Tab;economy update</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("invalid-numeric", "<PAGE_TITLE>economy&#0;</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("slug", "", "https://example.com/south-korea-rate-cut-update.html", "", ""),
        ("percent", "", "https://example.com/%65conomy-korea-update", "", ""),
        ("empty-title", "<PAGE_TITLE>\u0085</PAGE_TITLE>", "https://example.com/economy-korea-update", "", ""),
        ("kor-language", "<PAGE_TITLE>Outbreak update</PAGE_TITLE>", "https://example.com/1", "", "SRCLC:KOR;"),
        ("fake-domain", "<PAGE_TITLE>Outbreak update</PAGE_TITLE>", "https://example.com/1", "notkbs.co.kr", ""),
        ("senate-domain", "<PAGE_TITLE>Outbreak update</PAGE_TITLE>", "https://example.com/1", "senate.com", ""),
        ("nate-subdomain", "<PAGE_TITLE>Outbreak update</PAGE_TITLE>", "https://example.com/1", "NEWS.NATE.COM", ""),
        ("negative", "<PAGE_TITLE>sports update</PAGE_TITLE>", "https://example.com/1", "", ""),
        # Digit-adjacent watch terms: the term boundary rejects a trailing
        # digit, so each spelling that carries one needs its own vocabulary
        # entry.  These rows fail if such an entry is ever dropped.
        ("digit-korean", "<PAGE_TITLE>코로나19 확산</PAGE_TITLE>", "https://example.com/1", "kbs.co.kr", ""),
        ("digit-english", "<PAGE_TITLE>covid19 outbreak in Seoul</PAGE_TITLE>", "https://example.com/1", "", ""),
        ("hyphen-english", "<PAGE_TITLE>covid-19 outbreak in Seoul</PAGE_TITLE>", "https://example.com/1", "", ""),
    ]
    rows = []
    for key, extras, url, domain, translation in cases:
        title = policy.clean_title(extras) or policy.title_from_url(url)
        signals = policy.classify_candidate(title=title, url=url, themes=[],
                                           v2_locations="", translation_info=translation, domain=domain)
        match = policy.PAGE_TITLE.search(extras)
        rows.append(dict(key=key, title=match.group(1) if match else "", url=url,
                         domain=domain, translation_info=translation,
                         expected_gate=economy_or_korea_watch(signals)))
    return rows


def build_fixture_sql(rows: list[dict]) -> str:
    if not rows or len(rows) > 500:
        raise ValueError("FIXTURE_ROWS_MUST_BE_1_TO_500")
    structs = []
    for row in rows:
        fields = [f"{json.dumps(row[name], ensure_ascii=True)} AS {name}"
                  for name in ("key", "title", "url", "domain", "translation_info")]
        fields.append(f"{'TRUE' if row['expected_gate'] else 'FALSE'} AS expected_gate")
        structs.append("STRUCT(" + ", ".join(fields) + ")")
    raw = " SELECT * FROM UNNEST([\n" + ",\n".join(structs) + "\n ])"
    return gate_ctes(raw) + """SELECT COUNT(*) AS fixture_rows,
 COUNTIF(expected_gate) AS python_gate_rows, COUNTIF(sql_gate) AS sql_gate_rows,
 COUNTIF(expected_gate AND NOT sql_gate) AS missed_python_rows,
 ARRAY_AGG(IF(expected_gate AND NOT sql_gate,key,NULL) IGNORE NULLS LIMIT 20) AS missed_keys
FROM gated;
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", type=date.fromisoformat)
    parser.add_argument("--end", type=date.fromisoformat, help="Exclusive day boundary (UTC by default)")
    parser.add_argument("--kst", action="store_true", help="Use KST days, matching Job0; UTC partition bounds are widened")
    parser.add_argument("--fixtures", action="store_true")
    args = parser.parse_args()
    if args.fixtures:
        if args.start or args.end or args.kst:
            parser.error("--fixtures cannot be combined with dates or --kst")
        print(build_fixture_sql(reference_fixture_rows()))
    elif args.start and args.end:
        print(build_probe_sql(args.start, args.end, kst=args.kst))
    else:
        parser.error("Provide --start and --end, or --fixtures")


if __name__ == "__main__":
    main()
