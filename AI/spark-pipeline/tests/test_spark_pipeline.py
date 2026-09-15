from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pytest

pyspark = pytest.importorskip("pyspark")
from pyspark.sql import SparkSession

from classet_spark.jobs.parse_filter import (
    build_candidates,
    build_daily_tables,
    cluster_candidates,
    deduplicate_articles,
    detect_theme_bursts,
    detect_theme_burst_observations,
    merge_theme_count_baseline,
    normalize_gkg,
    read_archive_lines,
    restrict_to_current_dates,
    summarize_theme_count_history,
)
from classet_spark.verify.interval_quality import build_interval_report
from classet_spark.verify.policy_diff import build_policy_diff_report


def gkg_row(timestamp: str, domain: str, url: str, title: str, *, themes: str = "", locations: str = "", translation: str = "") -> str:
    fields = [""] * 27
    fields[0] = f"{timestamp}-1"
    fields[1] = timestamp
    fields[2] = "1"
    fields[3] = domain
    fields[4] = url
    fields[8] = themes
    fields[10] = locations
    fields[15] = "-2.5,0,0,0,0,0,0"
    fields[25] = translation
    fields[26] = f"<PAGE_TITLE>{title}</PAGE_TITLE>"
    return "\t".join(fields)


def test_historical_gkg_without_page_title_uses_url_slug(spark, tmp_path: Path):
    archive = tmp_path / "20170424150000.gkg.csv.zip"
    row = gkg_row(
        "20170424150000",
        "reuters.com",
        "https://reuters.com/article/us-southkorea-stocks-close-idUSKBN1AR1AA",
        "",
        themes="ECON_STOCKMARKET,1",
    )
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("20170424150000.gkg.csv", row + "\n")

    article_index, quarantine = normalize_gkg(read_archive_lines(spark, [archive.as_uri()]))
    normalized = article_index.select("title").first()

    assert quarantine.count() == 0
    assert normalized.title == "Us southkorea stocks close"


def test_gkg_event_date_uses_kst_boundaries(spark, tmp_path: Path):
    """A KST day starts at 15:00 UTC on the previous GDELT calendar day."""
    archive = tmp_path / "kst-boundaries.gkg.csv.zip"
    boundaries = {
        "20241202145959": "2024-12-02",
        "20241202150000": "2024-12-03",
        "20241203145959": "2024-12-03",
        "20241203150000": "2024-12-04",
    }
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr(
            "kst-boundaries.gkg.csv",
            "\n".join(
                gkg_row(
                    timestamp,
                    "boundary.example",
                    f"https://boundary.example/{timestamp}",
                    "Boundary article",
                )
                for timestamp in boundaries
            ) + "\n",
        )

    article_index, quarantine = normalize_gkg(read_archive_lines(spark, [archive.as_uri()]))

    assert quarantine.count() == 0
    actual = {
        row.url.rsplit("/", 1)[-1]: row.eventDate.isoformat()
        for row in article_index.select("url", "eventDate").collect()
    }
    assert actual == boundaries


@pytest.fixture(scope="module")
def spark():
    session = SparkSession.builder.master("local[2]").appName("classet-spark-tests").config("spark.ui.enabled", "false").getOrCreate()
    session.sparkContext.setLogLevel("ERROR")
    yield session
    session.stop()


