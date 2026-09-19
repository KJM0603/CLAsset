from datetime import date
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
    BURST_MODE_POPULATION,
    BURST_MODE_RUN_INPUT,
    BURST_MODE_SKIPPED_DETAIL,
    THEME_COUNT_POPULATION_DETAIL,
    check_theme_count_compatibility,
    detect_theme_burst_observations,
    select_burst_current_counts,
    merge_theme_count_baseline,
    normalize_gkg,
    rank_clusters_for_gms,
    read_archive_lines,
    restrict_to_current_dates,
    summarize_theme_count_history,
    with_theme_count_metadata,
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
    clusters = rank_clusters_for_gms(cluster_candidates(candidates))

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
    assert interval["expectedEventChecks"][0]["gmsMatches"] == 1
    assert interval["gmsCandidates"]


_RANK_SCHEMA = (
    "eventDate date, candidateReasonsUnion array<string>, candidateScore int, publisherCount int,"
    " articleCount int, burstEvidence string, observedAt string, canonicalUrl string, storyKey string"
)
_RANK_POLICY = "korea-date-candidate-score-v1"


def test_gms_rank_is_per_date_and_excludes_context_only_rows(spark):
    rows = [
        (date(2024, 12, 3), ["GLOBAL_TRANSMISSION"], 20, 3, 3, "NOT_CONFIRMED", "2024-12-03T00:00:00Z", "https://example.com/b", "story-b"),
        (date(2024, 12, 3), ["GLOBAL_TRANSMISSION"], 20, 3, 3, "NOT_CONFIRMED", "2024-12-03T00:00:00Z", "https://example.com/a", "story-a"),
        (date(2024, 12, 3), ["CONTEXT_WATCH"], 99, 9, 9, "CONFIRMED", "2024-12-03T00:00:00Z", "https://example.com/context", "story-context"),
        (date(2024, 12, 4), ["DIRECT_KOREA"], 5, 1, 1, "NOT_EVALUATED", "2024-12-04T00:00:00Z", "https://example.com/c", "story-c"),
    ]
    frame = spark.createDataFrame(rows, _RANK_SCHEMA)

    ranked = rank_clusters_for_gms(frame)
    actual = {
        row.storyKey: (row.sparkRank, row.rankingPolicyVersion)
        for row in ranked.select("storyKey", "sparkRank", "rankingPolicyVersion").collect()
    }
    assert actual["story-a"] == (1, _RANK_POLICY)
    assert actual["story-b"] == (2, _RANK_POLICY)
    assert actual["story-c"] == (1, _RANK_POLICY)
    assert actual["story-context"] == (None, _RANK_POLICY)


def test_gms_rank_puts_korea_coverage_ahead_of_a_high_scoring_single_publisher(spark):
    """The 2024-12-03 regression: a keyword-stacked single article outranked a
    story eleven publishers covered, so the day's real event never reached GMS."""
    rows = [
        (date(2024, 12, 3), ["GLOBAL_TRANSMISSION"], 43, 1, 1, "NOT_EVALUATED", "2024-12-03T01:00:00Z", "https://example.com/chip", "story-chip"),
        (date(2024, 12, 3), ["DIRECT_KOREA", "GLOBAL_TRANSMISSION"], 19, 11, 15, "NOT_EVALUATED", "2024-12-03T13:30:00Z", "https://example.com/martial-law", "story-martial-law"),
        (date(2024, 12, 3), ["GLOBAL_TRANSMISSION"], 15, 36, 36, "NOT_EVALUATED", "2024-12-03T02:00:00Z", "https://example.com/fed", "story-fed"),
    ]
    ranked = rank_clusters_for_gms(spark.createDataFrame(rows, _RANK_SCHEMA))
    actual = {row.storyKey: row.sparkRank for row in ranked.select("storyKey", "sparkRank").collect()}

    # Korea relevance first, then publisher coverage, then candidateScore.
    assert actual["story-martial-law"] == 1
    assert actual["story-fed"] == 2
    assert actual["story-chip"] == 3


