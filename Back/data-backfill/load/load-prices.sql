-- 가격 데이터셋 krx-2026-09-09.v1 적재 (로컬 검증용)
-- 4파일 + data_version 을 한 트랜잭션으로 넣는다. 실패하면 전부 되돌아간다.
\set ON_ERROR_STOP on
\timing on
SET synchronous_commit = off;

BEGIN;

-- 기존 데이터셋(합성 시드 포함)을 비운다. daily_price → asset_master 순 (FK)
TRUNCATE daily_price, asset_master, trading_calendar, cash_rate, data_version;

-- CSV 는 UTF-8 BOM + CRLF. HEADER 가 첫 줄(BOM 포함)을 건너뛰고 CSV 모드가 \r\n 을 줄끝으로 처리한다
\copy asset_master (asset_id, type, name, symbol, listed_date, description, data_start, data_end) FROM '/tmp/pricedata/asset_master.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy daily_price (asset_id, trade_date, close_adj) FROM '/tmp/pricedata/daily_price.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy trading_calendar (trade_date) FROM '/tmp/pricedata/trading_calendar.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\copy cash_rate (rate_date, annual_rate) FROM '/tmp/pricedata/cash_rate.csv' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')

-- version.json 의 값
INSERT INTO data_version (id, financial_data_version, universe_version, collect_start, support_end, series_count, price_rows)
VALUES (1, 'krx-2026-09-09.v1', 'point-in-time-survivors.v1', DATE '2015-01-02', DATE '2026-07-31', 1324, 2858672);

-- 적재 건수가 version.json 과 다르면 커밋하지 않는다
DO $$
DECLARE s BIGINT; p BIGINT;
BEGIN
  SELECT count(*) INTO s FROM asset_master;
  SELECT count(*) INTO p FROM daily_price;
  IF s <> 1324 OR p <> 2858672 THEN
    RAISE EXCEPTION 'count mismatch: asset_master=% daily_price=%', s, p;
  END IF;
END $$;

COMMIT;

ANALYZE asset_master; ANALYZE daily_price; ANALYZE trading_calendar; ANALYZE cash_rate;
