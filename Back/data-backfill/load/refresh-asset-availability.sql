-- 기존 가격 데이터가 있는 DB에서 Flyway V11 적용 후 최초 1회 실행한다.
-- CSV를 다시 적재하지 않고 거래일 서수와 종목별 연속 결측 구간만 생성한다.
\set ON_ERROR_STOP on
\timing on

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM flyway_schema_history WHERE version = '11' AND success
  ) OR to_regprocedure('refresh_asset_availability_metadata()') IS NULL THEN
    RAISE EXCEPTION 'refresh-asset-availability.sql requires successful Flyway V11 or later';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM trading_calendar) THEN
    RAISE EXCEPTION 'trading_calendar is empty';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM asset_master assets
    LEFT JOIN (
      SELECT asset_id, MIN(trade_date) AS first_date, MAX(trade_date) AS last_date
      FROM daily_price
      GROUP BY asset_id
    ) prices USING (asset_id)
    WHERE prices.asset_id IS NULL
       OR assets.data_start IS DISTINCT FROM prices.first_date
       OR assets.data_end IS DISTINCT FROM prices.last_date
  ) THEN
    RAISE EXCEPTION 'asset_master data range does not match daily_price';
  END IF;
END $$;

BEGIN;

ANALYZE asset_master;
ANALYZE daily_price;
ANALYZE trading_calendar;

SELECT refresh_asset_availability_metadata();

COMMIT;

ANALYZE trading_calendar_ordinal;
ANALYZE asset_missing_streak;

SELECT status, refreshed_at
FROM asset_availability_metadata
WHERE singleton;
