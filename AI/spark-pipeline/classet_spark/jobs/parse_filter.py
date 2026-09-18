"""Spark transformations for GDELT GKG normalization and three-net filtering."""

from __future__ import annotations

from dataclasses import dataclass
from html import unescape
import re
from unicodedata import normalize

from pyspark.sql import DataFrame, Window
from pyspark.sql import functions as F
from pyspark.sql import types as T

from classet_spark import (
    CANDIDATE_RULE_VERSION,
    CLUSTER_VERSION,
    FILTER_RULE_VERSION,
    PARSER_VERSION,
    RANKING_POLICY_VERSION,
    SCOPE_RULE_VERSION,
)
from classet_spark.archive_reader import unzip_partition
from classet_spark.candidate_policy import (
    ECONOMY_TERMS,
    ECONOMY_THEME_EXACT,
    ECONOMY_THEME_PREFIXES,
    GLOBAL_IMPACT_TERMS,
    KOREAN_SOURCE_DOMAINS,
    KOREA_TERMS,
    NON_EVENT_TITLE_TERMS,
    RETROSPECTIVE_TERMS,
    TRACKING_PARAMETERS,
    TRANSMISSION_TERMS,
    TRUSTED_DOMAINS,
    WATCH_CHANNELS,
    title_from_url,
)


LINE_SCHEMA = T.StructType([
    T.StructField("sourcePath", T.StringType(), False),
    T.StructField("sourceArchive", T.StringType(), False),
    T.StructField("sourceChecksum", T.StringType(), False),
    T.StructField("rowNumber", T.LongType(), False),
    T.StructField("rawLine", T.StringType(), False),
    T.StructField("archiveError", T.StringType(), False),
])


def _regex(values: tuple[str, ...] | list[str]) -> str:
    terms = [re.escape(item.strip()).replace(r"\ ", r"\s+") for item in values]
    return "(?i)(?<![0-9a-z])(?:" + "|".join(terms) + ")(?![0-9a-z])"


def _empty_strings() -> F.Column:
    return F.from_json(F.lit("[]"), T.ArrayType(T.StringType()))


@F.udf(returnType=T.StringType())
def _html_unescape(value):
    return normalize("NFKC", unescape(value or ""))


@F.udf(returnType=T.StringType())
def _url_slug_title(value):
    return title_from_url(value or "")


def _canonical_url(value: F.Column) -> F.Column:
    """SQL-native counterpart of candidate_policy.canonicalize_url."""
    stripped = F.trim(value)
    pattern = r"(?i)^([a-z][a-z0-9+.-]*)://([^/?#]+)([^?#]*)(?:\?([^#]*))?(?:#.*)?$"
    scheme = F.lower(F.regexp_extract(stripped, pattern, 1))
    authority = F.lower(F.regexp_extract(stripped, pattern, 2))
    raw_path = F.regexp_extract(stripped, pattern, 3)
    trimmed_path = F.regexp_replace(F.regexp_replace(raw_path, r"/{2,}", "/"), r"/+$", "")
    path = F.when(F.length(trimmed_path) == 0, F.lit("/")).otherwise(trimmed_path)
    raw_query = F.regexp_extract(stripped, pattern, 4)
    query_items = F.filter(
        F.split(raw_query, "&"),
        lambda item: (F.length(item) > 0)
        & ~F.lower(F.substring_index(item, "=", 1)).isin(*sorted(TRACKING_PARAMETERS)),
    )
    query = F.concat_ws("&", F.sort_array(query_items))
    return F.concat(
        scheme,
        F.lit("://"),
        authority,
        path,
        F.when(F.length(query) > 0, F.concat(F.lit("?"), query)).otherwise(F.lit("")),
    )


def _is_economy_theme(value: F.Column) -> F.Column:
    upper = F.upper(value)
    prefix_match = F.lit(False)
    for prefix in ECONOMY_THEME_PREFIXES:
        prefix_match = prefix_match | upper.startswith(prefix)
    return upper.isin(*ECONOMY_THEME_EXACT) | prefix_match


def read_archive_lines(spark, input_paths: list[str]) -> DataFrame:
    binary = spark.read.format("binaryFile").load(input_paths).select("path", "content")
    return spark.createDataFrame(binary.rdd.mapPartitions(unzip_partition), LINE_SCHEMA)


