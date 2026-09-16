package com.classet.learning.content.model.element;

public record NoticeElement(
        String title,
        String text
) implements LearningElementContent {
}
