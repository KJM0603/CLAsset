-- k6 부하 측정이 만든 테스트 사용자와 그 아래 데이터를 지운다 (05 §20.3).
-- 대상: users.email LIKE 'k6-%@classet.invalid' (Infra/k6/backtest-flow.js setup 이 만든 계정)
-- FK 에 ON DELETE CASCADE 가 없어(V1·V3) 자식 → 부모 순으로 지운다. learning_* 만 cascade (V9·V10).
-- V8 트리거 trg_result_issue_contract_immutable 은 UPDATE 만 막으므로 DELETE 에 영향 없다.
-- 실행: docker compose ... exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < Infra/k6/cleanup.sql
BEGIN;

CREATE TEMP TABLE k6_u AS SELECT id FROM users WHERE email LIKE 'k6-%@classet.invalid';
CREATE TEMP TABLE k6_p AS SELECT id FROM portfolio WHERE user_id IN (SELECT id FROM k6_u);
CREATE TEMP TABLE k6_r AS SELECT id FROM result WHERE portfolio_id IN (SELECT id FROM k6_p);
CREATE TEMP TABLE k6_i AS SELECT id FROM result_interval WHERE result_id IN (SELECT id FROM k6_r);

SELECT (SELECT count(*) FROM k6_u) AS users,
       (SELECT count(*) FROM k6_p) AS portfolios,
       (SELECT count(*) FROM k6_r) AS results,
       (SELECT count(*) FROM result_daily_value WHERE result_id IN (SELECT id FROM k6_r)) AS daily_values;

DELETE FROM result_interval_type  WHERE interval_id  IN (SELECT id FROM k6_i);
DELETE FROM result_interval_asset WHERE interval_id  IN (SELECT id FROM k6_i);
DELETE FROM result_interval       WHERE id           IN (SELECT id FROM k6_i);
DELETE FROM result_asset_ratio    WHERE result_id    IN (SELECT id FROM k6_r);
DELETE FROM result_daily_value    WHERE result_id    IN (SELECT id FROM k6_r);
DELETE FROM result                WHERE id           IN (SELECT id FROM k6_r);
DELETE FROM stock_asset           WHERE portfolio_id IN (SELECT id FROM k6_p);
-- 비교 포트폴리오(자식)가 사용자 포트폴리오(부모)를 참조하므로 자식 먼저
DELETE FROM portfolio             WHERE id IN (SELECT id FROM k6_p) AND parent_portfolio_id IS NOT NULL;
DELETE FROM portfolio             WHERE id IN (SELECT id FROM k6_p);
DELETE FROM learning_progress     WHERE user_id IN (SELECT id FROM k6_u);
DELETE FROM users                 WHERE id IN (SELECT id FROM k6_u);

-- 남은 것이 있으면 전부 0 이어야 한다
SELECT (SELECT count(*) FROM users WHERE email LIKE 'k6-%@classet.invalid') AS users_left,
       (SELECT count(*) FROM portfolio WHERE user_id NOT IN (SELECT id FROM users)) AS orphan_portfolio,
       (SELECT count(*) FROM result WHERE portfolio_id NOT IN (SELECT id FROM portfolio)) AS orphan_result,
       (SELECT count(*) FROM result_daily_value WHERE result_id NOT IN (SELECT id FROM result)) AS orphan_daily;

COMMIT;