def normalize_gkg(lines: DataFrame) -> tuple[DataFrame, DataFrame]:
    """Split GKG rows with SQL expressions and return valid rows plus quarantine."""
    staged = (
        lines
        .withColumn("fields", F.split("rawLine", "\\t", -1))
        .withColumn("fieldCount", F.size("fields"))
        .withColumn("seenAtRaw", F.when(F.col("fieldCount") >= 2, F.col("fields").getItem(1)))
        .withColumn("domain", F.lower(F.when(F.col("fieldCount") >= 4, F.col("fields").getItem(3))))
        .withColumn("url", F.when(F.col("fieldCount") >= 5, F.col("fields").getItem(4)))
        # GDELT's DATE value is UTC.  Keep it as a timestamp without a session
        # timezone, then derive every date-partitioned artifact in the
        # product's KST day.  This must not depend on the JVM/session timezone.
        .withColumn(
            "observedAt",
            F.to_timestamp_ntz(F.substring("seenAtRaw", 1, 14), F.lit("yyyyMMddHHmmss")),
        )
        .withColumn(
            "eventDate",
            F.to_date(F.convert_timezone(F.lit("UTC"), F.lit("Asia/Seoul"), F.col("observedAt"))),
        )
        .withColumn(
            "parseError",
            F.when(F.length("archiveError") > 0, F.col("archiveError"))
            .when(F.col("fieldCount") < 27, F.concat(F.lit("FIELD_COUNT:"), F.col("fieldCount")))
            .when(F.col("eventDate").isNull(), F.lit("INVALID_DATE"))
            .when(~F.lower(F.coalesce("url", F.lit(""))).rlike(r"^https?://"), F.lit("INVALID_URL"))
            .otherwise(F.lit("")),
        )
    )
    quarantine = staged.filter(F.length("parseError") > 0).select(
        "sourcePath", "sourceArchive", "sourceChecksum", "rowNumber",
        "fieldCount", "parseError", "rawLine",
    )

    valid = staged.filter(F.length("parseError") == 0)
    raw_themes = F.when(F.length(F.col("fields").getItem(8)) > 0, F.col("fields").getItem(8)).otherwise(F.col("fields").getItem(7))
    themes = F.array_distinct(F.filter(
        F.transform(F.split(raw_themes, ";"), lambda item: F.trim(F.split(item, ",").getItem(0))),
        lambda item: F.length(item) > 0,
    ))
    v2_locations = F.coalesce(F.col("fields").getItem(10), F.lit(""))
    translation_info = F.coalesce(F.col("fields").getItem(25), F.lit(""))
    extras = F.coalesce(F.col("fields").getItem(26), F.lit(""))
    stream = F.when(F.lower("sourceArchive").contains(".translation."), F.lit("TRANSLINGUAL")).otherwise(F.lit("ENGLISH"))
    extracted_language = F.lower(F.regexp_extract(translation_info, r"(?i)(?:^|;)srclc:([a-z]{3})(?:;|$)", 1))
    page_title = F.trim(F.regexp_replace(F.regexp_replace(
        _html_unescape(F.regexp_extract(extras, r"(?is)<PAGE_TITLE>(.*?)</PAGE_TITLE>", 1)),
        r"<[^>]+>", "",
    ), r"[\s\p{Z}]+", " "))
    title = F.when(F.length(page_title) > 0, page_title).otherwise(_url_slug_title(F.col("url")))
    canonical_url = _canonical_url(F.col("url"))

    normalized = (
        valid
        .withColumn("stream", stream)
        .withColumn("sourceLanguage", F.when(F.length(extracted_language) > 0, extracted_language).when(stream == "ENGLISH", F.lit("eng")).otherwise(F.lit("unknown")))
        .withColumn("title", title)
        .withColumn("canonicalUrl", canonical_url)
        .withColumn("articleKey", F.sha2("canonicalUrl", 256))
        .withColumn("themes", themes)
        .withColumn("v2Locations", v2_locations)
        .withColumn("translationInfo", translation_info)
        .withColumn("persons", F.coalesce(F.col("fields").getItem(12), F.lit("")))
        .withColumn("organizations", F.coalesce(F.col("fields").getItem(14), F.lit("")))
        .withColumn("tone", F.split(F.col("fields").getItem(15), ",").getItem(0).cast("double"))
        .drop("fields", "rawLine", "archiveError", "parseError", "fieldCount")
    )
    normalized = add_policy_columns(normalized)
    return normalized, quarantine


def _domain_matches(value: F.Column, domains: tuple[str, ...]) -> F.Column:
    """SQL-native exact/subdomain match, aligned with candidate_policy."""
    domain = F.lower(F.coalesce(value, F.lit("")))
    matched = F.lit(False)
    for item in domains:
        matched = matched | (domain == item) | domain.endswith("." + item)
    return matched


