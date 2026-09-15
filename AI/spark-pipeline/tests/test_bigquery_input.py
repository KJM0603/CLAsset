"""The BigQuery detail export must feed the unchanged GKG pipeline exactly like ZIPs."""

import gzip
import json
import os
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest

pyspark = pytest.importorskip("pyspark")
from pyspark.sql import SparkSession
from pyspark.sql import functions as F

from classet_spark.bigquery_input import (
    BIGQUERY_DETAIL_COLUMNS,
    GKG_FIELD_COUNT,
    INPUT_FORMATS,
    read_bigquery_detail_lines,
    read_input_lines,
)
from classet_spark.candidate_policy import WATCH_CHANNELS
from classet_spark.jobs.parse_filter import deduplicate_articles, normalize_gkg, read_archive_lines


POLICY_COLUMNS = [
    "stream", "eventDate", "observedAt", "domain", "url", "canonicalUrl", "title", "themes",
    "koreaScope", "sourceLanguage", "tone", "candidateReasons", "candidateScore", "transmissionChannels",
]
SLOT = "20241202150000"
EXPORT_FILE = Path(r"C:\Users\SSAFY\Desktop\S15P21A607\AI\output\bigquery-export-20260915\gdelt-detail-2024-12-03.jsonl.gz")
SLOT_ZIPS = [
    Path(r"C:\Users\SSAFY\Desktop\S15P21A607\tmp\gdelt-12day-input\20241202150000.gkg.csv.zip"),
    Path(r"C:\Users\SSAFY\Desktop\S15P21A607\tmp\gdelt-12day-input\20241202150000.translation.gkg.csv.zip"),
]
# GKG 2.1 index of each exported column (see bigquery_input._GKG_INDEX).
GKG_INDEX = {
    "GKGRECORDID": 0, "DATE": 1, "SourceCollectionIdentifier": 2, "SourceCommonName": 3,
    "DocumentIdentifier": 4, "Themes": 7, "V2Themes": 8, "V2Locations": 10, "V2Persons": 12,
    "V2Organizations": 14, "V2Tone": 15, "TranslationInfo": 25, "Extras": 26,
}


@pytest.fixture(scope="module")
def spark():
    session = SparkSession.builder.master("local[2]").appName("classet-bigquery-input-tests").config("spark.ui.enabled", "false").getOrCreate()
    session.sparkContext.setLogLevel("ERROR")
    yield session
    session.stop()


def record(record_id: str, domain: str, url: str, title, **overrides) -> dict:
    """One export row with the 13 BigQuery keys in export order."""
    values = {name: None for name in BIGQUERY_DETAIL_COLUMNS}
    values.update(
        GKGRECORDID=f"{SLOT}-{record_id}", DATE=int(SLOT), SourceCollectionIdentifier=1,
        SourceCommonName=domain, DocumentIdentifier=url,
        Extras=None if title is None else f"<PAGE_TITLE>{title}</PAGE_TITLE>",
    )
    values.update(overrides)
    return {name: values[name] for name in BIGQUERY_DETAIL_COLUMNS}


def sanitize(value) -> str:
    """The adapter's cell rule: None -> '', tabs and line breaks -> spaces."""
    if value is None:
        return ""
    return str(value).replace("\t", " ").replace("\r", " ").replace("\n", " ")


def gkg_line(item: dict) -> str:
    fields = [""] * GKG_FIELD_COUNT
    for column, index in GKG_INDEX.items():
        fields[index] = sanitize(item[column])
    return "\t".join(fields)


def write_jsonl_gz(path: Path, records: list[dict]) -> None:
    with gzip.open(path, "wt", encoding="utf-8") as handle:
        for item in records:
            handle.write(json.dumps(item, ensure_ascii=False) + "\n")


