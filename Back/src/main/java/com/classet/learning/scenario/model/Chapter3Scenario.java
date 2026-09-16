package com.classet.learning.scenario.model;

import java.time.LocalDate;
import java.util.List;

public record Chapter3Scenario(
        String scenarioId,
        String title,
        LocalDate decisionDate,
        String decisionPoint,
        String decisionPointLabel,
        InvestmentPeriod investmentPeriod,
        long totalAmount,
        String currency,
        List<String> concepts,
        String introduction,
        List<EconomicIssue> economicIssues,
        List<String> marketConditions,
        InvestmentPolicy investmentPolicy,
        AllocationRules allocationRules,
        List<String> defaultComparisonStockCodes,
        List<ComparisonStrategy> comparisonStrategies
) {

    public record InvestmentPeriod(
            LocalDate startDate,
            LocalDate endDate
    ) {
    }

    public record EconomicIssue(
            String title,
            String description
    ) {
    }

    public record InvestmentPolicy(
            String investmentMethod,
            String investmentMethodLabel,
            String holdingMethod,
            String holdingMethodLabel,
            boolean rebalancing,
            List<String> allowedAssetTypes
    ) {
    }

    public record AllocationRules(
            long amountUnit,
            long minimumSecurityAmount,
            Integer maximumSecurityCount,
            boolean duplicateCodeAllowed,
            boolean zeroAmountSecurityIncluded,
            long requiredTotalAmount
    ) {
    }

    /** Chapter 3 결과 화면에 고정 노출하는 비교 전략 설정. */
    public record ComparisonStrategy(
            String comparisonType,
            String name,
            int stockPercent,
            int bondPercent,
            int goldPercent,
            int cashPercent
    ) {
        public long totalPercent() {
            return (long) stockPercent + bondPercent + goldPercent + cashPercent;
        }
    }
}