def add_policy_columns(frame: DataFrame) -> DataFrame:
    semantic_text = F.lower(F.when(F.length(F.trim("title")) > 0, F.col("title")).otherwise(F.col("url")))
    direct_geo = F.col("v2Locations").rlike(r"(?i)#(?:KS|KN)#")
    korean_source_domain = _domain_matches(F.col("domain"), KOREAN_SOURCE_DOMAINS)
    korean_language = F.col("translationInfo").rlike(r"(?i)(?:^|;)srclc:kor(?:;|$)")
    scope = (
        F.when(direct_geo, F.lit("DIRECT_GEO"))
        .when(korean_language | korean_source_domain, F.lit("KOREAN_SOURCE"))
        .otherwise(F.lit("GLOBAL"))
    )
    title_korea = semantic_text.rlike(_regex(KOREA_TERMS))
    hard_negative = semantic_text.rlike(_regex(NON_EVENT_TITLE_TERMS))
    current_event = ~semantic_text.rlike(_regex(RETROSPECTIVE_TERMS))
    explicit_economy = ~hard_negative & semantic_text.rlike(_regex(ECONOMY_TERMS))
    global_impact = semantic_text.rlike(_regex(GLOBAL_IMPACT_TERMS))
    theme_economy = F.exists("themes", lambda theme: _is_economy_theme(theme))
    direct_signal = title_korea | ((korean_language | korean_source_domain) & explicit_economy)

    channel_conditions: list[tuple[str, F.Column]] = [
        (channel, semantic_text.rlike(_regex(terms)))
        for channel, terms in TRANSMISSION_TERMS.items()
    ]
    channels = _empty_strings()
    for channel, condition in channel_conditions:
        channels = F.concat(channels, F.when(condition, F.array(F.lit(channel))).otherwise(_empty_strings()))
    has_channel = F.size(channels) > 0
    has_watch = F.lit(False)
    for channel, condition in channel_conditions:
        if channel in WATCH_CHANNELS:
            has_watch = has_watch | condition

    direct_reason = current_event & ((title_korea & (explicit_economy | has_watch)) | ((korean_language | korean_source_domain) & explicit_economy))
    global_reason = current_event & has_channel & explicit_economy & global_impact
    watch_reason = has_watch & (explicit_economy | title_korea | korean_language | korean_source_domain)
    reasons = F.concat(
        F.when(direct_reason, F.array(F.lit("DIRECT_KOREA"))).otherwise(_empty_strings()),
        F.when(global_reason, F.array(F.lit("GLOBAL_TRANSMISSION"))).otherwise(_empty_strings()),
        F.when(watch_reason, F.array(F.lit("CONTEXT_WATCH"))).otherwise(_empty_strings()),
    )
    trusted = _domain_matches(F.col("domain"), TRUSTED_DOMAINS)
    direct_score = (
        F.when(direct_reason & title_korea & explicit_economy, 20)
        .when(direct_reason & (korean_language | korean_source_domain) & explicit_economy, 16)
        .when(direct_reason, 10)
        .otherwise(0)
    )
    # Freeze this v1 score for deduplication and representative selection.
    # Candidate scoring is intentionally expressed separately below so a
    # sweep cannot change the article body sent to GMS.
    representative_score = (
        direct_score
        + F.when(global_reason, 12).otherwise(0)
        + F.when(watch_reason, 6).otherwise(0)
        + F.least(F.lit(12), F.size(channels) * 3)
        + F.when(trusted, 4).otherwise(0)
    )
    candidate_score = representative_score
    return (
        frame
        .withColumn("koreaScope", scope)
        .withColumn("titleKoreaSignal", title_korea)
        .withColumn("koreanSourceSignal", korean_language | korean_source_domain)
        .withColumn("explicitEconomySignal", explicit_economy)
        .withColumn("themeEconomySignal", theme_economy)
        .withColumn("globalImpactSignal", global_impact)
        .withColumn("hardNegativeSignal", hard_negative)
        .withColumn("currentEventSignal", current_event)
        .withColumn("transmissionChannels", channels)
        .withColumn("candidateReasons", reasons)
        .withColumn("candidateScore", candidate_score.cast("int"))
        .withColumn("representativeScore", representative_score.cast("int"))
        .withColumn("isTrustedDomain", trusted)
        .withColumn("parserVersion", F.lit(PARSER_VERSION))
        .withColumn("filterRuleVersion", F.lit(FILTER_RULE_VERSION))
        .withColumn("scopeRuleVersion", F.lit(SCOPE_RULE_VERSION))
        .withColumn("candidateRuleVersion", F.lit(CANDIDATE_RULE_VERSION))
    )


def deduplicate_articles(article_index: DataFrame) -> DataFrame:
    ordering = Window.partitionBy("articleKey").orderBy(
        F.col("representativeScore").desc(), F.col("observedAt").asc(),
        F.col("sourceArchive").asc(), F.col("rowNumber").asc(),
    )
    return article_index.withColumn("_rank", F.row_number().over(ordering)).filter(F.col("_rank") == 1).drop("_rank")


def build_daily_tables(article_index: DataFrame, *, population: str | None = None) -> tuple[DataFrame, DataFrame, DataFrame]:
    totals = article_index.groupBy("eventDate", "stream", "sourceLanguage").agg(
        F.count("*").alias("articleCount"),
        F.countDistinct("canonicalUrl").alias("uniqueUrlCount"),
        F.countDistinct("domain").alias("publisherCount"),
    )
    article_themes = article_index.select(
        "eventDate", "stream", "koreaScope", "canonicalUrl", "domain", "tone",
        F.explode("themes").alias("theme"),
    ).filter(F.length("theme") > 0)
    themes = with_theme_count_metadata(
        article_themes.groupBy("eventDate", "stream", "theme", "koreaScope").agg(
            F.countDistinct("canonicalUrl").alias("uniqueUrlCount"),
            F.countDistinct("domain").alias("publisherCount"),
            F.avg("tone").alias("avgTone"),
        ),
        population=population or THEME_COUNT_POPULATION,
    )
    geo_codes = F.array_distinct(F.filter(
        F.transform(F.split("v2Locations", ";"), lambda item: F.try_element_at(F.split(item, "#"), F.lit(3))),
        lambda item: F.length(item) > 0,
    ))
    article_geo = article_index.select(
        "eventDate", "stream", "canonicalUrl", "domain", "tone",
        F.explode(geo_codes).alias("geoCountry"),
    )
    geos = article_geo.groupBy("eventDate", "stream", "geoCountry").agg(
        F.countDistinct("canonicalUrl").alias("uniqueUrlCount"),
        F.countDistinct("domain").alias("publisherCount"),
        F.avg("tone").alias("avgTone"),
    )
    return totals, themes, geos


