-- 가격 데이터셋 krx-2026-09-09.v1 적재 (로컬 검증용)
-- 4파일 + 가용성 파생 데이터 + data_version 을 한 트랜잭션으로 넣는다.
-- 실패하면 전부 되돌아간다.
-- 전제: Flyway V11 이상이 적용되어 파생 테이블과 refresh 함수가 존재해야 한다.
\set ON_ERROR_STOP on
\timing on
SET synchronous_commit = off;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM flyway_schema_history WHERE version = '11' AND success
  ) OR to_regclass('asset_availability_metadata') IS NULL
    OR to_regprocedure('refresh_asset_availability_metadata()') IS NULL THEN
    RAISE EXCEPTION 'load-prices.sql requires successful Flyway V11 or later';
  END IF;
END $$;

BEGIN;

-- 기존 데이터셋(합성 시드 포함)과 파생 데이터를 함께 비운다.
-- 참조 하는 테이블을 모두 같은 TRUNCATE에 넣어 FK 제약을 지킨다.
TRUNCATE asset_missing_streak, trading_calendar_ordinal,
         daily_price, asset_master, trading_calendar, cash_rate, data_version;

-- CSV 는 UTF-8 BOM + CRLF. HEADER 가 첫 줄(BOM 포함)을 건너뛰고 CSV 모드가 \r\n 을 줄끝으로 처리한다
\copy asset_master (asset_id, type, name, symbol, listed_date, description, data_start, data_end) FROM '/tmp/pricedata/asset_master.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy daily_price (asset_id, trade_date, close_adj) FROM '/tmp/pricedata/daily_price.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy trading_calendar (trade_date) FROM '/tmp/pricedata/trading_calendar.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy cash_rate (rate_date, annual_rate) FROM '/tmp/pricedata/cash_rate.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')

-- 대량 COPY 직후 통계를 먼저 만들어 검증·refresh 조인이 잘못된 계획을 고르지 않게 한다.
ANALYZE asset_master;
ANALYZE daily_price;
ANALYZE trading_calendar;

-- data_start/data_end는 실제 가격 최소·최대 날짜와 같아야 seed 조회 없이 후보를 판정할 수 있다.
DO $$
BEGIN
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

-- 실행 경로가 매번 가격 285만 행을 펼지 않도록, 거래일 서수와 종목별 연속 결측 구간을 한 번만 계산한다.
SELECT refresh_asset_availability_metadata();

-- version.json 의 값
INSERT INTO data_version (id, financial_data_version, universe_version, collect_start, support_end, series_count, price_rows)
VALUES (1, 'krx-2026-09-09.v1', 'point-in-time-survivors.v1', DATE '2015-01-02', DATE '2026-07-31', 1324, 2858672);

-- 적재 건수가 version.json 과 다르면 커밋하지 않는다
DO $$
DECLARE s BIGINT; p BIGINT; c BIGINT; o BIGINT;
BEGIN
  SELECT count(*) INTO s FROM asset_master;
  SELECT count(*) INTO p FROM daily_price;
  SELECT count(*) INTO c FROM trading_calendar;
  SELECT count(*) INTO o FROM trading_calendar_ordinal;
  IF s <> 1324 OR p <> 2858672 THEN
    RAISE EXCEPTION 'count mismatch: asset_master=% daily_price=%', s, p;
  END IF;
  IF c <> o THEN
    RAISE EXCEPTION 'calendar ordinal mismatch: trading_calendar=% trading_calendar_ordinal=%', c, o;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM asset_availability_metadata WHERE singleton AND status = 'READY'
  ) THEN
    RAISE EXCEPTION 'asset availability metadata is not READY';
  END IF;
END $$;

COMMIT;

-- READY 후보의 seed EXISTS가 PK index-only scan으로 끝나도록 visibility map을 확정한다.
VACUUM (ANALYZE) daily_price;
ANALYZE cash_rate;
ANALYZE trading_calendar_ordinal;
ANALYZE asset_missing_streak;
