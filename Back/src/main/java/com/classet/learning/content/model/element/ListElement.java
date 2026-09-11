package com.classet.learning.content.model.element;

import java.util.List;

public record ListElement(
        String title,
        List<String> items
) implements LearningElementContent {
}