@dataclass(frozen=True)
class BurstThresholds:
    """Tunable burst gates, recorded with every observation row."""

    minimum_publishers: int = 2
    minimum_unique_urls: int = 3
    robust_z: float = 3.0
    zero_mad_delta: int = 3
    version: str | None = None

    @property
    def threshold_version(self) -> str:
        if self.version:
            return self.version
        if (
            self.minimum_publishers == 2
            and self.minimum_unique_urls == 3
            and self.robust_z == 3.0
            and self.zero_mad_delta == 3
        ):
            return "pilot-v1"
        z = str(self.robust_z).replace(".", "p")
        return f"burst-p{self.minimum_publishers}-u{self.minimum_unique_urls}-z{z}-d{self.zero_mad_delta}"


def detect_theme_burst_observations(
    theme_counts: DataFrame, baseline_days: int = 28, minimum_baseline_days: int = 7,
    thresholds: BurstThresholds | None = None, current_dates: DataFrame | None = None,
) -> DataFrame:
    """Evaluate every observed theme/day, including insufficient baselines.

    ``detect_theme_bursts`` remains the compatibility projection of this
    observation table.  Keeping the two outputs separate means a candidate
    can distinguish "not a burst" from "we did not have enough history".
    """
    thresholds = thresholds or BurstThresholds()
    dimensions = ["stream", "theme", "koreaScope"]
    current = theme_counts.select(
        *dimensions,
        F.col("eventDate"),
        F.col("uniqueUrlCount").alias("currentUniqueUrlCount"),
        F.col("publisherCount").alias("currentPublisherCount"),
    ).alias("current")
    if current_dates is not None:
        # A merged baseline may contain months or years of history.  Only the
        # run's dates are eligible as the left side of the burst calculation;
        # all other rows are history candidates.  The previous flow evaluated
        # every historical date and discarded those observations afterwards.
        current = current.join(
            current_dates.select("eventDate").distinct().alias("current_dates"),
            F.col("current.eventDate") == F.col("current_dates.eventDate"),
            "left_semi",
        ).alias("current")
    history = theme_counts.select(
        *dimensions,
        F.col("eventDate").alias("historyDate"),
        F.col("uniqueUrlCount").alias("historyUniqueUrlCount"),
    ).alias("history")
    condition = (
        (F.col("current.stream") == F.col("history.stream"))
        & (F.col("current.theme") == F.col("history.theme"))
        & (F.col("current.koreaScope") == F.col("history.koreaScope"))
        & F.col("history.historyDate").between(
            F.date_sub(F.col("current.eventDate"), baseline_days),
            F.date_sub(F.col("current.eventDate"), 1),
        )
    )
    first = current.join(history, condition, "left").groupBy(
        F.col("current.eventDate").alias("eventDate"),
        *[F.col(f"current.{item}").alias(item) for item in dimensions],
        F.col("current.currentUniqueUrlCount").alias("currentUniqueUrlCount"),
        F.col("current.currentPublisherCount").alias("currentPublisherCount"),
    ).agg(
        F.countDistinct("history.historyDate").alias("baselineDays"),
        F.expr("percentile_approx(historyUniqueUrlCount, 0.5, 1000)").alias("baselineMedian"),
    ).alias("baseline")
    condition2 = (
        (F.col("baseline.stream") == F.col("history.stream"))
        & (F.col("baseline.theme") == F.col("history.theme"))
        & (F.col("baseline.koreaScope") == F.col("history.koreaScope"))
        & F.col("history.historyDate").between(
            F.date_sub(F.col("baseline.eventDate"), baseline_days),
            F.date_sub(F.col("baseline.eventDate"), 1),
        )
    )
    with_mad = first.join(history, condition2, "left").groupBy(
        *[F.col(f"baseline.{item}").alias(item) for item in ["eventDate", *dimensions, "currentUniqueUrlCount", "currentPublisherCount", "baselineDays", "baselineMedian"]]
    ).agg(
        F.expr("percentile_approx(abs(historyUniqueUrlCount - baselineMedian), 0.5, 1000)").alias("baselineMad")
    )
    robust_z = F.when(
        F.col("baselineMad") > 0,
        F.lit(0.6745) * (F.col("currentUniqueUrlCount") - F.col("baselineMedian")) / F.col("baselineMad"),
    )
    burst = (
        (F.col("baselineDays") >= minimum_baseline_days)
        & (F.col("currentPublisherCount") >= thresholds.minimum_publishers)
        & (F.col("currentUniqueUrlCount") >= thresholds.minimum_unique_urls)
        & (
            (robust_z >= thresholds.robust_z)
            | ((F.col("baselineMad") == 0) & (F.col("currentUniqueUrlCount") >= F.col("baselineMedian") + thresholds.zero_mad_delta))
        )
    )
    return (
        with_mad
        .withColumn("baselineDays", F.coalesce("baselineDays", F.lit(0)).cast("int"))
        .withColumn("robustZ", robust_z)
        .withColumn("zeroVarianceBaseline", F.col("baselineMad") == 0)
        .withColumn("baselineAdequacy", F.when(F.col("baselineDays") >= minimum_baseline_days, "ADEQUATE").otherwise("INSUFFICIENT"))
        .withColumn("burstMethod", F.lit("PILOT_ROBUST_BASELINE"))
        .withColumn("thresholdVersion", F.lit(thresholds.threshold_version))
        .withColumn("isBurst", F.coalesce(burst, F.lit(False)))
    )


