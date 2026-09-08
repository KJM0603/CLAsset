-- PostgreSQL 17 / S15P21A607-61
-- 계산 정책 v1.1 §8 데이터 계약. 백테스트 계산 엔진의 SPI 3종
-- (PriceProvider · TradingCalendar · CashRateProvider)이 읽는 입력 테이블이다.
--
-- 이 파일은 스키마만 만든다. 실제 데이터(가격 285만 행)는 Flyway가 아니라
-- 반입 게이트에서 psql \copy 로 적재한다. 마이그레이션에 대량 INSERT 를 담으면
-- 배포 헬스체크 게이트(120초)를 넘긴다.
--
-- 적재 순서: asset_master → daily_price (FK) → trading_calendar → cash_rate → data_version

CREATE TABLE asset_master (
    asset_id    VARCHAR(20) PRIMARY KEY,
    type        VARCHAR(20)  NOT NULL,
    name        VARCHAR(255) NOT NULL,
    symbol      VARCHAR(30)  NOT NULL,
    listed_date DATE,
    description TEXT,
    data_start  DATE NOT NULL,
    data_end    DATE NOT NULL,
    CONSTRAINT uq_asset_master_symbol UNIQUE (symbol),
    CONSTRAINT ck_asset_master_type CHECK (
        type IN ('ETF', 'STOCK', 'BOND_REP', 'GOLD_REP')
    ),
    CONSTRAINT ck_asset_master_range CHECK (data_start <= data_end)
);

-- 리허설 종목 조회(API v4 6.1)의 "분석 시작일 기준 선택 가능 목록" 경로.
-- type 으로 좁히고 data_start 로 범위 판정한다
CREATE INDEX idx_asset_master_type_start ON asset_master (type, data_start);

COMMENT ON TABLE asset_master IS '가격 시계열 마스터. 사용자 선택 종목과 채권·금 대표 시계열을 함께 담는다';
COMMENT ON COLUMN asset_master.asset_id IS '시계열 식별자. 종목은 단축코드, 대표 시계열은 BOND_REP / GOLD_REP';
COMMENT ON COLUMN asset_master.type IS 'ETF / STOCK / BOND_REP / GOLD_REP';
COMMENT ON COLUMN asset_master.symbol IS 'API code. 앞자리 0을 보존하는 문자열, 대표 시계열은 KTB-TR / KRX-GOLD-1KG';
COMMENT ON COLUMN asset_master.listed_date IS 'KIND 상장일. 화면 표시용이며 선택 차단 판정에는 쓰지 않는다. 대표 시계열은 NULL';
COMMENT ON COLUMN asset_master.description IS '업종·주요제품 또는 ETF 분류명. 대표 시계열은 NULL';
COMMENT ON COLUMN asset_master.data_start IS '실제 가격 데이터 첫날. 룩어헤드 차단 판정 기준은 상장일이 아니라 이 값이다 (계산 정책 §7)';
COMMENT ON COLUMN asset_master.data_end IS '실제 가격 데이터 마지막날';

CREATE TABLE daily_price (
    asset_id   VARCHAR(20)   NOT NULL,
    trade_date DATE          NOT NULL,
    close_adj  NUMERIC(18, 6) NOT NULL,
    -- 조회는 항상 "한 자산의 기간 구간"이라 PK 순서가 곧 스캔 순서다
    CONSTRAINT pk_daily_price PRIMARY KEY (asset_id, trade_date),
    CONSTRAINT fk_daily_price_asset FOREIGN KEY (asset_id) REFERENCES asset_master (asset_id),
    CONSTRAINT ck_daily_price_positive CHECK (close_adj > 0)
);

COMMENT ON TABLE daily_price IS '일별 가격 시계열. 채권·금 대표 시계열도 한 시리즈로 함께 적재한다';
COMMENT ON COLUMN daily_price.close_adj IS '수정종가(분할·병합 조정, 배당 미포함). 채권은 총수익지수, 금은 원/g';

CREATE TABLE trading_calendar (
    trade_date DATE PRIMARY KEY
);

COMMENT ON TABLE trading_calendar IS 'KRX 거래일. 모든 시계열 정렬의 기준 축이며 임시휴장을 반영한다 (계산 정책 §1)';

CREATE TABLE cash_rate (
    rate_date DATE PRIMARY KEY,
    cd91_rate NUMERIC(9, 6) NOT NULL,
    CONSTRAINT ck_cash_rate_range CHECK (cd91_rate >= 0 AND cd91_rate < 1)
);

COMMENT ON TABLE cash_rate IS '현금 자산의 이자 계산 기준 금리 (계산 정책 §3)';
COMMENT ON COLUMN cash_rate.cd91_rate IS 'ECOS CD 91일물 고시금리. 연율 소수, 세전. 0.0213 = 연 2.13%';

-- 재현성 계약. 어떤 데이터 버전으로 계산했는지 남겨야
-- "같은 입력 = 같은 결과"를 판정하고, 저장하지 않은 시계열을 안전하게 재계산할 수 있다.
-- (계산 정책 §11 · 인프라 01 §7 "스키마 버전과 데이터 버전의 요구 관계")
CREATE TABLE data_version (
    id                     SMALLINT PRIMARY KEY DEFAULT 1,
    financial_data_version VARCHAR(50) NOT NULL,
    universe_version       VARCHAR(50) NOT NULL,
    collect_start          DATE NOT NULL,
    support_end            DATE NOT NULL,
    series_count           INTEGER NOT NULL,
    price_rows             BIGINT NOT NULL,
    loaded_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_data_version_single_row CHECK (id = 1),
    CONSTRAINT ck_data_version_counts CHECK (series_count > 0 AND price_rows > 0)
);

COMMENT ON TABLE data_version IS '현재 적재된 가격 데이터셋의 버전. 항상 1행만 존재한다';
COMMENT ON COLUMN data_version.financial_data_version IS '백필 산출물 version.json 의 financialDataVersion. 예: krx-2026-09-07.v1';
COMMENT ON COLUMN data_version.universe_version IS '종목 유니버스 버전. 목록 확대·축소 시 바뀐다';
COMMENT ON COLUMN data_version.collect_start IS '수집 시작일. 지원 시작일보다 앞선다 (엔진 직전값 시드용 버퍼)';
COMMENT ON COLUMN data_version.support_end IS '지원 기간 끝. 과거 고정이라 증분 배치가 없다';