def test_interval_report_ranks_unranked_driver_clusters_and_applies_story_cap(spark):
    schema = (
        "eventDate date, observedAt string, title string, domain string, url string, canonicalUrl string, "
        "themes array<string>, stream string, koreaScope string, candidateReasons array<string>, "
        "candidateReasonsUnion array<string>, transmissionChannels array<string>, "
        "transmissionChannelsUnion array<string>, burstThemes array<string>, burstThemesUnion array<string>, "
        "burstEvidence string, "
        "candidateScore int, representativeScore int, articleCount int, publisherCount int, storyKey string, "
        "clusterTitles array<string>"
    )
    rows = [
        (date(2024, 12, 3), "2024-12-03T00:00:00Z", "target event", "a.example", "https://a.example/1", "https://a.example/1", [], "ENGLISH", "GLOBAL", ["GLOBAL_TRANSMISSION"], ["GLOBAL_TRANSMISSION"], [], [], [], [], "NOT_EVALUATED", 20, 20, 5, 3, "story-a", ["target event"]),
        (date(2024, 12, 3), "2024-12-03T00:01:00Z", "other event", "b.example", "https://b.example/1", "https://b.example/1", [], "ENGLISH", "GLOBAL", ["GLOBAL_TRANSMISSION"], ["GLOBAL_TRANSMISSION"], [], [], [], [], "NOT_EVALUATED", 10, 10, 5, 3, "story-b", ["other event"]),
        (date(2024, 12, 4), "2024-12-04T00:00:00Z", "next day", "c.example", "https://c.example/1", "https://c.example/1", [], "ENGLISH", "GLOBAL", ["GLOBAL_TRANSMISSION"], ["GLOBAL_TRANSMISSION"], [], [], [], [], "NOT_EVALUATED", 30, 30, 5, 3, "story-c", ["next day"]),
    ]
    clusters = spark.createDataFrame(rows, schema)
    article_index = spark.createDataFrame(
        [(date(2024, 12, 3),), (date(2024, 12, 4),)], "eventDate date"
    )
    report = build_interval_report(
        article_index,
        clusters,
        clusters,
        [{
            "id": "target",
            "start": "2024-12-03",
            "end": "2024-12-04",
            "expectedEvents": [{"id": "target", "terms": ["target event"], "minMatches": 1}],
        }],
        gms_per_day_cap=2,
        gms_story_cap=1,
    )
    interval = report["intervals"][0]
    assert len(interval["gmsCandidates"]) == 1
    assert interval["gmsCandidates"][0]["storyKey"] == "story-a"
    assert interval["expectedEventChecks"][0]["gmsStatus"] == "PASS"


def test_domain_boundary_policy_diff_and_trust_scores(spark, tmp_path: Path):
    from classet_spark.candidate_policy import KOREAN_SOURCE_DOMAINS, TRUSTED_DOMAINS, domain_matches

    domains = sorted({
        variant
        for domain in (*KOREAN_SOURCE_DOMAINS, *TRUSTED_DOMAINS)
        for variant in (domain, "NEWS." + domain.upper(), "lookalike" + domain, domain + ".example")
    } | {"senate.com", "notreuters.com", ""})
    archive = tmp_path / "domain-boundary.gkg.csv.zip"
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("domain-boundary.gkg.csv", "\n".join(
            gkg_row("20241203000000", domain, f"https://example.com/{i}", "Outbreak update")
            for i, domain in enumerate(domains)
        ) + "\n")
    articles, quarantine = normalize_gkg(read_archive_lines(spark, [archive.as_uri()]))
    articles = articles.cache()
    try:
        assert quarantine.count() == 0
        report = build_policy_diff_report(articles, [archive.as_uri()])
        assert report["mismatchCount"] == 0, report
        for row in articles.select("domain", "koreaScope", "isTrustedDomain").collect():
            assert row.isTrustedDomain == domain_matches(row.domain, TRUSTED_DOMAINS)
            assert (row.koreaScope == "KOREAN_SOURCE") == domain_matches(row.domain, KOREAN_SOURCE_DOMAINS)
    finally:
        articles.unpersist()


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