def detect_theme_bursts(
    theme_counts: DataFrame, baseline_days: int = 28, minimum_baseline_days: int = 7,
    thresholds: BurstThresholds | None = None,
) -> DataFrame:
    """Compatibility projection containing only confirmed burst observations."""
    return detect_theme_burst_observations(theme_counts, baseline_days, minimum_baseline_days, thresholds).filter("isBurst")


THEME_COUNT_COLUMNS = ["eventDate", "stream", "theme", "koreaScope", "uniqueUrlCount", "publisherCount", "avgTone"]
THEME_COUNT_KEY = ["eventDate", "stream", "theme", "koreaScope"]
THEME_COUNT_AGGREGATION_VERSION = "daily-theme-counts-v1"
THEME_COUNT_POPULATION = "DEDUP_ARTICLES_BEFORE_FILTER"
# Counts built from a prefiltered detail export (about 3% of the rows) describe
# the export, not the day's news population; they must never feed a baseline.
THEME_COUNT_POPULATION_DETAIL = "DETAIL_EXPORT_ROWS"
BURST_MODE_RUN_INPUT = "RUN_INPUT_COUNTS"
BURST_MODE_POPULATION = "POPULATION_COUNTS"
BURST_MODE_SKIPPED_DETAIL = "SKIPPED_DETAIL_INPUT"
THEME_COUNT_METADATA_COLUMNS = ["aggregationVersion", "parserVersion", "scopeRuleVersion", "population"]

# Existing daily_theme_counts files predate scopeRuleVersion.  They are safe
# to reuse only when their old combined rule maps to the same scope rule.
LEGACY_SCOPE_RULE_VERSION_MAP = {
    "three-net-v5.3-domain-boundary": "korea-scope-v5.3-domain-boundary",
    "three-net-v5.2-policy-regime": "korea-scope-v5.2-policy-regime",
    "three-net-v5.1-theme-impact": "korea-scope-v5.1-theme-impact",
    "three-net-v4-currency-context": "korea-scope-v4-currency-context",
}


def theme_count_metadata(population: str = THEME_COUNT_POPULATION) -> dict[str, str]:
    """Rules that decide whether two daily_theme_counts tables share a population.

    ``parserVersion`` covers KST event dates, theme parsing and URL
    canonicalisation; ``scopeRuleVersion`` covers ``koreaScope``; the
    aggregation version covers the counting rule itself (unique canonical URLs
    per theme/day over every deduplicated article, before any candidate filter).
    """
    return {
        "aggregationVersion": THEME_COUNT_AGGREGATION_VERSION,
        "parserVersion": PARSER_VERSION,
        "scopeRuleVersion": SCOPE_RULE_VERSION,
        # Deprecated read-through alias for tools that still display the old
        # combined provenance field.
        "filterRuleVersion": FILTER_RULE_VERSION,
        "population": population,
    }


def with_theme_count_metadata(theme_counts: DataFrame, *, population: str = THEME_COUNT_POPULATION) -> DataFrame:
    """Stamp the generation rules onto every row so stored tables stay self-describing."""
    result = theme_counts
    for column, value in theme_count_metadata(population).items():
        result = result.withColumn(column, F.lit(value))
    return result


def load_theme_counts(spark, paths: list[str]) -> DataFrame:
    """Read stored theme counts written as Parquet or as JSON lines (e.g. a BigQuery export)."""
    lowered = [path.lower() for path in paths]
    if all(path.endswith((".jsonl", ".json", ".jsonl.gz", ".json.gz")) for path in lowered):
        frame = spark.read.json(paths)
        return frame.withColumn("eventDate", F.col("eventDate").cast("date")) if "eventDate" in frame.columns else frame
    if any(path.endswith((".jsonl", ".json", ".jsonl.gz", ".json.gz")) for path in lowered):
        raise ValueError("THEME_COUNTS_MIXED_FORMATS")
    return spark.read.parquet(*paths)


def select_burst_current_counts(input_format: str, run_counts: DataFrame, population_counts: DataFrame | None) -> tuple[DataFrame | None, str]:
    """Decide which current-day counts may drive burst detection.

    Full-archive input counts every deduplicated article, so its own counts are
    the population.  A detail export only contains rows that already passed
    the acquisition gate; bursts computed from it would measure the gate, not
    the news day, and the stored counts would poison later baselines.  For
    detail input, bursts run only when separately produced population counts
    are supplied; otherwise burst evaluation is skipped and reported as such.
    """
    if population_counts is not None:
        check_theme_count_compatibility(population_counts)
        return population_counts, BURST_MODE_POPULATION
    if input_format == "bigquery-jsonl":
        return None, BURST_MODE_SKIPPED_DETAIL
    return run_counts, BURST_MODE_RUN_INPUT


