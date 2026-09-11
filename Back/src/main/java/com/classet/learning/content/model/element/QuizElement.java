package com.classet.learning.content.model.element;

import java.util.List;

public record QuizElement(
        String questionId,
        String question,
        List<Option> options,
        String correctOptionId,
        String correctFeedback,
        String wrongFeedback
) implements LearningElementContent {

    public record Option(
            String optionId,
            String text
    ) {
    }
}
