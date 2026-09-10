-- PostgreSQL 17 / S15P21A607-81
-- API v6 10.2 확정: 현금 이자 기준을 CD 91일물 → 한국은행 콜금리(1일, 전체거래)로 교체한다.
--
-- 1) 컬럼명을 소스 중립(annual_rate)으로 바꾼다. 기준 금리 이름을 컬럼명에 박아 두면(cd91_rate)
--    기준이 바뀔 때마다 스키마가 따라 바뀐다. 어떤 금리인지는 코멘트와 데이터 버전
--    (data_version.financial_data_version · 백필 version.json)에 남긴다.
--    RENAME COLUMN 은 CHECK 제약(ck_cash_rate_range)의 참조 컬럼도 자동으로 따라간다.
--
-- 2) 옛 CD91 값이 콜금리로 조용히 해석되는 것을 막는다. cash_rate 행에는 출처·버전이 없어
--    실행 시 구분할 수 없으므로, data_version 이 콜금리 버전(krx-2026-09-09 이후)임을 증명하지
--    못하면 cash_rate 를 비운다. 콜금리 이전 데이터셋(krx-2026-09-07.v1 = CD91)이 적재돼 있으면
--    data_version 행도 지운다 — cash_rate 가 빈 DB는 어떤 데이터셋 버전도 아니다.
--    이후 반입 게이트가 krx-2026-09-09.v1 이상을 4파일 + data_version 한 트랜잭션으로 재적재한다.
--    운영 DB는 이 시점에 비어 있어(첫 반입 이전) 영향이 없고, v1 을 로컬에 \copy 한 개발 DB만 비워진다.
--    데이터셋 버전 형식 krx-YYYY-MM-DD.vN 은 날짜가 고정폭이라 문자열 비교로 날짜 순서를 판정할 수 있다.

ALTER TABLE cash_rate RENAME COLUMN cd91_rate TO annual_rate;

COMMENT ON TABLE cash_rate IS '현금 자산의 이자 계산 기준 금리 (계산 정책 §3). 한국은행 ECOS 콜금리(1일, 전체거래)';
COMMENT ON COLUMN cash_rate.annual_rate IS 'ECOS 817Y002 / 010101000 콜금리(1일, 전체거래). 연율 소수, 세전. 0.0213 = 연 2.13%';

-- 콜금리 버전이 적재됐다는 증명(data_version ≥ krx-2026-09-09)이 없으면 금리를 전부 비운다
DELETE FROM cash_rate
WHERE NOT EXISTS (
    SELECT 1 FROM data_version WHERE financial_data_version >= 'krx-2026-09-09'
);

-- 콜금리 이전 데이터셋 표식은 지운다. 남겨 두면 Result 에 옛 버전이 찍히고 cash_rate 는 비어 있는 모순이 생긴다
DELETE FROM data_version WHERE financial_data_version < 'krx-2026-09-09';