def check_theme_count_compatibility(stored: DataFrame, *, allow_unversioned: bool = False) -> dict:
    """Refuse stored counts produced under different rules or without provenance."""
    missing = [column for column in THEME_COUNT_COLUMNS if column not in stored.columns]
    if missing:
        raise ValueError("BASELINE_THEME_COUNTS_SCHEMA_INVALID:" + ",".join(missing))
    has_scope_version = "scopeRuleVersion" in stored.columns
    has_legacy_version = "filterRuleVersion" in stored.columns
    missing_metadata = [column for column in THEME_COUNT_METADATA_COLUMNS if column not in stored.columns and column != "scopeRuleVersion"]
    if not has_scope_version and not has_legacy_version:
        missing_metadata.append("scopeRuleVersion")
    if missing_metadata:
        if not allow_unversioned:
            raise ValueError("BASELINE_THEME_COUNTS_UNVERSIONED:" + ",".join(missing_metadata))
        return {"status": "UNVERSIONED_ALLOWED", "metadata": None}
    selected = [column for column in ("aggregationVersion", "parserVersion", "scopeRuleVersion", "filterRuleVersion", "population") if column in stored.columns]
    observed = [row.asDict() for row in stored.select(*selected).distinct().collect()]
    expected = theme_count_metadata()
    for item in observed:
        mismatched = [column for column in ("aggregationVersion", "parserVersion", "population") if item.get(column) != expected[column]]
        observed_scope = item.get("scopeRuleVersion")
        if observed_scope is None:
            observed_scope = LEGACY_SCOPE_RULE_VERSION_MAP.get(item.get("filterRuleVersion"))
        if observed_scope != expected["scopeRuleVersion"]:
            mismatched.append("scopeRuleVersion" if has_scope_version else "filterRuleVersion")
        # ``filterRuleVersion`` is retained as a deprecated metadata alias.
        # Once a row has the split scope field, candidate-rule changes must
        # not invalidate the population counts.  Consult the legacy alias
        # only for old rows that have no explicit scope version.
        if not has_scope_version and item.get("filterRuleVersion") is not None:
            if LEGACY_SCOPE_RULE_VERSION_MAP.get(item["filterRuleVersion"]) != expected["scopeRuleVersion"]:
                mismatched.append("filterRuleVersion")
        if mismatched:
            raise ValueError("BASELINE_THEME_COUNTS_INCOMPATIBLE:" + ",".join(mismatched))
    return {"status": "VERSIONED_LEGACY_MAPPED" if not has_scope_version else "VERSIONED", "metadata": expected}


def merge_theme_count_baseline(current: DataFrame, stored: DataFrame, *, allow_unversioned: bool = False) -> DataFrame:
    """Place stored ``daily_theme_counts`` history under the current run's counts.

    Job runs are bounded to a few KST days, so the burst baseline would otherwise
    start empty on every run.  Rows from ``stored`` whose ``eventDate`` is also
    present in ``current`` are dropped: the current run is the authority for the
    dates it parsed, and a re-run must not double count.  Dates absent from both
    frames stay absent, so ``baselineDays`` reflects real history rather than
    treating a missing day as zero articles.

    Stored inputs may come from overlapping runs.  Identical rows are collapsed
    so the median/MAD baseline is not weighted by repetition, and two stored
    rows with the same key but different counts are rejected: they cannot both
    describe the same population, and silently picking one would change the
    burst decision.
    """
    check_theme_count_compatibility(stored, allow_unversioned=allow_unversioned)
    current_dates = current.select("eventDate").distinct()
    history = (
        stored.select(*THEME_COUNT_COLUMNS)
        .withColumn("eventDate", F.col("eventDate").cast("date"))
        .join(current_dates, "eventDate", "left_anti")
        .dropDuplicates(THEME_COUNT_COLUMNS)
    )
    conflicts = history.groupBy(*THEME_COUNT_KEY).count().filter(F.col("count") > 1)
    if conflicts.limit(1).count() > 0:
        raise ValueError("BASELINE_THEME_COUNTS_CONFLICT")
    return current.select(*THEME_COUNT_COLUMNS).unionByName(history)


def restrict_to_current_dates(frame: DataFrame, current: DataFrame) -> DataFrame:
    """Keep only rows whose ``eventDate`` was parsed in this run."""
    return frame.join(current.select("eventDate").distinct(), "eventDate", "left_semi")


def summarize_theme_count_history(merged: DataFrame, current: DataFrame) -> dict:
    """Describe the history rows that merge_theme_count_baseline contributed."""
    history = merged.join(current.select("eventDate").distinct(), "eventDate", "left_anti")
    row = history.agg(
        F.count("*").alias("rowCount"),
        F.countDistinct("eventDate").alias("dayCount"),
        F.min("eventDate").alias("minDate"),
        F.max("eventDate").alias("maxDate"),
    ).first()
    return {
        "historyRowCount": int(row["rowCount"]),
        "historyDayCount": int(row["dayCount"]),
        "historyMinDate": row["minDate"].isoformat() if row["minDate"] else None,
        "historyMaxDate": row["maxDate"].isoformat() if row["maxDate"] else None,
    }


