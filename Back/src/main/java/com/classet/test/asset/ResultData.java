package com.classet.test.asset;

import java.util.List;

public record ResultData(
        String contentVersion,
        List<TendencyRule> tendencyRules,
        List<KnowledgeRule> knowledgeRules,
        List<TendencyResult> tendencyResults,
        List<JourneySummaryRule> journeySummaryRules
) {
}
