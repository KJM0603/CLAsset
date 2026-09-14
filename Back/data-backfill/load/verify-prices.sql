\pset footer off
SELECT 'asset_master' t, count(*) FROM asset_master
UNION ALL SELECT 'daily_price', count(*) FROM daily_price
UNION ALL SELECT 'trading_calendar', count(*) FROM trading_calendar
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
SELECT asset_id, type, name, symbol, data_start, data_end FROM asset_master WHERE asset_id IN ('069500','005930','BOND_REP','GOLD_REP');
SELECT pg_size_pretty(pg_total_relation_size('daily_price')) AS daily_price_size;