def build_candidates(
    article_index: DataFrame, bursts: DataFrame, observations: DataFrame | None = None,
) -> DataFrame:
    observation_columns = set(observations.columns) if observations is not None else set()
    has_observations = {"eventDate", "stream", "koreaScope", "theme", "isBurst", "baselineDays"} <= observation_columns
    burst_eligible = (
        F.col("currentEventSignal")
        & ~F.col("hardNegativeSignal")
        & F.col("explicitEconomySignal")
        & F.col("themeEconomySignal")
        & (
            F.col("titleKoreaSignal")
            | F.col("koreanSourceSignal")
            | F.col("globalImpactSignal")
        )
    )

    if has_observations:
        # The previous implementation built a burst match and then scanned the
        # exploded article themes a second time to attach baseline evidence.
        # Fuse both results into one keyed aggregation.  This keeps the
        # population semantics unchanged while removing one full article scan,
        # one join, and one shuffle from every normal CLI run.
        evidence = observations.filter(_is_economy_theme(F.col("theme"))).select(
            "eventDate", "stream", "koreaScope", "theme", "isBurst", "baselineDays",
        )
        article_observations = (
            article_index.select(
                "articleKey", "eventDate", "stream", "koreaScope",
                "currentEventSignal", "hardNegativeSignal", "explicitEconomySignal",
                "themeEconomySignal", "titleKoreaSignal", "koreanSourceSignal", "globalImpactSignal",
                F.explode("themes").alias("theme"),
            )
            .join(evidence, ["eventDate", "stream", "koreaScope", "theme"], "left")
            .groupBy("articleKey")
            .agg(
                F.sort_array(F.collect_set(F.when(
                    burst_eligible & F.coalesce(F.col("isBurst"), F.lit(False)), F.col("theme")
                ))).alias("burstThemes"),
                F.max(
                    F.when(F.col("isBurst"), F.lit(3))
                    .when(F.col("baselineDays") >= 7, F.lit(2))
                    .when(F.col("baselineDays").isNotNull(), F.lit(1))
                    .otherwise(F.lit(0))
                ).alias("_burstState"),
                F.max("baselineDays").cast("int").alias("_baselineDaysMax"),
            )
        )
        enriched = article_index.join(article_observations, "articleKey", "left").withColumn(
            "burstThemes", F.coalesce("burstThemes", _empty_strings()),
        ).withColumn(
            "candidateReasons",
            F.concat("candidateReasons", F.when(F.size("burstThemes") > 0, F.array(F.lit("BURST_THEME"))).otherwise(_empty_strings())),
        ).withColumn(
            "candidateScore", F.col("candidateScore") + F.when(F.size("burstThemes") > 0, 10).otherwise(0),
        ).withColumn(
            "burstEvidence",
            F.when(F.size("burstThemes") > 0, "CONFIRMED")
            .when(F.col("_burstState") == 1, "INSUFFICIENT_BASELINE")
            .when(F.col("_burstState") == 2, "NOT_CONFIRMED")
            .otherwise("NOT_EVALUATED"),
        ).withColumn("baselineDaysMax", F.col("_baselineDaysMax")).drop("_burstState", "_baselineDaysMax")
    else:
        # Keep the small public helper path used by policy tests and callers
        # that provide only a confirmed burst table without observations.
        burst_keys = bursts.filter(_is_economy_theme(F.col("theme"))).select(
            "eventDate", "stream", "koreaScope", "theme"
        )
        matched = (
            article_index.filter(burst_eligible)
            .select("articleKey", "eventDate", "stream", "koreaScope", F.explode("themes").alias("theme"))
            .join(burst_keys, ["eventDate", "stream", "koreaScope", "theme"], "inner")
            .groupBy("articleKey")
            .agg(F.sort_array(F.collect_set("theme")).alias("burstThemes"))
        )
        enriched = article_index.join(matched, "articleKey", "left").withColumn(
            "burstThemes", F.coalesce("burstThemes", _empty_strings()),
        ).withColumn(
            "candidateReasons",
            F.concat("candidateReasons", F.when(F.size("burstThemes") > 0, F.array(F.lit("BURST_THEME"))).otherwise(_empty_strings())),
        ).withColumn(
            "candidateScore", F.col("candidateScore") + F.when(F.size("burstThemes") > 0, 10).otherwise(0),
        ).withColumn(
            "burstEvidence", F.when(F.size("burstThemes") > 0, F.lit("CONFIRMED")).otherwise(F.lit("NOT_EVALUATED")),
        ).withColumn("baselineDaysMax", F.lit(None).cast("int"))
    return enriched.filter(F.size("candidateReasons") > 0).select(
        "articleKey", "observedAt", "eventDate", "domain", "url", "canonicalUrl", "title",
        "sourceArchive", "sourceChecksum", "stream", "sourceLanguage", "koreaScope", "themes",
        "titleKoreaSignal", "koreanSourceSignal", "explicitEconomySignal", "themeEconomySignal",
        "globalImpactSignal", "hardNegativeSignal", "currentEventSignal",
        "transmissionChannels", "candidateReasons", "burstThemes", "burstEvidence", "baselineDaysMax", "candidateScore", "representativeScore", "isTrustedDomain",
        "parserVersion", "filterRuleVersion", "scopeRuleVersion", "candidateRuleVersion",
    )


