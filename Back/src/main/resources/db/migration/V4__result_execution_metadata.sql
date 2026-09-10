-- API v6: 실행 당시 데이터와 계산 정책 버전을 Result에 고정해 과거 결과를 재현한다.
-- 기존 Result에는 당시 버전을 안전하게 추정할 수 없으므로 새 컬럼은 nullable로 추가한다.

ALTER TABLE result
    ADD COLUMN financial_data_version VARCHAR(100),
    ADD COLUMN calculation_policy_version VARCHAR(100),
    ADD COLUMN issue_data_version VARCHAR(100);

COMMENT ON COLUMN result.financial_data_version IS '실행 당시 검증된 금융 데이터 버전';
COMMENT ON COLUMN result.calculation_policy_version IS '실행 당시 계산 정책 버전';
COMMENT ON COLUMN result.issue_data_version IS '실행 당시 또는 최초 이슈 조회 시 한 번 고정한 경제 이슈 데이터 버전';
