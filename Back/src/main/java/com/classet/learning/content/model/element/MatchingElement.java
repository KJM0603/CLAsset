package com.classet.learning.content.model.element;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.Map;

public record MatchingElement(
        String matchingId,
        String question,
        List<Item> items,
        List<Option> options,
        List<Answer> answers,
        String feedback,
        @Schema(description = "로그인 사용자의 현재 선택 상태 (itemId -> optionId)")
        Map<String, String> selections
) implements LearningElementContent {

    public MatchingElement {
        selections = selections == null ? Map.of() : Map.copyOf(selections);
    }

    public MatchingElement withSelections(Map<String, String> selections) {
        return new MatchingElement(
                matchingId, question, items, options, answers, feedback, selections);
    }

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
