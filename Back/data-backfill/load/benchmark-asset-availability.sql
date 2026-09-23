-- S15P21A607-168 서버 실데이터 종목 가용성 조회 복잡도 검증
-- psql -d classet -f benchmark-asset-availability.sql
-- 각 계획에 daily_price Seq Scan, 후보×거래일 정렬, external merge가 없어야 한다.

\set ON_ERROR_STOP on
\timing on

-- psql 출력에서 확인하기 쉽게 실행 전 파생 데이터 규모를 보여준다.
SELECT count(*) AS trading_days FROM trading_calendar_ordinal;
SELECT count(*) AS missing_streaks FROM asset_missing_streak;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM asset_availability_metadata WHERE singleton AND status = 'READY'
  ) THEN
    RAISE EXCEPTION 'asset availability metadata is not READY';
  END IF;
  IF (
    SELECT count(*) FROM trading_calendar_ordinal
    WHERE trade_date IN (
      DATE '2015-03-02', DATE '2023-07-31', DATE '2025-07-31', DATE '2026-07-31'
    )
  ) <> 4 THEN
    RAISE EXCEPTION 'benchmark boundary dates are missing from trading_calendar_ordinal';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM asset_master
    WHERE type = 'STOCK' AND data_start <= DATE '2015-03-02' AND data_end >= DATE '2026-07-31'
  ) OR NOT EXISTS (
    SELECT 1 FROM asset_master
    WHERE type = 'ETF' AND data_start <= DATE '2015-03-02' AND data_end >= DATE '2026-07-31'
  ) THEN
    RAISE EXCEPTION 'benchmark has no full-period STOCK or ETF candidates';
  END IF;
END $$;

PREPARE availability_route (DATE, DATE) AS
WITH metadata AS (
    SELECT COALESCE((
        SELECT status = 'READY'
        FROM asset_availability_metadata
        WHERE singleton
    ), FALSE) AS ready
),
boundaries AS (
    SELECT EXISTS (
               SELECT 1 FROM trading_calendar_ordinal
               WHERE trade_date = $1
           ) AND EXISTS (
               SELECT 1 FROM trading_calendar_ordinal
               WHERE trade_date = $2
           ) AS present
)
SELECT CASE
           WHEN NOT metadata.ready AND NOT boundaries.present
               THEN 'STALE_METADATA_AND_MISSING_BOUNDARY'
           WHEN NOT metadata.ready THEN 'STALE_METADATA'
           WHEN NOT boundaries.present THEN 'MISSING_BOUNDARY_ORDINAL'
           ELSE 'PRECOMPUTED'
       END
FROM metadata CROSS JOIN boundaries;

PREPARE available_assets (VARCHAR, DATE, DATE, INTEGER) AS
WITH metadata AS MATERIALIZED (
    SELECT COALESCE((
        SELECT status = 'READY'
        FROM asset_availability_metadata
        WHERE singleton
    ), FALSE) AS ready
),
period_bounds AS MATERIALIZED (
    SELECT start_day.trade_seq AS actual_start_seq,
           end_day.trade_seq AS actual_end_seq
    FROM trading_calendar_ordinal start_day
    CROSS JOIN trading_calendar_ordinal end_day
    WHERE start_day.trade_date = $2
      AND end_day.trade_date = $3
),
route AS MATERIALIZED (
    SELECT metadata.ready
           AND EXISTS (SELECT 1 FROM period_bounds) AS use_precomputed
    FROM metadata
),
candidates AS MATERIALIZED (
    SELECT asset_id, symbol, name
    FROM asset_master
    WHERE type = $1
          AND data_start <= $2
          AND data_end >= $3
          AND EXISTS (
              SELECT 1
              FROM daily_price seed
              WHERE seed.asset_id = asset_master.asset_id
                AND seed.trade_date <= $2
          )
),
optimized AS (
    SELECT candidates.symbol AS code, candidates.name
    FROM candidates
    CROSS JOIN period_bounds
    CROSS JOIN route
    WHERE route.use_precomputed
      AND NOT EXISTS (
          SELECT 1
          FROM asset_missing_streak missing
          WHERE missing.asset_id = candidates.asset_id
            AND missing.start_trade_seq <= period_bounds.actual_end_seq
            AND missing.end_trade_seq >= period_bounds.actual_start_seq
            AND LEAST(missing.end_trade_seq, period_bounds.actual_end_seq)
                - GREATEST(missing.start_trade_seq, period_bounds.actual_start_seq)
                + 1 > $4
      )
),
fallback AS (
    SELECT raw.code, raw.name
    FROM route
    CROSS JOIN LATERAL find_available_assets_fallback(
        $1,
        NULL::VARCHAR[],
        $2,
        $3,
        $4
    ) raw
    WHERE NOT route.use_precomputed
),
selectable AS (
    SELECT code, name FROM optimized
    UNION ALL
    SELECT code, name FROM fallback
)
SELECT selectable.code, selectable.name,
       asset_profile.category, asset_profile.industry
FROM selectable
LEFT JOIN asset_profile ON asset_profile.symbol = selectable.code
ORDER BY asset_profile.size_won DESC NULLS LAST,
         selectable.name ASC,
         selectable.code ASC;

\echo 'route observation'
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
EXECUTE availability_route(DATE '2015-03-02', DATE '2026-07-31');

\echo 'STOCK full period'
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
EXECUTE available_assets('STOCK', DATE '2015-03-02', DATE '2026-07-31', 5);

\echo 'ETF full period'
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
EXECUTE available_assets('ETF', DATE '2015-03-02', DATE '2026-07-31', 5);

\echo 'STOCK 3 years'
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
EXECUTE available_assets('STOCK', DATE '2023-07-31', DATE '2026-07-31', 5);

\echo 'STOCK 1 year'
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
EXECUTE available_assets('STOCK', DATE '2025-07-31', DATE '2026-07-31', 5);

\echo 'ETF 1 year'
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
EXECUTE available_assets('ETF', DATE '2025-07-31', DATE '2026-07-31', 5);

DEALLOCATE availability_route;
DEALLOCATE available_assets;