def cluster_candidates(candidates: DataFrame) -> DataFrame:
    if "representativeScore" not in candidates.columns:
        candidates = candidates.withColumn("representativeScore", F.col("candidateScore"))
    title_key = F.trim(F.regexp_replace(F.lower("title"), r"[^0-9a-z가-힣]+", " "))
    basis = F.when(F.length(title_key) >= 12, title_key).otherwise("canonicalUrl")
    staged = candidates.withColumn(
        "storyKey", F.concat(F.lit("story-"), F.substring(F.sha2(F.concat_ws("|", F.col("eventDate").cast("string"), basis), 256), 1, 20)),
    )
    rank = Window.partitionBy("storyKey").orderBy(
        F.col("representativeScore").desc(), F.col("observedAt").asc(), F.col("canonicalUrl").asc(),
    )
    representatives = staged.withColumn("_rank", F.row_number().over(rank)).filter(F.col("_rank") == 1).drop("_rank")
    source_rank = Window.partitionBy("storyKey", "canonicalUrl").orderBy(
        F.col("isTrustedDomain").desc(), F.col("representativeScore").desc(), F.col("observedAt").asc(),
    )
    source_options = staged.withColumn("_sourceRank", F.row_number().over(source_rank)).filter("_sourceRank = 1").select(
        "storyKey",
        F.struct(
            F.col("isTrustedDomain").alias("isTrustedDomain"), F.col("candidateScore").alias("candidateScore"),
            F.col("representativeScore").alias("representativeScore"),
            F.col("observedAt").alias("observedAt"), F.col("canonicalUrl").alias("canonicalUrl"),
            F.col("url").alias("url"), F.col("domain").alias("domain"), F.col("title").alias("title"),
            F.col("sourceLanguage").alias("sourceLanguage"), F.col("sourceArchive").alias("sourceArchive"),
            F.col("sourceChecksum").alias("sourceChecksum"),
        ).alias("sourceOption"),
    ).groupBy("storyKey").agg(F.collect_list("sourceOption").alias("sourceOptions"))
    bounded_title_rank = Window.partitionBy("storyKey").orderBy(
        F.col("title").asc(), F.col("canonicalUrl").asc(), F.col("url").asc(),
    )
    bounded_titles = (
        staged.withColumn("_titleRank", F.dense_rank().over(bounded_title_rank))
        .filter(F.col("_titleRank") <= 10)
        .groupBy("storyKey")
        .agg(F.sort_array(F.collect_set("title")).alias("clusterTitles"))
    )
    summary = staged.groupBy("storyKey").agg(
        F.count("*").alias("articleCount"),
        F.countDistinct("domain").alias("publisherCount"),
        F.max("candidateScore").alias("maxCandidateScore"),
        F.max("representativeScore").alias("maxRepresentativeScore"),
        F.sort_array(F.array_distinct(F.flatten(F.collect_list("candidateReasons")))).alias("candidateReasonsUnion"),
        F.sort_array(F.array_distinct(F.flatten(F.collect_list("transmissionChannels")))).alias("transmissionChannelsUnion"),
        F.sort_array(F.array_distinct(F.flatten(F.collect_list("burstThemes")))).alias("burstThemesUnion"),
        F.sort_array(F.collect_set("stream")).alias("streams"),
        F.sort_array(F.collect_set("koreaScope")).alias("koreaScopes"),
        F.max("baselineDaysMax").cast("int").alias("baselineDaysMax"),
        F.max(F.when(F.col("burstEvidence") == "CONFIRMED", 3).when(F.col("burstEvidence") == "INSUFFICIENT_BASELINE", 2).when(F.col("burstEvidence") == "NOT_CONFIRMED", 1).otherwise(0)).alias("_burstState"),
    ).join(bounded_titles, "storyKey")
    representative = representatives.drop("burstEvidence", "baselineDaysMax")
    return representative.join(summary, "storyKey").join(source_options, "storyKey").withColumn(
        "candidateScore", F.col("maxCandidateScore"),
    ).withColumn(
        "burstEvidence",
        F.when(F.col("_burstState") == 3, "CONFIRMED").when(F.col("_burstState") == 2, "INSUFFICIENT_BASELINE").when(F.col("_burstState") == 1, "NOT_CONFIRMED").otherwise("NOT_EVALUATED"),
    ).drop("_burstState").withColumn("clusterVersion", F.lit(CLUSTER_VERSION))


def gms_rank_order_columns() -> list:
    """Ordering of the GMS shortlist, shared with the interval report.

    ``candidateScore`` alone ranked a single-publisher article stacking economy
    keywords above a story eleven publishers covered, so it decides last here.
    Korea relevance leads because the product is a Korean-market service, and
    ``publisherCount`` follows because independent coverage is the strongest
    available proxy for how large an event actually was.  Every term is a stored
    cluster column, so the ordering stays reproducible from the artifact alone.
    """
    return [
        F.array_contains("candidateReasonsUnion", "DIRECT_KOREA").desc(),
        F.col("publisherCount").desc(),
        (F.col("burstEvidence") == "CONFIRMED").desc(),
        F.col("articleCount").desc(),
        F.col("candidateScore").desc(),
        F.col("observedAt").asc(),
        F.col("canonicalUrl").asc(),
        F.col("storyKey").asc(),
    ]


def rank_clusters_for_gms(clusters: DataFrame) -> DataFrame:
    """Assign a deterministic per-KST-date rank to GMS-eligible clusters.

    This is intentionally a separate step from story clustering.  The rank is
    an operational shortlist rank, not an economic-importance claim: only
    clusters that have a publishable candidate reason participate, and the
    ordering and tie-breakers are frozen in ``RANKING_POLICY_VERSION``.
    Context-only clusters remain in the output for auditability but have no
    GMS rank.
    """
    publishable = (
        F.array_contains("candidateReasonsUnion", "DIRECT_KOREA")
        | F.array_contains("candidateReasonsUnion", "GLOBAL_TRANSMISSION")
    )
    order = Window.partitionBy("eventDate", "_publishable").orderBy(*gms_rank_order_columns())
    return (
        clusters
        .withColumn("_publishable", publishable)
        .withColumn(
            "sparkRank",
            F.when(F.col("_publishable"), F.row_number().over(order)).cast("int"),
        )
        .drop("_publishable")
        .withColumn("rankingPolicyVersion", F.lit(RANKING_POLICY_VERSION))
    )