def test_end_to_end_fixture_and_interval_checks(spark, tmp_path: Path):
    archive = tmp_path / "20241203000000.gkg.csv.zip"
    rows = [
        gkg_row(
            "20241203000000", "reuters.com", "https://reuters.com/korea-markets?utm_source=test",
            "South Korea stocks and won fall after martial law declaration",
            themes="ECON_STOCKMARKET,1;POLITICAL_TURMOIL,2",
            locations="1#Seoul, South Korea#KS#KS11#37.5#127.0#-",
        ),
        gkg_row(
            "20241203001500", "example.com", "https://example.com/iran-oil",
            "Iran war threatens crude oil price and global shipping",
            themes="ECON_ENERGY,1;ARMEDCONFLICT,3",
        ),
        gkg_row(
            "20241203003000", "sports.example", "https://sports.example/game",
            "Local football club wins championship",
        ),
        "too\tfew\tfields",
    ]
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("20241203000000.gkg.csv", "\n".join(rows) + "\n")

    lines = read_archive_lines(spark, [archive.as_uri()])
    article_index, quarantine = normalize_gkg(lines)
    diff = build_policy_diff_report(article_index, [archive.as_uri()])
    article_index = deduplicate_articles(article_index)
    _, daily_themes, _ = build_daily_tables(article_index)
    bursts = detect_theme_bursts(daily_themes)
    candidates = build_candidates(article_index, bursts)
    clusters = cluster_candidates(candidates)

    assert lines.filter("rowNumber > 0").count() == 4
    assert quarantine.count() == 1
    assert diff["status"] == "PASS"
    assert diff["mismatchCount"] == 0
    assert article_index.count() == 3
    assert candidates.count() == 2
    reasons = {row.url: set(row.candidateReasons) for row in candidates.select("url", "candidateReasons").collect()}
    assert "DIRECT_KOREA" in reasons["https://reuters.com/korea-markets?utm_source=test"]
    assert "CONTEXT_WATCH" in reasons["https://example.com/iran-oil"]

    report = build_interval_report(
        article_index,
        candidates,
        clusters,
        [{
            "id": "martial-law",
            "label": "martial law",
            "start": "2024-12-03",
            "end": "2024-12-03",
            "expectedEvents": [{"id": "event", "terms": ["martial law"], "minMatches": 1}],
        }],
    )
    interval = report["intervals"][0]
    assert interval["status"] == "PASS"
    assert interval["candidateCount"] == 2
    assert interval["expectedEventChecks"][0]["matches"] == 1


def test_spark_normalization_matches_reference_for_html_url_and_themes(spark, tmp_path: Path):
    archive = tmp_path / "20241203150000.translation.gkg.csv.zip"
    rows = [
        gkg_row(
            "20241203150000",
            "yonhapnews.co.kr",
            "HTTPS://YONHAPNEWS.CO.KR//market/?utm_source=test&b=2#top",
            "&#44228;&#50628; 이후 stock market 변동",
            themes="ECON_STOCKMARKET,1",
            translation="srclc:kor;eng:google",
        ),
        gkg_row(
            "20241203151500",
            "example.com",
            "https://example.com/entertainment",
            "Celebrity appears at a television awards ceremony",
            themes="TAX_ECON_PRICE,1",
            locations="1#Seoul#KS#KS11#37.5#127.0#-",
        ),
    ]
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("20241203150000.translation.gkg.csv", "\n".join(rows) + "\n")

    lines = read_archive_lines(spark, [archive.as_uri()])
    article_index, quarantine = normalize_gkg(lines)
    candidates = build_candidates(article_index, spark.createDataFrame([], "eventDate date, stream string, koreaScope string, theme string"))

    assert quarantine.count() == 0
    normalized = {row.domain: row for row in article_index.select("domain", "title", "canonicalUrl").collect()}
    assert normalized["yonhapnews.co.kr"].title == "계엄 이후 stock market 변동"
    assert normalized["yonhapnews.co.kr"].canonicalUrl == "https://yonhapnews.co.kr/market?b=2"
    assert {row.domain for row in candidates.select("domain").collect()} == {"yonhapnews.co.kr"}


def test_daily_geo_counts_ignores_blank_and_malformed_locations(spark, tmp_path: Path):
    """Missing GKG locations are normal input, not an ANSI-mode job failure."""
    archive = tmp_path / "locations.gkg.csv.zip"
    rows = [
        gkg_row(
            "20241203000000",
            "valid-location.example",
            "https://valid-location.example/article",
            "Valid location",
            locations="1#Seoul, South Korea#KS#KS11#37.5#127.0#-",
        ),
        gkg_row(
            "20241203001500",
            "blank-location.example",
            "https://blank-location.example/article",
            "Blank location",
        ),
        gkg_row(
            "20241203003000",
            "too-short-location.example",
            "https://too-short-location.example/article",
            "Too short location",
            locations="not#enough",
        ),
    ]
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("locations.gkg.csv", "\n".join(rows) + "\n")

    article_index, quarantine = normalize_gkg(read_archive_lines(spark, [archive.as_uri()]))
    _, _, geo_counts = build_daily_tables(article_index)

    assert quarantine.count() == 0
    assert [tuple(row) for row in geo_counts.select("geoCountry", "uniqueUrlCount").collect()] == [("KS", 1)]


