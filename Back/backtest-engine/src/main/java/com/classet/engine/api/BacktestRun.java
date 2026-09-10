package com.classet.engine.api;

import java.util.List;

/**
 * 사용자 결과 + 같은 조건 비교(시스템 계산 3종, 조건 미충족 시 일부 생략 가능).
 *
 * @param user 사용자 배분 결과
 * @param comparisons MAX_RETURN·MIN_MDD·MDD_DEFENSE 순. 사용자 MDD가 0이면 MDD_DEFENSE는 없다
 * @param calculationPolicyVersion 이 실행에 적용된 계산 정책 버전. Result의 {@code calculation_policy_version}에
 *                                 그대로 저장한다 (API v6 1.7). 값은 {@link EngineConfig#calculationPolicyVersion()}
 */
public record BacktestRun(
        BacktestResult user,
        List<ComparisonResult> comparisons,
        String calculationPolicyVersion
) {
}
