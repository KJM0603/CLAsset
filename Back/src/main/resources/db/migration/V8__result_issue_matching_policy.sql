-- Result가 사용한 이슈 매칭 알고리즘을 데이터 버전과 함께 재현한다.
ALTER TABLE result
    ADD COLUMN matching_policy_version VARCHAR(100) NOT NULL DEFAULT 'DATE_OVERLAP_V1';

COMMENT ON COLUMN result.matching_policy_version IS '결과 이슈 매칭 정책 버전. MVP는 DATE_OVERLAP_V1';

CREATE OR REPLACE FUNCTION prevent_result_issue_contract_change()
RETURNS trigger AS $$
BEGIN
    IF OLD.issue_data_version IS NOT NULL
       AND NEW.issue_data_version IS DISTINCT FROM OLD.issue_data_version THEN
        RAISE EXCEPTION 'result.issue_data_version is immutable once pinned';
    END IF;
    IF NEW.matching_policy_version IS DISTINCT FROM OLD.matching_policy_version THEN
        RAISE EXCEPTION 'result.matching_policy_version is immutable';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_result_issue_contract_immutable
BEFORE UPDATE OF issue_data_version, matching_policy_version ON result
FOR EACH ROW EXECUTE FUNCTION prevent_result_issue_contract_change();
