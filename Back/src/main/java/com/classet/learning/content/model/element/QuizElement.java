package com.classet.learning.content.model.element;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public record QuizElement(
        String questionId,
        String question,
        List<Option> options,
        String correctOptionId,
        String correctFeedback,
        String wrongFeedback,
        @Schema(description = "로그인 사용자가 마지막으로 선택한 Option ID", nullable = true)
        String selectedOptionId
) implements LearningElementContent {

    public QuizElement withSelectedOptionId(String selectedOptionId) {
        return new QuizElement(
                questionId, question, options, correctOptionId,
                correctFeedback, wrongFeedback, selectedOptionId);
    }

    public record Option(
            String optionId,
            String text
    ) {
    }
}
