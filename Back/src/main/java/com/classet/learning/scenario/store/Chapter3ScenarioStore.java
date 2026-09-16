package com.classet.learning.scenario.store;

import com.classet.learning.exception.LearningContentDataException;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.Chapter3Scenario.AllocationRules;
import com.classet.learning.scenario.model.Chapter3Scenario.ComparisonStrategy;
import com.classet.learning.scenario.model.Chapter3Scenario.EconomicIssue;
import com.classet.learning.scenario.model.Chapter3Scenario.InvestmentPeriod;
import com.classet.learning.scenario.model.Chapter3Scenario.InvestmentPolicy;
import com.classet.learning.scenario.model.Chapter3ScenarioCatalog;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDate;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

@Component
public class Chapter3ScenarioStore {

    private static final List<String> COMPARISON_ORDER = List.of(
            "CONSERVATIVE", "MODERATE", "GROWTH", "AGGRESSIVE");

    private final Map<String, Chapter3Scenario> scenarios;

    public Chapter3ScenarioStore(
            ObjectMapper objectMapper,
            @Value("${learning.json.chapter3-scenarios-path}") Resource scenarioResource
    ) {
        Chapter3ScenarioCatalog catalog = read(objectMapper, scenarioResource);
        this.scenarios = indexScenarios(catalog);
    }

    public Chapter3Scenario findScenario(String scenarioId) {
        return scenarios.get(scenarioId);
    }

    private Chapter3ScenarioCatalog read(ObjectMapper objectMapper, Resource resource) {
        try (InputStream inputStream = resource.getInputStream()) {
            return objectMapper.readerFor(Chapter3ScenarioCatalog.class)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .with(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
                    .with(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
                    .readValue(inputStream);
        } catch (IOException exception) {
            throw new LearningContentDataException(
                    "Chapter 3 시나리오를 읽을 수 없습니다: " + resource.getDescription(), exception);
        }
    }

    private Map<String, Chapter3Scenario> indexScenarios(Chapter3ScenarioCatalog catalog) {
        if (catalog == null || catalog.scenarios() == null || catalog.scenarios().isEmpty()) {
            throw new LearningContentDataException("Chapter 3 시나리오 목록이 비어 있습니다.");
        }

        Map<String, Chapter3Scenario> indexed = new LinkedHashMap<>();
        for (Chapter3Scenario scenario : catalog.scenarios()) {
            validateScenario(scenario);
            if (indexed.putIfAbsent(scenario.scenarioId(), scenario) != null) {
                throw new LearningContentDataException(
                        "Chapter 3 시나리오 ID가 중복되었습니다: " + scenario.scenarioId());
            }
        }
        return Collections.unmodifiableMap(indexed);
    }

    private void validateScenario(Chapter3Scenario scenario) {
        if (scenario == null
                || isBlank(scenario.scenarioId())
                || isBlank(scenario.title())
                || scenario.decisionDate() == null
                || isBlank(scenario.decisionPoint())
                || isBlank(scenario.decisionPointLabel())
                || scenario.investmentPeriod() == null
                || scenario.totalAmount() <= 0
                || isBlank(scenario.currency())
                || invalidStrings(scenario.concepts())
                || isBlank(scenario.introduction())
                || scenario.economicIssues() == null
                || scenario.economicIssues().isEmpty()
                || invalidStrings(scenario.marketConditions())
                || scenario.investmentPolicy() == null
                || scenario.allocationRules() == null
                || scenario.defaultComparisonStockCodes() == null
                || scenario.comparisonStrategies() == null) {
            throw new LearningContentDataException(
                    "Chapter 3 시나리오의 필수 데이터가 누락되었거나 올바르지 않습니다.");
        }

        validatePeriod(scenario.decisionDate(), scenario.investmentPeriod());
        validateEconomicIssues(scenario.economicIssues());
        validateInvestmentPolicy(scenario.investmentPolicy());
        validateAllocationRules(scenario.totalAmount(), scenario.allocationRules());
        validateDefaultComparisonStocks(scenario.defaultComparisonStockCodes());
        validateComparisonStrategies(scenario.comparisonStrategies());
    }

    private void validatePeriod(LocalDate decisionDate, InvestmentPeriod period) {
        if (period.startDate() == null
                || period.endDate() == null
                || !decisionDate.isBefore(period.startDate())
                || !period.startDate().isBefore(period.endDate())) {
            throw new LearningContentDataException("Chapter 3 시나리오의 투자 기간이 올바르지 않습니다.");
        }
    }

    private void validateDefaultComparisonStocks(List<String> codes) {
        if (codes.size() != 5
                || codes.stream().anyMatch(this::isBlank)
                || Set.copyOf(codes).size() != codes.size()) {
            throw new LearningContentDataException(
                    "Chapter 3 기본 비교 종목은 중복되지 않은 코드 5개여야 합니다.");
        }
    }

    private void validateEconomicIssues(List<EconomicIssue> economicIssues) {
        boolean invalid = economicIssues.stream().anyMatch(issue ->
                issue == null || isBlank(issue.title()) || isBlank(issue.description()));
        if (invalid) {
            throw new LearningContentDataException("Chapter 3 시나리오의 경제 이슈가 올바르지 않습니다.");
        }
    }

    private void validateInvestmentPolicy(InvestmentPolicy policy) {
        if (isBlank(policy.investmentMethod())
                || isBlank(policy.investmentMethodLabel())
                || isBlank(policy.holdingMethod())
                || isBlank(policy.holdingMethodLabel())
                || invalidStrings(policy.allowedAssetTypes())
                || Set.copyOf(policy.allowedAssetTypes()).size() != policy.allowedAssetTypes().size()) {
            throw new LearningContentDataException("Chapter 3 시나리오의 투자 정책이 올바르지 않습니다.");
        }
    }

    private void validateAllocationRules(long totalAmount, AllocationRules rules) {
        if (rules.amountUnit() <= 0
                || rules.minimumSecurityAmount() <= 0
                || rules.minimumSecurityAmount() % rules.amountUnit() != 0
                || (rules.maximumSecurityCount() != null && rules.maximumSecurityCount() <= 0)
                || rules.requiredTotalAmount() != totalAmount
                || rules.requiredTotalAmount() % rules.amountUnit() != 0) {
            throw new LearningContentDataException("Chapter 3 시나리오의 자산 배분 규칙이 올바르지 않습니다.");
        }
    }

    private void validateComparisonStrategies(List<ComparisonStrategy> strategies) {
        if (strategies.size() != COMPARISON_ORDER.size()) {
            throw new LearningContentDataException("Chapter 3 비교 전략은 정확히 4개여야 합니다.");
        }
        for (int index = 0; index < strategies.size(); index++) {
            ComparisonStrategy strategy = strategies.get(index);
            if (strategy == null
                    || isBlank(strategy.comparisonType())
                    || isBlank(strategy.name())
                    || !COMPARISON_ORDER.get(index).equals(strategy.comparisonType())
                    || strategy.stockPercent() < 0
                    || strategy.bondPercent() < 0
                    || strategy.goldPercent() < 0
                    || strategy.cashPercent() < 0
                    || strategy.totalPercent() != 100) {
                throw new LearningContentDataException("Chapter 3 비교 전략 설정이 올바르지 않습니다.");
            }
        }
    }

    private boolean invalidStrings(List<String> values) {
        return values == null || values.isEmpty() || values.stream().anyMatch(this::isBlank);
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