def write_zip(path: Path, member: str, lines: list[str]) -> None:
    with ZipFile(path, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr(member, "\n".join(lines) + "\n")


def by_url(frame) -> dict[str, dict]:
    return {row["url"]: row.asDict() for row in frame.select(*POLICY_COLUMNS).collect()}


SYNTHETIC_RECORDS = [
    record(
        "1", "reuters.com",
        "https://www.reuters.com/markets/asia/south-korea-stocks-won-fall-2024-12-02/?utm_source=x&b=2&a=1",
        "South Korea stocks and won fall after martial law declaration",
        Themes="ECON_STOCKMARKET;POLITICAL_TURMOIL",
        V2Themes="ECON_STOCKMARKET,120;POLITICAL_TURMOIL,300;ECON_STOCKMARKET,500",
        V2Locations="1#Seoul, South Korea#KS#KS11#37.5#127.0#-",
        V2Persons="Yoon Suk Yeol,40", V2Organizations="Bank Of Korea,88",
        V2Tone="-2.5,1,3.5,4.5,20,0,150",
    ),
    # Translingual: numeric strings for the integer columns, as seen in the real export.
    record(
        "T2", "yna.co.kr", "https://www.yna.co.kr/view/AKR20241202150000001",
        "한국은행, 기준금리 인하 검토…환율 급등",
        DATE=SLOT, SourceCollectionIdentifier="1",
        V2Themes="EPU_ECONOMY,50;ECON_INTEREST_RATES,10", V2Tone="0.5,2,1.5,3.5,10,1,80",
        TranslationInfo="srclc:kor;eng:GT-KOR 1.0",
    ),
    # Empty Extras: the URL-slug title path and the Themes fallback (V2Themes null).
    # V2Tone stays populated: Spark 4's ANSI cast rejects an empty tone on both
    # input paths alike, and real GKG always carries one.
    record(
        "3", "example.com",
        "https://example.com/news/iran-oil-price-shock-hits-global-shipping-markets.html",
        None, Themes="ECON_ENERGY;ARMEDCONFLICT", V2Tone="-4.2,0,4.2,4.2,12,0,60",
    ),
    # Literal tab and newline inside the title.
    record(
        "4", "tabbed.example", "https://tabbed.example/story/korea-export-data-2024",
        "Korea export\tdata jump\nas chip demand grows", V2Themes="ECON_TRADE,30", V2Tone="1.0,1,0,1,5,0,40",
    ),
]


def test_input_formats_and_column_contract():
    assert INPUT_FORMATS == ("gdelt-zip", "bigquery-jsonl")
    assert len(BIGQUERY_DETAIL_COLUMNS) == 13
    assert GKG_FIELD_COUNT == 27


def test_bigquery_rows_match_zip_rows_field_by_field(spark, tmp_path: Path):
    export = tmp_path / "gdelt-detail-2024-12-03.jsonl.gz"
    write_jsonl_gz(export, SYNTHETIC_RECORDS)
    english = [gkg_line(item) for item in SYNTHETIC_RECORDS if not item["TranslationInfo"]]
    translated = [gkg_line(item) for item in SYNTHETIC_RECORDS if item["TranslationInfo"]]
    # The tab/newline row cannot exist as one 27-field GKG line with the raw
    # characters (a tab adds a 28th field; a newline splits the row), so the ZIP
    # side carries the adapter's sanitised form.  Real GKG never emits either
    # character inside a field; the assertion checks that the JSONL replacement
    # yields the same title the ZIP path would see.
    write_zip(tmp_path / f"{SLOT}.gkg.csv.zip", f"{SLOT}.gkg.csv", english)
    write_zip(tmp_path / f"{SLOT}.translation.gkg.csv.zip", f"{SLOT}.translation.gkg.csv", translated)

    json_index, json_quarantine = normalize_gkg(read_input_lines(spark, [export.as_uri()], "bigquery-jsonl"))
    zip_index, zip_quarantine = normalize_gkg(read_input_lines(
        spark, [(tmp_path / f"{SLOT}.gkg.csv.zip").as_uri(), (tmp_path / f"{SLOT}.translation.gkg.csv.zip").as_uri()], "gdelt-zip",
    ))
    json_rows = by_url(deduplicate_articles(json_index))
    zip_rows = by_url(deduplicate_articles(zip_index))

    assert json_quarantine.count() == 0
    assert zip_quarantine.count() == 0
    assert set(json_rows) == set(zip_rows) == {item["DocumentIdentifier"] for item in SYNTHETIC_RECORDS}
    for url, expected in zip_rows.items():
        assert json_rows[url] == expected, url

    archives = {row["url"]: row["sourceArchive"] for row in json_index.select("url", "sourceArchive").collect()}
    assert archives["https://www.yna.co.kr/view/AKR20241202150000001"] == "gdelt-detail-2024-12-03.translation.jsonl"
    assert all(name == "gdelt-detail-2024-12-03.english.jsonl" for url, name in archives.items() if "yna.co.kr" not in url)
    streams = {url: row["stream"] for url, row in json_rows.items()}
    assert streams["https://www.yna.co.kr/view/AKR20241202150000001"] == "TRANSLINGUAL"
    assert json_rows["https://www.yna.co.kr/view/AKR20241202150000001"]["sourceLanguage"] == "kor"
    assert json_rows["https://www.yna.co.kr/view/AKR20241202150000001"]["koreaScope"] == "KOREAN_SOURCE"
    assert json_rows["https://example.com/news/iran-oil-price-shock-hits-global-shipping-markets.html"]["title"] == "Iran oil price shock hits global shipping markets"
    assert json_rows["https://example.com/news/iran-oil-price-shock-hits-global-shipping-markets.html"]["themes"] == ["ECON_ENERGY", "ARMEDCONFLICT"]
    assert json_rows["https://tabbed.example/story/korea-export-data-2024"]["title"] == "Korea export data jump as chip demand grows"
    assert json_rows["https://www.reuters.com/markets/asia/south-korea-stocks-won-fall-2024-12-02/?utm_source=x&b=2&a=1"]["canonicalUrl"] == "https://www.reuters.com/markets/asia/south-korea-stocks-won-fall-2024-12-02?a=1&b=2"


def test_plain_jsonl_without_gzip_is_read(spark, tmp_path: Path):
    export = tmp_path / "gdelt-detail-plain.jsonl"
    export.write_text("\n".join(json.dumps(item) for item in SYNTHETIC_RECORDS[:1]) + "\n", encoding="utf-8")

    lines = read_bigquery_detail_lines(spark, [export.as_uri()]).collect()

    assert [(row.rowNumber, row.sourceArchive, row.archiveError) for row in lines] == [(1, "gdelt-detail-plain.english.jsonl", "")]
    assert lines[0].rawLine.count("\t") == GKG_FIELD_COUNT - 1


def test_schema_errors_land_in_quarantine_without_raising(spark, tmp_path: Path):
    export = tmp_path / "bad-rows.jsonl.gz"
    twelve_keys = {key: value for key, value in SYNTHETIC_RECORDS[0].items() if key != "Extras"}
    with gzip.open(export, "wt", encoding="utf-8") as handle:
        handle.write(json.dumps(SYNTHETIC_RECORDS[0]) + "\n")
        handle.write(json.dumps(twelve_keys) + "\n")
        handle.write("this is not json\n")
        handle.write(json.dumps([1, 2, 3]) + "\n")
    corrupt = tmp_path / "corrupt.jsonl.gz"
    corrupt.write_bytes(b"\x1f\x8b\x08\x00not really gzip data")

    article_index, quarantine = normalize_gkg(read_bigquery_detail_lines(spark, [export.as_uri(), corrupt.as_uri()]))
    errors = {(row.sourceArchive, row.rowNumber): row.parseError for row in quarantine.collect()}

    assert article_index.count() == 1
    assert errors[("bad-rows.jsonl.gz", 2)] == "BIGQUERY_SCHEMA:KEYS:missing=Extras;extra="
    assert errors[("bad-rows.jsonl.gz", 3)].startswith("BIGQUERY_SCHEMA:")
    assert errors[("bad-rows.jsonl.gz", 4)] == "BIGQUERY_SCHEMA:NOT_OBJECT"
    corrupt_errors = [value for (archive, _), value in errors.items() if archive == "corrupt.jsonl.gz"]
    assert len(corrupt_errors) == 1
    assert corrupt_errors[0].startswith("BIGQUERY_FILE:")


def test_unknown_input_format_is_rejected(spark):
    with pytest.raises(ValueError, match="UNKNOWN_INPUT_FORMAT"):
        read_input_lines(spark, ["file:///nowhere"], "parquet")


def _jsonable(value):
    if isinstance(value, (list, tuple)):
        return [_jsonable(item) for item in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


@pytest.mark.skipif(
    not (EXPORT_FILE.exists() and all(path.exists() for path in SLOT_ZIPS)),
    reason="local BigQuery export and slot ZIPs are not available",
)
def test_real_slot_export_is_superset_of_zip_gate_and_policy_columns_agree(spark):
    zip_index, zip_quarantine = normalize_gkg(read_archive_lines(spark, [path.as_uri() for path in SLOT_ZIPS]))
    gate = F.col("explicitEconomySignal") | (
        F.arrays_overlap("transmissionChannels", F.array(*[F.lit(item) for item in sorted(WATCH_CHANNELS)]))
        & (F.col("titleKoreaSignal") | F.col("koreanSourceSignal"))
    )
    zip_rows = deduplicate_articles(zip_index).select(*POLICY_COLUMNS, gate.alias("gate")).collect()
    json_index, json_quarantine = normalize_gkg(read_bigquery_detail_lines(spark, [EXPORT_FILE.as_uri()]))
    json_slot = json_index.filter(F.col("observedAt").cast("string") == "2024-12-02 15:00:00")
    json_rows = deduplicate_articles(json_slot).select(*POLICY_COLUMNS).collect()

    zip_by_url = {row["canonicalUrl"]: row.asDict() for row in zip_rows}
    json_by_url = {row["canonicalUrl"]: row.asDict() for row in json_rows}
    gate_urls = {url for url, row in zip_by_url.items() if row["gate"]}
    missing = sorted(gate_urls - set(json_by_url))
    mismatches = []
    for url in sorted(set(zip_by_url) & set(json_by_url)):
        for column in POLICY_COLUMNS:
            if zip_by_url[url][column] != json_by_url[url][column]:
                mismatches.append({
                    "canonicalUrl": url, "column": column,
                    "zip": _jsonable(zip_by_url[url][column]), "jsonl": _jsonable(json_by_url[url][column]),
                })
    summary = {
        "slot": SLOT,
        "zipRows": len(zip_by_url),
        "zipGateRows": len(gate_urls),
        "zipQuarantineRows": zip_quarantine.count(),
        "jsonlRowsWholeExport": json_index.count(),
        "jsonlSlotRows": len(json_by_url),
        "jsonlQuarantineRows": json_quarantine.count(),
        "commonRows": len(set(zip_by_url) & set(json_by_url)),
        "jsonlOnlyRows": len(set(json_by_url) - set(zip_by_url)),
        "missingGateRows": len(missing),
        "missingExamples": missing[:10],
        "mismatchCount": len(mismatches),
        "mismatchExamples": mismatches[:10],
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    report_path = os.environ.get("CLASSET_BQ_SLOT_REPORT")
    if report_path:
        Path(report_path).write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    assert not missing, f"{len(missing)} ZIP gate rows missing from the export; first: {missing[:10]}"
    assert not mismatches, f"{len(mismatches)} policy mismatches; first: {json.dumps(mismatches[:10], ensure_ascii=False)}"
