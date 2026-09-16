-- EXPERIMENTAL; dry-run first; scans full population columns for the day.
-- Literal-bound variation executed for KST 2024-12-03 on 2026-09-16.
-- One 15-minute ZIP/SQL sample matched key/count/quantized-tone fingerprints.
-- Full-day Spark equality and duplicate representative equivalence remain open;
-- do NOT feed this experimental output to the production baseline yet.
--
-- Population daily_theme_counts for ONE KST day, reproduced in BigQuery SQL from
-- classet_spark.jobs.parse_filter: normalize_gkg -> deduplicate_articles ->
-- build_daily_tables (theme table).  Output columns match THEME_COUNT_COLUMNS +
-- THEME_COUNT_METADATA_COLUMNS so tools/compare_daily_theme_counts.py can diff it
-- against a Spark dump key by key.
--
-- Parameter: @kst_day (DATE).  KST day D covers GDELT DATE values in
-- [D-1 15:00:00 UTC, D 15:00:00 UTC), i.e. the same rule as the Spark eventDate
-- (convert_timezone UTC -> Asia/Seoul).
--
-- Known deviations from the Spark path (each is deliberate and quantified by the
-- comparison harness, never patched over here):
--   * stream: the ZIP path derives stream from the archive file name
--     (".translation." in the name).  BigQuery has no file name, so stream is
--     TRANSLINGUAL iff TranslationInfo is non-empty.  Same assumption as
--     classet_spark/bigquery_input.py.
--   * dedup representative: Spark orders duplicates by candidateScore DESC,
--     observedAt, sourceArchive, rowNumber.  candidateScore needs the title
--     policy regexes, which are not reproduced here, so this query keeps the
--     lowest (DATE, GKGRECORDID) per canonicalUrl.  uniqueUrlCount is unaffected
--     by the choice; stream/koreaScope/tone/publisher attribution can differ when
--     duplicates of one URL disagree.  tools/compare_daily_theme_counts.py shows
--     how much.
--   * Empty vs NULL: BigQuery stores empty GKG fields as NULL while the TSV path
--     sees "".  Every text column is COALESCE'd to "" before use so the rules
--     (LENGTH, regex, domain match, COUNT DISTINCT domain) behave like Spark.
--   * String ordering of query parameters uses ORDER BY (code point order);
--     Spark sort_array uses UTF-16 order.  They differ only for supplementary
--     characters inside query strings.
--   * Field-count quarantine (FIELD_COUNT < 27) has no BigQuery counterpart; the
--     table is already columnar.  INVALID_DATE and INVALID_URL are reproduced.
--
-- All regexes are RE2 (no lookaround); the Spark originals used none either.