def test_burst_only_promotes_bounded_global_market_candidate(spark, tmp_path: Path):
    archive = tmp_path / "20241129000000.gkg.csv.zip"
    rows = [
        gkg_row(
            "20241129000000",
            "global.example",
            "https://global.example/market",
            "Stock market today: Global shares mostly lower",
            themes="ECON_INFLATION,1",
        ),
        gkg_row(
            "20241129001500",
            "local.example",
            "https://local.example/market",
            "Local stock market bulletin",
            themes="ECON_INFLATION,1",
        ),
    ]
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("20241129150000.gkg.csv", "\n".join(rows) + "\n")

    lines = read_archive_lines(spark, [archive.as_uri()])
    article_index, _ = normalize_gkg(lines)
    bursts = spark.createDataFrame(
        [("2024-11-29", "ENGLISH", "GLOBAL", "ECON_INFLATION")],
        "eventDate string, stream string, koreaScope string, theme string",
    ).withColumn("eventDate", pyspark.sql.functions.to_date("eventDate"))
    candidates = build_candidates(article_index, bursts)

    rows = candidates.select("domain", "candidateReasons").collect()
    assert [(row.domain, row.candidateReasons) for row in rows] == [
        ("global.example", ["BURST_THEME"]),
    ]


THEME_COUNT_SCHEMA = "eventDate date, stream string, theme string, koreaScope string, uniqueUrlCount long, publisherCount long, avgTone double"


def _theme_rows(dates, *, unique_urls, publishers, theme="ECON_STOCKMARKET"):
    from datetime import date as _date

    return [(_date.fromisoformat(day), "english", theme, "DIRECT", unique_urls, publishers, -1.0) for day in dates]


def test_stored_theme_counts_supply_burst_history_for_a_bounded_run(spark):
    """A one-day run evaluates its own dates against stored daily_theme_counts history."""
    current = spark.createDataFrame(_theme_rows(["2024-12-03"], unique_urls=8, publishers=3), THEME_COUNT_SCHEMA)
    history_days = [f"2024-11-{day:02d}" for day in range(20, 30)] + ["2024-12-01", "2024-12-02"]
    stored = spark.createDataFrame(
        _theme_rows(history_days, unique_urls=1, publishers=1)
        # Same date as the current run: must be dropped, the current run is authoritative.
        + _theme_rows(["2024-12-03"], unique_urls=99, publishers=9)
        # Older than the 28-day window: kept in the union but ignored by the baseline join.
        + _theme_rows(["2024-01-01"], unique_urls=50, publishers=5),
        THEME_COUNT_SCHEMA,
    )

    merged = merge_theme_count_baseline(current, stored)
    summary = summarize_theme_count_history(merged, current)
    observations = restrict_to_current_dates(detect_theme_burst_observations(merged, 28, 7), current)
    row = observations.filter("theme = 'ECON_STOCKMARKET'").first()

    assert merged.filter("eventDate = date'2024-12-03'").count() == 1
    assert merged.filter("eventDate = date'2024-12-03'").first().uniqueUrlCount == 8
    assert summary == {"historyRowCount": 13, "historyDayCount": 13, "historyMinDate": "2024-01-01", "historyMaxDate": "2024-12-02"}
    assert observations.count() == 1
    assert row.eventDate.isoformat() == "2024-12-03"
    assert row.baselineDays == 12
    assert row.baselineAdequacy == "ADEQUATE"
    assert row.isBurst is True

    without_history = detect_theme_burst_observations(current, 28, 7).first()
    assert without_history.baselineDays == 0
    assert without_history.baselineAdequacy == "INSUFFICIENT"
    assert without_history.isBurst is False


def test_stored_theme_counts_with_missing_columns_are_rejected(spark):
    current = spark.createDataFrame(_theme_rows(["2024-12-03"], unique_urls=8, publishers=3), THEME_COUNT_SCHEMA)
    stored = spark.createDataFrame([("2024-12-01", "english")], "eventDate string, stream string")

    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_SCHEMA_INVALID"):
        merge_theme_count_baseline(current, stored)
