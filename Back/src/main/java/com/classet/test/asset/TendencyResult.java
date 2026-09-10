package com.classet.test.asset;

public record TendencyResult(
        int minScore,
        int maxScore,
        String type,
        String name,
        String subtitle,
        String description
) {
}
