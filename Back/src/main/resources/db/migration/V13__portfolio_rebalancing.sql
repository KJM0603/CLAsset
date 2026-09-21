-- 계산 정책 v1.3: 정기 리밸런싱(없음·분기·연)과 "같은 배분, 리밸런싱만 다르게" 비교(REBALANCING_TOGGLE).
-- portfolio.rebalancing은 실행 설정의 일부다. 비교 자식도 자기 정책을 갖는다(격자 3종은 부모와 같고, 토글은 반대).
-- 비교 그래프 재계산(ComparisonGraphService)이 이 값으로 spec을 복원하므로 반드시 저장한다.
-- 기존 행은 모두 매수 후 보유였으므로 DEFAULT 'NONE'으로 채운다. 데이터 이동은 없다.

ALTER TABLE portfolio
    ADD COLUMN rebalancing VARCHAR(20) NOT NULL DEFAULT 'NONE';

ALTER TABLE portfolio ADD CONSTRAINT ck_portfolio_rebalancing CHECK (
    rebalancing IN ('NONE', 'QUARTERLY', 'ANNUAL')
);

COMMENT ON COLUMN portfolio.rebalancing IS
    '정기 리밸런싱 정책. NONE(매수 후 보유) / QUARTERLY(3개월) / ANNUAL(12개월). 시작일 기준 경과 개월, 자산군 4개 초기 비중 복원';

-- 리밸런싱 실행 횟수와 누적 매매금액. v1.3 이전 결과는 NULL(계산되지 않음), v1.3 이후 없음 정책은 0.
ALTER TABLE result
    ADD COLUMN rebalance_count INTEGER,
    ADD COLUMN rebalance_turnover BIGINT;

ALTER TABLE result ADD CONSTRAINT ck_result_rebalance CHECK (
    (rebalance_count IS NULL) = (rebalance_turnover IS NULL)
    AND (rebalance_count IS NULL OR (rebalance_count >= 0 AND rebalance_turnover >= 0))
);

COMMENT ON COLUMN result.rebalance_count IS '리밸런싱 실행 횟수. v1.3 이전 결과는 NULL';
COMMENT ON COLUMN result.rebalance_turnover IS '누적 매매금액(원). 리밸런싱마다 자산군별 |변동액| 합의 절반을 누적. v1.3 이전 결과는 NULL';

-- 비교 유형 허용 목록에 REBALANCING_TOGGLE 추가 (V12 방식: 제약 재생성, 옛 값 유지)
ALTER TABLE portfolio DROP CONSTRAINT ck_portfolio_comparison_type;

ALTER TABLE portfolio ADD CONSTRAINT ck_portfolio_comparison_type CHECK (
    comparison_type IN (
        'SAME_RISK_MAX_RETURN', 'SAME_RETURN_MIN_RISK', 'NEAREST_BETTER', 'REBALANCING_TOGGLE',
        'MAX_RETURN', 'MIN_MDD', 'MDD_DEFENSE',
        'SAVED'
    )
);

COMMENT ON COLUMN portfolio.comparison_type IS
    'v1.2: SAME_RISK_MAX_RETURN / SAME_RETURN_MIN_RISK / NEAREST_BETTER · v1.3: REBALANCING_TOGGLE · v1.1 이전 저장 데이터: MAX_RETURN / MIN_MDD / MDD_DEFENSE · SAVED';
