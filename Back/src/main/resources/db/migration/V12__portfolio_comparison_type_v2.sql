-- 계산 정책 v1.2: 같은 조건 비교를 사용자 기준선 제약 비교 3종으로 교체.
-- 무제약 최댓값(MAX_RETURN·MIN_MDD·MDD_DEFENSE)은 매수 후 보유 가치가 비중의 선형 결합이라
-- 항상 한 자산 100%가 나와 폐기했다. 옛 값은 v1.1 이전 실행이 저장한 비교 자식 행을 위해 허용 목록에 남긴다.
-- 기존 행의 값은 바뀌지 않으므로 데이터 이동은 없다.

ALTER TABLE portfolio DROP CONSTRAINT ck_portfolio_comparison_type;

ALTER TABLE portfolio ADD CONSTRAINT ck_portfolio_comparison_type CHECK (
    comparison_type IN (
        'SAME_RISK_MAX_RETURN', 'SAME_RETURN_MIN_RISK', 'NEAREST_BETTER',
        'MAX_RETURN', 'MIN_MDD', 'MDD_DEFENSE',
        'SAVED'
    )
);

COMMENT ON COLUMN portfolio.comparison_type IS
    'v1.2: SAME_RISK_MAX_RETURN / SAME_RETURN_MIN_RISK / NEAREST_BETTER · v1.1 이전 저장 데이터: MAX_RETURN / MIN_MDD / MDD_DEFENSE · SAVED';
