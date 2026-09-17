\set ON_ERROR_STOP on
\pset footer off

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM flyway_schema_history WHERE version = '11' AND success
  ) OR to_regclass('asset_availability_metadata') IS NULL THEN
    RAISE EXCEPTION 'verify-prices.sql requires successful Flyway V11 or later';
  END IF;
END $$;

SELECT 'asset_master' t, count(*) FROM asset_master
UNION ALL SELECT 'daily_price', count(*) FROM daily_price
UNION ALL SELECT 'trading_calendar', count(*) FROM trading_calendar
UNION ALL SELECT 'trading_calendar_ordinal', count(*) FROM trading_calendar_ordinal
UNION ALL SELECT 'asset_missing_streak', count(*) FROM asset_missing_streak
UNION ALL SELECT 'cash_rate', count(*) FROM cash_rate
UNION ALL SELECT 'data_version', count(*) FROM data_version;
SELECT financial_data_version, universe_version, collect_start, support_end, series_count, price_rows FROM data_version;
SELECT type, count(*) FROM asset_master GROUP BY type ORDER BY type;
-- asset_master 의 data_start/data_end 가 실제 daily_price 범위와 다른 시리즈
SELECT count(*) AS range_mismatch FROM asset_master am
JOIN (SELECT asset_id, min(trade_date) mn, max(trade_date) mx FROM daily_price GROUP BY asset_id) d USING (asset_id)
WHERE am.data_start <> d.mn OR am.data_end <> d.mx;
-- 거래일 캘런더에 없는 날짜의 가격 행
SELECT count(*) AS price_rows_off_calendar FROM daily_price dp LEFT JOIN trading_calendar tc USING (trade_date) WHERE tc.trade_date IS NULL;
-- 캘런더에는 있지만 콜금리가 없는 날
SELECT count(*) AS calendar_days_without_rate FROM trading_calendar tc LEFT JOIN cash_rate cr ON cr.rate_date = tc.trade_date WHERE cr.rate_date IS NULL;
SELECT min(trade_date), max(trade_date) FROM trading_calendar;
SELECT min(annual_rate), max(annual_rate) FROM cash_rate;

-- 거래일 서수는 1부터 빈틈없이 증가하고, 연속 결측 행은 서수 구간 길이와 일치해야 한다.
DO $$
DECLARE
  calendar_count BIGINT;
  ordinal_count BIGINT;
  ordinal_min INTEGER;
  ordinal_max INTEGER;
  range_mismatch_count BIGINT;
BEGIN
  SELECT count(*) INTO calendar_count FROM trading_calendar;
  SELECT count(*), min(trade_seq), max(trade_seq)
  INTO ordinal_count, ordinal_min, ordinal_max
  FROM trading_calendar_ordinal;

  IF calendar_count = 0
     OR ordinal_count IS DISTINCT FROM calendar_count
     OR ordinal_min IS DISTINCT FROM 1
     OR ordinal_max::BIGINT IS DISTINCT FROM calendar_count THEN
    RAISE EXCEPTION
      'trading calendar ordinal is incomplete: calendar=% ordinal=% range=%..%',
      calendar_count, ordinal_count, ordinal_min, ordinal_max;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM asset_availability_metadata WHERE singleton AND status = 'READY'
  ) THEN
    RAISE EXCEPTION 'asset availability metadata is not READY';
  END IF;

  SELECT count(*) INTO range_mismatch_count
  FROM asset_master assets
  LEFT JOIN (
    SELECT asset_id, MIN(trade_date) AS first_date, MAX(trade_date) AS last_date
    FROM daily_price
    GROUP BY asset_id
  ) prices USING (asset_id)
  WHERE prices.asset_id IS NULL
     OR assets.data_start IS DISTINCT FROM prices.first_date
     OR assets.data_end IS DISTINCT FROM prices.last_date;

  IF range_mismatch_count <> 0 THEN
    RAISE EXCEPTION 'asset_master data range mismatch: % assets', range_mismatch_count;
  END IF;
END $$;

-- CHECK 제약을 반복하지 않고 원본 가격에서 기대 결측 구간을 독립 재계산해 양방향 비교한다.
DO $$
DECLARE
  mismatch_count BIGINT;
