-- LOCAL SYNTHETIC DATA ONLY. No real market prices, trading calendar or yields.
-- Never run against a shared/production database. This script refuses other database names or existing prices.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_database() NOT IN ('classet_tutor_local', 'classet_tutor_v16_local') THEN
    RAISE EXCEPTION 'Local tutor database required';
  END IF;
  IF EXISTS (SELECT 1 FROM daily_price) OR EXISTS (SELECT 1 FROM data_version) THEN
    RAISE EXCEPTION 'Existing market data found; seed aborted without changes';
  END IF;
END $$;

INSERT INTO trading_calendar(trade_date)
SELECT d::date FROM generate_series(DATE '2010-01-04', DATE '2026-07-31', INTERVAL '1 day') d
WHERE extract(isodow FROM d) <= 5;

INSERT INTO asset_master(asset_id,type,name,symbol,listed_date,description,data_start,data_end) VALUES
('005930','STOCK','로컬합성 주식 A','005930','2010-01-04','실제 시세가 아닌 통합 검증용 합성 가격','2010-01-04','2026-07-31'),
('207940','STOCK','로컬합성 주식 B','207940','2010-01-04','실제 시세가 아닌 통합 검증용 합성 가격','2010-01-04','2026-07-31'),
('055550','STOCK','로컬합성 주식 C','055550','2010-01-04','실제 시세가 아닌 통합 검증용 합성 가격','2010-01-04','2026-07-31'),
('035720','STOCK','로컬합성 주식 D','035720','2010-01-04','실제 시세가 아닌 통합 검증용 합성 가격','2010-01-04','2026-07-31'),
('051910','STOCK','로컬합성 주식 E','051910','2010-01-04','실제 시세가 아닌 통합 검증용 합성 가격','2010-01-04','2026-07-31'),
('069500','ETF','로컬합성 ETF','069500','2010-01-04','실제 시세가 아닌 통합 검증용 합성 가격','2010-01-04','2026-07-31'),
('BOND_REP','BOND_REP','로컬합성 채권','KTB-TR',NULL,'실제 지수가 아님','2010-01-04','2026-07-31'),
('GOLD_REP','GOLD_REP','로컬합성 금','KRX-GOLD-1KG',NULL,'실제 시세가 아님','2010-01-04','2026-07-31');

INSERT INTO daily_price(asset_id,trade_date,close_adj)
SELECT a.asset_id,c.trade_date,
  round((100 + (c.trade_date - DATE '2010-01-04') * 0.01
    + sin((c.trade_date - DATE '2010-01-04') / 17.0 + a.ordinal) * 8)::numeric,6)
FROM (SELECT asset_id, row_number() OVER (ORDER BY asset_id) AS ordinal FROM asset_master) a
CROSS JOIN trading_calendar c;

INSERT INTO cash_rate(rate_date,annual_rate)
SELECT trade_date,0.02 FROM trading_calendar;
INSERT INTO data_version(id,financial_data_version,universe_version,collect_start,support_end,series_count,price_rows)
VALUES (1,'local-synthetic-20260923.v1','local-synthetic.v1','2010-01-04','2026-07-31',8,(SELECT count(*) FROM daily_price));
SELECT refresh_asset_availability_metadata();
COMMIT;