def _theme_counts(spark, rows, *, versioned=True):
    frame = spark.createDataFrame(rows, THEME_COUNT_SCHEMA)
    return with_theme_count_metadata(frame) if versioned else frame


HISTORY_DAYS = [f"2024-11-{day:02d}" for day in range(20, 30)] + ["2024-12-01", "2024-12-02"]


def test_stored_theme_counts_supply_burst_history_for_a_bounded_run(spark):
    """A one-day run evaluates its own dates against stored daily_theme_counts history."""
    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    stored = _theme_counts(
        spark,
        _theme_rows(HISTORY_DAYS, unique_urls=1, publishers=1)
        # Same date as the current run: must be dropped, the current run is authoritative.
        + _theme_rows(["2024-12-03"], unique_urls=99, publishers=9)
        # Older than the 28-day window: kept in the union but ignored by the baseline join.
        + _theme_rows(["2024-01-01"], unique_urls=50, publishers=5),
    )

    merged = merge_theme_count_baseline(current, stored)
    summary = summarize_theme_count_history(merged, current)
    observations = detect_theme_burst_observations(merged, 28, 7, current_dates=current)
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


def test_overlapping_stored_runs_do_not_weight_the_baseline(spark):
    """Two stored runs covering the same days collapse to one row per key.

    Without this the median/MAD would see every overlapping day twice, so the
    same data could flip the burst decision depending on how many runs were
    passed in.
    """
    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=4, publishers=3))
    history = _theme_rows(HISTORY_DAYS[:-1], unique_urls=1, publishers=1) + _theme_rows(["2024-12-02"], unique_urls=7, publishers=4)
    once = _theme_counts(spark, history)
    twice = _theme_counts(spark, history + history)

    merged_once = merge_theme_count_baseline(current, once)
    merged_twice = merge_theme_count_baseline(current, twice)
    single = restrict_to_current_dates(detect_theme_burst_observations(merged_once, 28, 7), current).first()
    duplicated = restrict_to_current_dates(detect_theme_burst_observations(merged_twice, 28, 7), current).first()

    assert merged_twice.count() == merged_once.count() == 13
    assert (duplicated.baselineDays, duplicated.baselineMedian, duplicated.baselineMad, duplicated.isBurst) == (
        single.baselineDays, single.baselineMedian, single.baselineMad, single.isBurst,
    )
    assert single.baselineDays == 12 and single.isBurst is True


def test_conflicting_stored_counts_for_the_same_key_are_rejected(spark):
    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    stored = _theme_counts(spark, _theme_rows(["2024-12-01"], unique_urls=1, publishers=1) + _theme_rows(["2024-12-01"], unique_urls=5, publishers=2))

    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_CONFLICT"):
        merge_theme_count_baseline(current, stored).count()


def test_stored_theme_counts_with_missing_columns_are_rejected(spark):
    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    stored = spark.createDataFrame([("2024-12-01", "english")], "eventDate string, stream string")

    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_SCHEMA_INVALID"):
        merge_theme_count_baseline(current, stored)


def test_stored_theme_counts_without_provenance_need_an_explicit_override(spark):
    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    legacy = _theme_counts(spark, _theme_rows(["2024-12-01"], unique_urls=1, publishers=1), versioned=False)

    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_UNVERSIONED"):
        merge_theme_count_baseline(current, legacy)
    assert check_theme_count_compatibility(legacy, allow_unversioned=True)["status"] == "UNVERSIONED_ALLOWED"
    assert merge_theme_count_baseline(current, legacy, allow_unversioned=True).count() == 2


def test_stored_theme_counts_built_under_other_rules_are_rejected(spark):
    from pyspark.sql import functions as F

    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    base = _theme_counts(spark, _theme_rows(["2024-12-01"], unique_urls=1, publishers=1))
    other_rules = base.withColumn("parserVersion", F.lit("gkg-v2.1-parser-v3-unicode-url"))
    candidates_only = base.withColumn("population", F.lit("CANDIDATES_ONLY"))
    old_domain_rules = base.drop("scopeRuleVersion").withColumn("filterRuleVersion", F.lit("three-net-v5.2-policy-regime"))

    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_INCOMPATIBLE:parserVersion"):
        merge_theme_count_baseline(current, other_rules)
    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_INCOMPATIBLE:population"):
        merge_theme_count_baseline(current, candidates_only)
    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_INCOMPATIBLE:filterRuleVersion"):
        merge_theme_count_baseline(current, old_domain_rules)


