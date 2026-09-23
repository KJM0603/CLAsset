-- S15P21A607-226
-- 종목별 성과 분해 2테이블. result_interval_asset·result_asset_ratio 가 STOCK 으로 합산하던 것을
-- 실행 당시 담은 ETF·단일종목(stock_asset) 단위로 나눈다. 엔진 출력 타입과 1:1로 대응한다.
--
--   result_holding           ← BacktestResult.holdings  (전체 기간: 첫 거래일 ~ 마지막 거래일)
--   result_interval_holding  ← IntervalReport.holdings  (주요 변동 구간별)
--
-- 기준은 result_interval_asset 과 같다. start_ratio 는 포트폴리오 전체 대비 비중이라
-- 한 구간 종목 행의 start_ratio·contribution 합은 같은 구간 STOCK 행의 값과 같다.
-- 주식 안에는 매매가 없어 return_rate 는 가격 수익률이고 늘 정의된다(NOT NULL).
--
-- 사용자 실행 결과만 저장한다. 비교 결과(자식 Portfolio)는 종목 구성이 같고 자산군 금액만 달라
-- 저장하지 않는다. 이 기능 이전 결과에는 행이 없고, API 는 빈 배열로 응답한다.
--
-- 같은 종목이 두 번 담기면 엔진이 하나로 합친다. 그 행은 먼저 담긴 stock_asset 을 가리킨다.

CREATE TABLE result_holding (
    result_id BIGINT NOT NULL,
    stock_asset_id BIGINT NOT NULL,
    start_ratio NUMERIC(15,8) NOT NULL,
    return_rate NUMERIC(15,8) NOT NULL,
    contribution NUMERIC(15,8) NOT NULL,
    CONSTRAINT pk_result_holding PRIMARY KEY (result_id, stock_asset_id),
    CONSTRAINT fk_result_holding_result FOREIGN KEY (result_id) REFERENCES result (id),
    CONSTRAINT fk_result_holding_stock_asset FOREIGN KEY (stock_asset_id) REFERENCES stock_asset (id),
    CONSTRAINT ck_result_holding_ratio CHECK (start_ratio >= 0 AND start_ratio <= 1),
    CONSTRAINT ck_result_holding_return CHECK (return_rate >= -1)
);

COMMENT ON TABLE result_holding IS '전체 기간 종목별 성과 분해. 결과당 담은 ETF·단일종목 수만큼';
COMMENT ON COLUMN result_holding.stock_asset_id IS '실행 당시 담은 종목. 표시명·코드·유형은 stock_asset 에서 읽는다';
COMMENT ON COLUMN result_holding.start_ratio IS '첫 거래일 포트폴리오 전체 대비 비중 = 투자금 / 초기 투자금';
COMMENT ON COLUMN result_holding.return_rate IS '종목 전체 기간 가격 수익률';
COMMENT ON COLUMN result_holding.contribution IS '포트폴리오 전체 기간 수익률에 대한 기여. 리밸런싱 순유입은 뺀다';

CREATE TABLE result_interval_holding (
    interval_id BIGINT NOT NULL,
    stock_asset_id BIGINT NOT NULL,
    start_ratio NUMERIC(15,8) NOT NULL,
    return_rate NUMERIC(15,8) NOT NULL,
    contribution NUMERIC(15,8) NOT NULL,
    CONSTRAINT pk_result_interval_holding PRIMARY KEY (interval_id, stock_asset_id),
    CONSTRAINT fk_result_interval_holding_interval FOREIGN KEY (interval_id) REFERENCES result_interval (id),
    CONSTRAINT fk_result_interval_holding_stock_asset FOREIGN KEY (stock_asset_id) REFERENCES stock_asset (id),
    CONSTRAINT ck_result_interval_holding_ratio CHECK (start_ratio >= 0 AND start_ratio <= 1),
    CONSTRAINT ck_result_interval_holding_return CHECK (return_rate >= -1)
);

COMMENT ON TABLE result_interval_holding IS '구간별 종목 성과 분해. result_interval_asset 의 STOCK 행을 종목별로 나눈 것';
COMMENT ON COLUMN result_interval_holding.stock_asset_id IS '실행 당시 담은 종목';
COMMENT ON COLUMN result_interval_holding.start_ratio IS '구간 시작 시점 포트폴리오 전체 대비 비중';
COMMENT ON COLUMN result_interval_holding.return_rate IS '종목 구간 가격 수익률';
COMMENT ON COLUMN result_interval_holding.contribution IS '포트폴리오 구간 수익률에 대한 기여. 합 = 같은 구간 STOCK 기여';