WITH bounds AS (
  SELECT
    CAST(FORMAT_TIMESTAMP('%Y%m%d%H%M%S', TIMESTAMP(@kst_day, 'Asia/Seoul')) AS INT64) AS date_from,
    CAST(FORMAT_TIMESTAMP('%Y%m%d%H%M%S', TIMESTAMP(DATE_ADD(@kst_day, INTERVAL 1 DAY), 'Asia/Seoul')) AS INT64) AS date_to
),
-- Source constant: classet_spark.candidate_policy.KOREAN_SOURCE_DOMAINS
-- (FILTER_RULE_VERSION three-net-v5.3-domain-boundary).  Keep in sync by hand.
korean_source_domains AS (
  SELECT [
    'yna.co.kr', 'yonhapnews.co.kr', 'kbs.co.kr', 'mbc.co.kr', 'sbs.co.kr',
    'chosun.com', 'joongang.co.kr', 'donga.com', 'hani.co.kr', 'mk.co.kr',
    'hankyung.com', 'sedaily.com', 'edaily.co.kr', 'newsis.com',
    'koreaherald.com', 'koreatimes.co.kr', 'koreajoongangdaily.joins.com',
    'heraldcorp.com', 'heraldk.com', 'kmib.co.kr', 'nate.com', 'metroseoul.co.kr'
  ] AS domains
),
-- Source constant: classet_spark.candidate_policy.TRACKING_PARAMETERS
tracking_parameters AS (
  SELECT [
    'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'source',
    'utm_campaign', 'utm_content', 'utm_medium', 'utm_source', 'utm_term'
  ] AS names
),
raw AS (
  SELECT
    GKGRECORDID,
    DATE,
    COALESCE(SourceCommonName, '') AS SourceCommonName,
    COALESCE(DocumentIdentifier, '') AS DocumentIdentifier,
    -- Avoid a case-insensitive name collision with parsed ARRAY themes below.
    COALESCE(Themes, '') AS original_themes,
    COALESCE(V2Themes, '') AS original_v2_themes,
    COALESCE(V2Locations, '') AS V2Locations,
    COALESCE(V2Tone, '') AS V2Tone,
    COALESCE(TranslationInfo, '') AS TranslationInfo
  FROM `gdelt-bq.gdeltv2.gkg_partitioned`, bounds
  -- The KST day spans two UTC partitions: D-1 (from 15:00) and D (to 15:00).
  WHERE _PARTITIONTIME >= TIMESTAMP(DATE_SUB(@kst_day, INTERVAL 1 DAY))
    AND _PARTITIONTIME < TIMESTAMP(DATE_ADD(@kst_day, INTERVAL 1 DAY))
    AND DATE >= bounds.date_from AND DATE < bounds.date_to
),
-- normalize_gkg: observedAt / eventDate / quarantine rules.
staged AS (
  SELECT
    *,
    SAFE.PARSE_TIMESTAMP('%Y%m%d%H%M%S', SUBSTR(CAST(DATE AS STRING), 1, 14)) AS observed_at,
    TRIM(DocumentIdentifier) AS stripped_url
  FROM raw
),
valid AS (
  SELECT
    *,
    -- eventDate: UTC observation converted to the Asia/Seoul calendar day.
    DATE(observed_at, 'Asia/Seoul') AS eventDate,
    -- Spark: F.lower(fields[3]); the TSV never yields NULL here.
    LOWER(SourceCommonName) AS domain,
    -- stream assumption (see header): TranslationInfo non-empty => TRANSLINGUAL.
    IF(LENGTH(TranslationInfo) > 0, 'TRANSLINGUAL', 'ENGLISH') AS stream
  FROM staged
  WHERE observed_at IS NOT NULL                                     -- INVALID_DATE
    AND REGEXP_CONTAINS(LOWER(DocumentIdentifier), r'^https?://')   -- INVALID_URL
),
-- parse_filter._canonical_url.  BigQuery REGEXP_EXTRACT allows one capturing
-- group, so the single Spark pattern is repeated with one group exposed each time.
url_parts AS (
  SELECT
    *,
    LOWER(COALESCE(REGEXP_EXTRACT(stripped_url,
      r'(?i)^([a-z][a-z0-9+.-]*)://[^/?#]+[^?#]*(?:\?[^#]*)?(?:#.*)?$'), '')) AS scheme,
    LOWER(COALESCE(REGEXP_EXTRACT(stripped_url,
      r'(?i)^[a-z][a-z0-9+.-]*://([^/?#]+)[^?#]*(?:\?[^#]*)?(?:#.*)?$'), '')) AS authority,
    COALESCE(REGEXP_EXTRACT(stripped_url,
      r'(?i)^[a-z][a-z0-9+.-]*://[^/?#]+([^?#]*)(?:\?[^#]*)?(?:#.*)?$'), '') AS raw_path,
    COALESCE(REGEXP_EXTRACT(stripped_url,
      r'(?i)^[a-z][a-z0-9+.-]*://[^/?#]+[^?#]*(?:\?([^#]*))?(?:#.*)?$'), '') AS raw_query
  FROM valid
),
canonical AS (
  SELECT
    *,
    CONCAT(
      scheme, '://', authority,
      IF(LENGTH(trimmed_path) = 0, '/', trimmed_path),
      IF(LENGTH(query) > 0, CONCAT('?', query), '')
    ) AS canonicalUrl
  FROM (
    SELECT
      *,
      REGEXP_REPLACE(REGEXP_REPLACE(raw_path, r'/{2,}', '/'), r'/+$', '') AS trimmed_path,
      -- Keep non-empty items whose name (text before the first '=') is not a
      -- tracking parameter; sort; join with '&'.
      ARRAY_TO_STRING(ARRAY(
        SELECT item
        FROM UNNEST(SPLIT(raw_query, '&')) AS item, tracking_parameters
        WHERE LENGTH(item) > 0
          AND LOWER(SPLIT(item, '=')[OFFSET(0)]) NOT IN UNNEST(tracking_parameters.names)
        ORDER BY item
      ), '&') AS query
    FROM url_parts
  )
),
-- add_policy_columns: koreaScope only (the theme table needs nothing else).
scoped AS (
  SELECT
    canonical.*,
    CASE
      WHEN REGEXP_CONTAINS(V2Locations, r'(?i)#(?:KS|KN)#') THEN 'DIRECT_GEO'
      WHEN REGEXP_CONTAINS(TranslationInfo, r'(?i)(?:^|;)srclc:kor(?:;|$)')
        OR EXISTS (
          SELECT 1 FROM UNNEST(korean_source_domains.domains) AS item
          WHERE domain = item OR ENDS_WITH(domain, CONCAT('.', item))
        ) THEN 'KOREAN_SOURCE'
      ELSE 'GLOBAL'
    END AS koreaScope,
    -- themes: V2Themes, falling back to Themes when V2Themes is empty; split on
    -- ';', keep the text before ',', trim spaces, drop empties, distinct.
    ARRAY(
      SELECT DISTINCT TRIM(SPLIT(item, ',')[OFFSET(0)], ' ')
      FROM UNNEST(SPLIT(IF(LENGTH(original_v2_themes) > 0, original_v2_themes, original_themes), ';')) AS item
      WHERE LENGTH(TRIM(SPLIT(item, ',')[OFFSET(0)], ' ')) > 0
    ) AS themes,
    -- tone: first V2Tone value; unparsable -> NULL like Spark's non-ANSI cast.
    SAFE_CAST(SPLIT(V2Tone, ',')[SAFE_OFFSET(0)] AS FLOAT64) AS tone
  FROM canonical, korean_source_domains
),
-- deduplicate_articles: one row per canonicalUrl (Spark partitions by
-- sha2(canonicalUrl), which is the same partition).  Representative rule
-- differs from Spark; see header.
deduplicated AS (
  SELECT * EXCEPT (_rank)
  FROM (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY canonicalUrl ORDER BY DATE, GKGRECORDID) AS _rank
    FROM scoped
  )
  WHERE _rank = 1
)
-- build_daily_tables theme table + with_theme_count_metadata.
SELECT
  eventDate,
  stream,
  theme,
  koreaScope,
  COUNT(DISTINCT canonicalUrl) AS uniqueUrlCount,
  COUNT(DISTINCT domain) AS publisherCount,
  AVG(tone) AS avgTone,
  -- Provenance literals; values copied from classet_spark/__init__.py and
  -- parse_filter.THEME_COUNT_AGGREGATION_VERSION / THEME_COUNT_POPULATION.
  'daily-theme-counts-v1' AS aggregationVersion,
  'gkg-v2.1-parser-v4-title-fallback' AS parserVersion,
  'three-net-v5.3-domain-boundary' AS filterRuleVersion,
  'DEDUP_ARTICLES_BEFORE_FILTER' AS population
FROM deduplicated, UNNEST(themes) AS theme
WHERE LENGTH(theme) > 0
GROUP BY eventDate, stream, theme, koreaScope
ORDER BY eventDate, stream, theme, koreaScope;
