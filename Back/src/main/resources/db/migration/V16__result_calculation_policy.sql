-- No default/backfill: historical executions have not been audited individually.
ALTER TABLE result ADD COLUMN calculation_policy_id VARCHAR(100);
COMMENT ON COLUMN result.calculation_policy_id IS
    'Immutable calculation policy ID recorded by the executor; NULL means unknown, not current policy';
