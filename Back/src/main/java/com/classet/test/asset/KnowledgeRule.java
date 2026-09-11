package com.classet.test.asset;

public record KnowledgeRule(
        String questionId,
        String correctResponseId,
        String conceptTag,
        int chapter,
        int bundle,
        String pageId
) {
}
