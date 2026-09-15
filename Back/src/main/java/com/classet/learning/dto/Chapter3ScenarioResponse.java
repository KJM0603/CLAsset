package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

@Schema(description = "Chapter 3 시나리오와 고정 투자 조건")
public record Chapter3ScenarioResponse(
        @Schema(description = "시나리오 식별자", example = "SCENARIO_01")
        String scenarioId,
        @Schema(description = "시나리오 제목", example = "코로나 시대, 네 번의 선택")
        String title,
        @Schema(description = "투자 판단 기준 날짜", type = "string", format = "date", example = "2020-02-18")
        LocalDate decisionDate,
        @Schema(description = "투자 판단 시점 코드", example = "MARKET_CLOSE")
        String decisionPoint,
        @Schema(description = "투자 판단 시점 표시 문구", example = "2020년 2월 18일 장 마감")
        String decisionPointLabel,
        @Schema(description = "고정 투자 기간")
        InvestmentPeriodResponse investmentPeriod,
        @Schema(description = "고정 초기 투자금(원)", example = "10000000")
        long totalAmount,
        @Schema(description = "통화 코드", example = "KRW")
        String currency,
        @Schema(description = "주요 학습 개념")
        List<String> concepts,
        @Schema(description = "시나리오 도입 문구")
        String introduction,
        @Schema(description = "당시 사회·경제 상황")
        List<EconomicIssueResponse> economicIssues,
        @Schema(description = "당시 확인된 시장 조건")
        List<String> marketConditions,
        @Schema(description = "사용자가 변경할 수 없는 운용 조건")
        InvestmentPolicyResponse investmentPolicy,
        @Schema(description = "자산 배분 입력 규칙")
        AllocationRulesResponse allocationRules
) {

    public record InvestmentPeriodResponse(
            @Schema(description = "투자 시작일", type = "string", format = "date", example = "2020-02-19")
            LocalDate startDate,
            @Schema(description = "투자 종료일", type = "string", format = "date", example = "2020-03-23")
            LocalDate endDate
    ) {
    }

    public record EconomicIssueResponse(
            @Schema(description = "경제 이슈 제목")
            String title,
            @Schema(description = "경제 이슈 설명")
            String description
    ) {
    }

    public record InvestmentPolicyResponse(
            @Schema(description = "투자 방식 코드", example = "LUMP_SUM")
            String investmentMethod,
            @Schema(description = "투자 방식 표시 문구", example = "시작일 일시 투자")
            String investmentMethodLabel,
            @Schema(description = "보유 방식 코드", example = "BUY_AND_HOLD")
            String holdingMethod,
            @Schema(description = "보유 방식 표시 문구", example = "매수 후 보유")
            String holdingMethodLabel,
            @Schema(description = "리밸런싱 여부", example = "false")
            boolean rebalancing,
            @Schema(description = "허용 자산 유형")
            List<String> allowedAssetTypes
    ) {
    }

    public record AllocationRulesResponse(
            @Schema(description = "입력 금액 단위(원)", example = "10000")
            long amountUnit,
            @Schema(description = "종목별 최소 입력 금액(원)", example = "10000")
            long minimumSecurityAmount,
            @Schema(description = "최대 선택 종목 수. null이면 제한 없음", nullable = true)
            Integer maximumSecurityCount,
            @Schema(description = "동일 종목 코드 중복 허용 여부", example = "false")
            boolean duplicateCodeAllowed,
            @Schema(description = "0원 종목 포함 여부", example = "false")
            boolean zeroAmountSecurityIncluded,
            @Schema(description = "배분 합계로 요구되는 금액(원)", example = "10000000")
            long requiredTotalAmount
    ) {
    }
}
