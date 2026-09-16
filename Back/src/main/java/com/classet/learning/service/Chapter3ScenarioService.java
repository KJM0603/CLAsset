package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3ScenarioResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.AllocationRulesResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.EconomicIssueResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.InvestmentPeriodResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.InvestmentPolicyResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class Chapter3ScenarioService {

    private final Chapter3ScenarioStore scenarioStore;

    public Chapter3ScenarioResponse getScenario(String scenarioId) {
        Chapter3Scenario scenario = scenarioStore.findScenario(scenarioId);
        if (scenario == null) {
            throw new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND);
        }
        return toResponse(scenario);
    }

    private Chapter3ScenarioResponse toResponse(Chapter3Scenario scenario) {
        return new Chapter3ScenarioResponse(
                scenario.scenarioId(),
                scenario.title(),
                scenario.decisionDate(),
                scenario.decisionPoint(),
                scenario.decisionPointLabel(),
                new InvestmentPeriodResponse(
                        scenario.investmentPeriod().startDate(),
                        scenario.investmentPeriod().endDate()),
                scenario.totalAmount(),
                scenario.currency(),
                scenario.concepts(),
                scenario.introduction(),
                scenario.economicIssues().stream()
                        .map(issue -> new EconomicIssueResponse(issue.title(), issue.description()))
                        .toList(),
                scenario.marketConditions(),
                new InvestmentPolicyResponse(
                        scenario.investmentPolicy().investmentMethod(),
                        scenario.investmentPolicy().investmentMethodLabel(),
                        scenario.investmentPolicy().holdingMethod(),
                        scenario.investmentPolicy().holdingMethodLabel(),
                        scenario.investmentPolicy().rebalancing(),
                        scenario.investmentPolicy().allowedAssetTypes()),
                new AllocationRulesResponse(
                        scenario.allocationRules().amountUnit(),
                        scenario.allocationRules().minimumSecurityAmount(),
                        scenario.allocationRules().maximumSecurityCount(),
                        scenario.allocationRules().duplicateCodeAllowed(),
                        scenario.allocationRules().zeroAmountSecurityIncluded(),
                        scenario.allocationRules().requiredTotalAmount()));
    }
}
