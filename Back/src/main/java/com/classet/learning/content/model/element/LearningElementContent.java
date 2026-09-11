package com.classet.learning.content.model.element;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import io.swagger.v3.oas.annotations.media.Schema;

@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
@JsonSubTypes({
        @JsonSubTypes.Type(value = QuestionElement.class, name = "QUESTION"),
        @JsonSubTypes.Type(value = TextElement.class, name = "TEXT"),
        @JsonSubTypes.Type(value = ListElement.class, name = "LIST"),
        @JsonSubTypes.Type(value = TableElement.class, name = "TABLE"),
        @JsonSubTypes.Type(value = NoticeElement.class, name = "NOTICE"),
        @JsonSubTypes.Type(value = KeyMessageElement.class, name = "KEY_MESSAGE"),
        @JsonSubTypes.Type(value = QuizElement.class, name = "QUIZ"),
        @JsonSubTypes.Type(value = MatchingElement.class, name = "MATCHING")
})
@Schema(type = "object", types = "object")
public sealed interface LearningElementContent permits
        QuestionElement,
        TextElement,
        ListElement,
        TableElement,
        NoticeElement,
        KeyMessageElement,
        QuizElement,
        MatchingElement {
}
