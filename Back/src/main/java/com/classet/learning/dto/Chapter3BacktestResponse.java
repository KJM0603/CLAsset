package com.classet.learning.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Schema(name = "Chapter3BacktestResponse", description = "Chapter 3 비저장 백테스트 실행 결과")
public record Chapter3BacktestResponse(
        ScenarioResponse scenario,
        AllocationResponse allocation,
        ResultResponse result,
        GraphResponse graph,
        List<ComparisonResponse> comparisons
) {
    public Chapter3BacktestResponse {
        comparisons = List.copyOf(comparisons);
    }

    @Schema(name = "Chapter3BacktestScenarioResponse", description = "실행에 적용된 시나리오 조건")
    public record ScenarioResponse(
            String scenarioId,
            String title,
            LocalDate decisionDate,
            String decisionPointLabel,
            LocalDate startDate,
            LocalDate endDate,
            long totalAmount,
            String currency
    ) {
    }

    @Schema(name = "Chapter3BacktestAllocationResponse", description = "사용자가 요청한 자산 배분")
    public record AllocationResponse(
            List<AssetResponse> assets,
            List<AssetClassAllocationResponse> assetClassAllocations
    ) {
        public AllocationResponse {
            assets = List.copyOf(assets);
            assetClassAllocations = List.copyOf(assetClassAllocations);
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(
            name = "Chapter3BacktestAssetResponse",
            description = "요청 자산 한 건. BOND/GOLD/CASH는 code와 name을 반환하지 않습니다.")
    public record AssetResponse(
            String type,
            String code,
            String name,
            long amount
    ) {
    }

    @Schema(name = "Chapter3BacktestAssetClassAllocationResponse")
    public record AssetClassAllocationResponse(
            String type,
            long amount,
            BigDecimal ratio
    ) {
    }

    @Schema(name = "Chapter3BacktestResultResponse", description = "사용자 전략 계산 결과")
    public record ResultResponse(
            LocalDate actualStartDate,
            LocalDate actualEndDate,
            long finalValue,
            BigDecimal returnRate,
            BigDecimal maxDrawdown,
            List<AssetClassRatioResponse> endAssetRatios,
            VersionResponse versions
    ) {
        public ResultResponse {
            endAssetRatios = List.copyOf(endAssetRatios);
        }
    }

    @Schema(name = "Chapter3BacktestAssetClassRatioResponse")
    public record AssetClassRatioResponse(
            String type,
            BigDecimal ratio
    ) {
    }

    @Schema(name = "Chapter3BacktestVersionResponse")
    public record VersionResponse(
            String financialDataVersion,
            String calculationPolicyVersion,
            @JsonInclude(JsonInclude.Include.NON_NULL)
            com.classet.result.dto.CalculationPolicyResponse calculationPolicy
    ) {
        public VersionResponse(String financialDataVersion, String calculationPolicyVersion) {
            this(financialDataVersion, calculationPolicyVersion,
                    com.classet.result.dto.CalculationPolicyResponse.fromId(null));
        }
    }

    @Schema(name = "Chapter3BacktestGraphResponse", description = "사용자 전략의 전체 평가일 가치 그래프")
    public record GraphResponse(
            String currency,
            LocalDate actualStartDate,
            LocalDate actualEndDate,
            List<GraphPointResponse> points
    ) {
        public GraphResponse {
            points = List.copyOf(points);
        }
    }

    @Schema(name = "Chapter3BacktestGraphPointResponse")
    public record GraphPointResponse(
            LocalDate date,
            long value
    ) {
    }

    @Schema(name = "Chapter3BacktestComparisonResponse", description = "Chapter 3 고정 비교 전략 계산 결과")
    public record ComparisonResponse(
            String comparisonType,
            String name,
            List<AssetClassAllocationResponse> assetClassAllocations,
            ComparisonResultResponse result
    ) {
        public ComparisonResponse {
            assetClassAllocations = List.copyOf(assetClassAllocations);
        }
    }

    @Schema(name = "Chapter3BacktestComparisonResultResponse")
    public record ComparisonResultResponse(
            long finalValue,
            BigDecimal returnRate,
            BigDecimal maxDrawdown
    ) {
    }
}
