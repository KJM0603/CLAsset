package com.classet.result.dto;

/**
 * 백테스트 실행 당시 고정된 데이터와 계산 정책 버전이다.
 *
 * @param financialDataVersion 금융 데이터 버전
 * @param calculationPolicyVersion 계산 정책 버전
 * @param issueDataVersion 경제 이슈 데이터 버전. 실행 시점에 고정되지 않았다면 null
 */
public record ResultVersionResponse(
        String financialDataVersion,
        String calculationPolicyVersion,
        String issueDataVersion,
        @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
        CalculationPolicyResponse calculationPolicy
) {
    public ResultVersionResponse(String financialDataVersion, String calculationPolicyVersion, String issueDataVersion) {
        this(financialDataVersion, calculationPolicyVersion, issueDataVersion, CalculationPolicyResponse.fromId(null));
    }
}
