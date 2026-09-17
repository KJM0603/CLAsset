-- S15P21A607-168
-- 종목 가용성 조회가 매 요청마다 asset×거래일을 펼지 않도록
-- 거래일 서수와 종목별 최대 연속 결측 구간을 데이터 반입 시점에 파생한다.

CREATE TABLE trading_calendar_ordinal (
    trade_date DATE PRIMARY KEY
        REFERENCES trading_calendar (trade_date),
    trade_seq  INTEGER NOT NULL UNIQUE,
    CONSTRAINT ck_trading_calendar_ordinal_positive CHECK (trade_seq > 0)
);

CREATE TABLE asset_missing_streak (
    asset_id             VARCHAR(20) NOT NULL
        REFERENCES asset_master (asset_id) ON DELETE CASCADE,
    start_trade_seq      INTEGER NOT NULL,
    end_trade_seq        INTEGER NOT NULL,
    missing_trading_days INTEGER NOT NULL,
    CONSTRAINT pk_asset_missing_streak PRIMARY KEY (asset_id, start_trade_seq),
    CONSTRAINT ck_asset_missing_streak_range CHECK (start_trade_seq <= end_trade_seq),
    CONSTRAINT ck_asset_missing_streak_count CHECK (
        missing_trading_days = end_trade_seq - start_trade_seq + 1
    )
);

CREATE TABLE asset_availability_metadata (
    singleton    BOOLEAN PRIMARY KEY DEFAULT TRUE,
    status       VARCHAR(10) NOT NULL,
    refreshed_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT ck_asset_availability_metadata_singleton CHECK (singleton),
    CONSTRAINT ck_asset_availability_metadata_status CHECK (status IN ('READY', 'STALE'))
);

INSERT INTO asset_availability_metadata (singleton, status)
VALUES (TRUE, 'STALE');

COMMENT ON TABLE trading_calendar_ordinal IS
    'KRX 거래일의 오름차순 서수. 기간과 결측 구간의 교집합 거래일 수를 O(1)로 계산한다';
COMMENT ON TABLE asset_missing_streak IS
    'ETF·STOCK 실제 가격 범위 내의 종목별 최대 연속 결측 거래일 구간';
COMMENT ON TABLE asset_availability_metadata IS
    '종목 가용성 파생 데이터 상태. READY일 때만 결측 구간 기반 최적화 조회를 사용한다';

CREATE FUNCTION mark_asset_availability_metadata_stale()
RETURNS trigger
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
BEGIN
    UPDATE asset_availability_metadata
    SET status = 'STALE',
        refreshed_at = NULL
    WHERE singleton;
    RETURN NULL;
END;
$$;

-- 원본 또는 파생 데이터가 함수 밖에서 바뀌면 최적화 조회를 즉시 중단한다.
CREATE TRIGGER trg_asset_master_availability_stale
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON asset_master
FOR EACH STATEMENT EXECUTE FUNCTION mark_asset_availability_metadata_stale();

CREATE TRIGGER trg_daily_price_availability_stale
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON daily_price
FOR EACH STATEMENT EXECUTE FUNCTION mark_asset_availability_metadata_stale();

CREATE TRIGGER trg_trading_calendar_availability_stale
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON trading_calendar
FOR EACH STATEMENT EXECUTE FUNCTION mark_asset_availability_metadata_stale();

CREATE TRIGGER trg_trading_calendar_ordinal_availability_stale
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON trading_calendar_ordinal
FOR EACH STATEMENT EXECUTE FUNCTION mark_asset_availability_metadata_stale();

CREATE TRIGGER trg_asset_missing_streak_availability_stale
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON asset_missing_streak
FOR EACH STATEMENT EXECUTE FUNCTION mark_asset_availability_metadata_stale();

