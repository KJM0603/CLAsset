package com.classet.learning.content.model;

import java.util.List;

public record LearningCompletionContent(
        String message,
        List<String> reviewItems
) {
}
