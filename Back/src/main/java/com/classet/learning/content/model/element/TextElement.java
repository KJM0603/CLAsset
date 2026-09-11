package com.classet.learning.content.model.element;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TextElement(
        String title,
        String text
) implements LearningElementContent {
}