def test_split_scope_version_ignores_candidate_rule_alias_changes(spark):
    from pyspark.sql import functions as F

    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    stored = _theme_counts(spark, _theme_rows(["2024-12-01"], unique_urls=1, publishers=1))
    candidate_rule_only = stored.withColumn("filterRuleVersion", F.lit("candidate-score-v2"))

    assert merge_theme_count_baseline(current, candidate_rule_only).count() == 2


def test_build_daily_tables_stamps_theme_count_provenance(spark, tmp_path: Path):
    archive = tmp_path / "20241203000000.gkg.csv.zip"
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("20241203000000.gkg.csv", gkg_row("20241203000000", "reuters.com", "https://reuters.com/a", "Korea stocks fall", themes="ECON_STOCKMARKET,1") + "\n")
    article_index, _ = normalize_gkg(read_archive_lines(spark, [archive.as_uri()]))
    _, daily_themes, _ = build_daily_tables(deduplicate_articles(article_index))

    assert daily_themes.select("aggregationVersion", "parserVersion", "scopeRuleVersion", "filterRuleVersion", "population").distinct().collect()[0].asDict() == {
        "aggregationVersion": "daily-theme-counts-v1",
        "parserVersion": "gkg-v2.1-parser-v4-title-fallback",
        "scopeRuleVersion": "korea-scope-v5.3-domain-boundary",
        "filterRuleVersion": "three-net-v5.3-domain-boundary",
        "population": "DEDUP_ARTICLES_BEFORE_FILTER",
    }


def test_detail_export_counts_are_stamped_and_refused_as_baseline(spark):
    """Counts built from a prefiltered export must never enter a population baseline."""
    current = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    detail = with_theme_count_metadata(
        spark.createDataFrame(_theme_rows(["2024-12-01"], unique_urls=1, publishers=1), THEME_COUNT_SCHEMA),
        population=THEME_COUNT_POPULATION_DETAIL,
    )

    assert detail.select("population").first()[0] == "DETAIL_EXPORT_ROWS"
    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_INCOMPATIBLE:population"):
        merge_theme_count_baseline(current, detail)
    with pytest.raises(ValueError, match="BASELINE_THEME_COUNTS_INCOMPATIBLE:population"):
        select_burst_current_counts("bigquery-jsonl", current, detail)


def test_burst_current_counts_follow_input_format(spark):
    run_counts = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=8, publishers=3))
    population = _theme_counts(spark, _theme_rows(["2024-12-03"], unique_urls=80, publishers=30))

    assert select_burst_current_counts("gdelt-zip", run_counts, None) == (run_counts, BURST_MODE_RUN_INPUT)
    assert select_burst_current_counts("bigquery-jsonl", run_counts, None) == (None, BURST_MODE_SKIPPED_DETAIL)
    assert select_burst_current_counts("bigquery-jsonl", run_counts, population) == (population, BURST_MODE_POPULATION)
    assert select_burst_current_counts("gdelt-zip", run_counts, population) == (population, BURST_MODE_POPULATION)


def test_build_daily_tables_can_stamp_detail_population(spark, tmp_path: Path):
    archive = tmp_path / "20241203000000.gkg.csv.zip"
    with ZipFile(archive, "w", ZIP_DEFLATED) as bundle:
        bundle.writestr("20241203000000.gkg.csv", gkg_row("20241203000000", "reuters.com", "https://reuters.com/a", "Korea stocks fall", themes="ECON_STOCKMARKET,1") + "\n")
    article_index, _ = normalize_gkg(read_archive_lines(spark, [archive.as_uri()]))
    _, detail_themes, _ = build_daily_tables(deduplicate_articles(article_index), population=THEME_COUNT_POPULATION_DETAIL)

    assert detail_themes.select("population").distinct().collect()[0][0] == "DETAIL_EXPORT_ROWS"
