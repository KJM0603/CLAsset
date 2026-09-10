package com.classet.test.asset;

import java.util.List;

public record ResultData(
        List<TendencyRule> tendencyRules,
        List<KnowledgeRule> knowledgeRules,
        List<TendencyResult> tendencyResults,
        List<KnowledgeResult> knowledgeResults
) {
}
