package com.classet.learning.content.model.element;

import java.util.List;

public record MatchingElement(
        String matchingId,
        String question,
        List<Item> items,
        List<Option> options,
        List<Answer> answers,
        String feedback
) implements LearningElementContent {

    public record Item(
            String itemId,
            String text
    ) {
    }

    public record Option(
            String optionId,
            String text
    ) {
    }

    public record Answer(
            String itemId,
            String optionId
    ) {
    }
}