BEGIN
  WITH missing_days AS (
    SELECT assets.asset_id,
           calendar.trade_seq
    FROM asset_master assets
    JOIN trading_calendar_ordinal calendar
      ON calendar.trade_date BETWEEN assets.data_start AND assets.data_end
    LEFT JOIN daily_price prices
      ON prices.asset_id = assets.asset_id
     AND prices.trade_date = calendar.trade_date
    WHERE assets.type IN ('ETF', 'STOCK')
      AND prices.asset_id IS NULL
  ),
  grouped_missing_days AS (
    SELECT asset_id,
           trade_seq,
           trade_seq - (ROW_NUMBER() OVER (
             PARTITION BY asset_id ORDER BY trade_seq
           ))::INTEGER AS streak_group
    FROM missing_days
  ),
  expected AS (
    SELECT asset_id,
           MIN(trade_seq) AS start_trade_seq,
           MAX(trade_seq) AS end_trade_seq,
           COUNT(*)::INTEGER AS missing_trading_days
    FROM grouped_missing_days
    GROUP BY asset_id, streak_group
  ),
  missing_from_stored AS (
    SELECT asset_id, start_trade_seq, end_trade_seq, missing_trading_days FROM expected
    EXCEPT
    SELECT asset_id, start_trade_seq, end_trade_seq, missing_trading_days FROM asset_missing_streak
  ),
  unexpected_in_stored AS (
    SELECT asset_id, start_trade_seq, end_trade_seq, missing_trading_days FROM asset_missing_streak
    EXCEPT
    SELECT asset_id, start_trade_seq, end_trade_seq, missing_trading_days FROM expected
  )
  SELECT (SELECT count(*) FROM missing_from_stored)
       + (SELECT count(*) FROM unexpected_in_stored)
  INTO mismatch_count;

  IF mismatch_count <> 0 THEN
    RAISE EXCEPTION 'asset missing streak mismatch: % differing rows', mismatch_count;
  END IF;
END $$;

-- 긴 결측 구간을 샘플로 내려 반입 리포트와 대조한다.
SELECT missing.asset_id,
       start_day.trade_date AS missing_start,
       end_day.trade_date AS missing_end,
       missing.missing_trading_days
FROM asset_missing_streak missing
JOIN trading_calendar_ordinal start_day ON start_day.trade_seq = missing.start_trade_seq
JOIN trading_calendar_ordinal end_day ON end_day.trade_seq = missing.end_trade_seq
ORDER BY missing.missing_trading_days DESC, missing.asset_id
LIMIT 20;

SELECT asset_id, type, name, symbol, data_start, data_end FROM asset_master WHERE asset_id IN ('069500','005930','BOND_REP','GOLD_REP');
-- Chapter 3 주식 0원 비교 전략은 판단 기준일(2020-02-18)에 확정한 보통주 5개를 사용한다.
WITH required_stocks(display_order, symbol, expected_name) AS (
  VALUES
    (1, '005930', '삼성전자'),
    (2, '207940', '삼성바이오로직스'),
    (3, '055550', '신한지주'),
    (4, '035720', '카카오'),
    (5, '051910', 'LG화학')
)
SELECT required_stocks.display_order,
       required_stocks.expected_name,
       asset_master.asset_id,
       asset_master.type,
       asset_master.name,
       asset_master.symbol,
       asset_master.data_start,
       asset_master.data_end
FROM required_stocks
LEFT JOIN asset_master USING (symbol)
ORDER BY required_stocks.display_order;

DO $$
DECLARE
  available_stock_count integer;
BEGIN
  SELECT count(*)
  INTO available_stock_count
  FROM asset_master
  WHERE symbol IN ('005930', '207940', '055550', '035720', '051910')
    AND type = 'STOCK'
    AND data_start <= DATE '2020-02-19'
    AND data_end >= DATE '2020-03-23';

  IF available_stock_count <> 5 THEN
    RAISE EXCEPTION
      'Chapter 3 default comparison stocks are incomplete: expected=5 actual=%',
      available_stock_count;
  END IF;
END $$;
SELECT pg_size_pretty(pg_total_relation_size('daily_price')) AS daily_price_size;
SELECT pg_size_pretty(pg_total_relation_size('asset_missing_streak')) AS asset_missing_streak_size;
