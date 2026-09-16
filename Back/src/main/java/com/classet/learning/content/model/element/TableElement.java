package com.classet.learning.content.model.element;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record TableElement(
        String title,
        List<String> headers,
        List<List<String>> rows
) implements LearningElementContent {
}