-- STALE 상태에서만 호출한다. PL/pgSQL로 격리해 READY 조회 계획에 대량 원본 검증 비용이 섞이지 않게 한다.
CREATE FUNCTION find_available_assets_fallback(
    p_type VARCHAR(20),
    p_codes VARCHAR(30)[],
    p_actual_start DATE,
    p_actual_end DATE,
    p_ffill_limit_days INTEGER
)
RETURNS TABLE(code VARCHAR(30), name VARCHAR(255))
LANGUAGE plpgsql
STABLE
SET search_path FROM CURRENT
AS $$
BEGIN
    RETURN QUERY
    WITH candidates AS (
        SELECT assets.asset_id,
               assets.symbol,
               assets.name AS asset_name
        FROM asset_master assets
        WHERE assets.type = p_type
          AND (p_codes IS NULL OR assets.symbol = ANY(p_codes))
          AND assets.data_start <= p_actual_start
          AND assets.data_end >= p_actual_end
          AND EXISTS (
              SELECT 1
              FROM daily_price seed
              WHERE seed.asset_id = assets.asset_id
                AND seed.trade_date <= p_actual_start
          )
    ),
    coverage AS (
        SELECT candidates.asset_id,
               prices.asset_id IS NULL AS missing,
               SUM(CASE WHEN prices.asset_id IS NOT NULL THEN 1 ELSE 0 END)
                   OVER (PARTITION BY candidates.asset_id ORDER BY calendar.trade_date) AS present_group
        FROM candidates
        CROSS JOIN (
            SELECT trade_date
            FROM trading_calendar
            WHERE trade_date BETWEEN p_actual_start AND p_actual_end
        ) calendar
        LEFT JOIN daily_price prices
          ON prices.asset_id = candidates.asset_id
         AND prices.trade_date = calendar.trade_date
    ),
    invalid_assets AS (
        SELECT asset_id
        FROM coverage
        WHERE missing
        GROUP BY asset_id, present_group
        HAVING COUNT(*) > p_ffill_limit_days
    )
    SELECT candidates.symbol,
           candidates.asset_name
    FROM candidates
    WHERE NOT EXISTS (
        SELECT 1
        FROM invalid_assets
        WHERE invalid_assets.asset_id = candidates.asset_id
    )
    ORDER BY candidates.asset_name, candidates.symbol;
END;
$$;

COMMENT ON FUNCTION find_available_assets_fallback(VARCHAR, VARCHAR[], DATE, DATE, INTEGER) IS
    '파생 메타데이터가 STALE일 때 원본 가격으로 종목 전체 기간 가용성을 검증한다';

CREATE FUNCTION refresh_asset_availability_metadata()
RETURNS void
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
    range_mismatch_count BIGINT;
BEGIN
    INSERT INTO asset_availability_metadata (singleton, status, refreshed_at)
    VALUES (TRUE, 'STALE', NULL)
    ON CONFLICT (singleton) DO UPDATE
    SET status = EXCLUDED.status,
        refreshed_at = EXCLUDED.refreshed_at;

    IF NOT EXISTS (SELECT 1 FROM trading_calendar) THEN
        RAISE EXCEPTION 'cannot refresh asset availability metadata: trading_calendar is empty';
    END IF;

    -- 파생 결측 구간이 원본 가격과 일치하려면 이 범위 불변식이 필요하다.
    -- 함수가 공개 재생성 진입점이므로 외부 스크립트를 거치지 않아도 스스로 검증한다.
    SELECT COUNT(*)
    INTO range_mismatch_count
    FROM asset_master assets
    LEFT JOIN (
        SELECT asset_id,
               MIN(trade_date) AS first_date,
               MAX(trade_date) AS last_date
        FROM daily_price
        GROUP BY asset_id
    ) prices ON prices.asset_id = assets.asset_id
    WHERE assets.type IN ('ETF', 'STOCK')
      AND (
          prices.asset_id IS NULL
          OR assets.data_start IS DISTINCT FROM prices.first_date
          OR assets.data_end IS DISTINCT FROM prices.last_date
      );

    IF range_mismatch_count > 0 THEN
        RAISE EXCEPTION
            'cannot refresh asset availability metadata: asset_master data range mismatch for % ETF/STOCK assets',
            range_mismatch_count;
    END IF;

    TRUNCATE TABLE asset_missing_streak, trading_calendar_ordinal;

    INSERT INTO trading_calendar_ordinal (trade_date, trade_seq)
    SELECT trade_date,
           (ROW_NUMBER() OVER (ORDER BY trade_date))::INTEGER
    FROM trading_calendar;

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
                   PARTITION BY asset_id
                   ORDER BY trade_seq
               ))::INTEGER AS streak_group
        FROM missing_days
    )
    INSERT INTO asset_missing_streak (
        asset_id,
        start_trade_seq,
        end_trade_seq,
        missing_trading_days
    )
    SELECT asset_id,
           MIN(trade_seq),
           MAX(trade_seq),
           COUNT(*)::INTEGER
    FROM grouped_missing_days
    GROUP BY asset_id, streak_group;

    UPDATE asset_availability_metadata
    SET status = 'READY',
        refreshed_at = CURRENT_TIMESTAMP
    WHERE singleton;
END;
$$;

COMMENT ON FUNCTION refresh_asset_availability_metadata() IS
    '가격·거래일 데이터셋 반입 후 거래일 서수와 ETF·STOCK 연속 결측 구간을 재생성한다';
