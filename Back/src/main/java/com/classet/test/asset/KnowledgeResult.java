package com.classet.test.asset;

public record KnowledgeResult(
        int minCorrect,
        int maxCorrect,
        String level,
        String text,
        String description
) {
}
