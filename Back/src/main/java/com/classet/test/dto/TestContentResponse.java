package com.classet.test.dto;

import com.classet.test.asset.QuestionType;
import java.util.List;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class TestContentResponse {

    private final String contentVersion;
    private final List<Question> questions;

    @Getter
    @Builder
    public static class Question {

        private final String id;
        private final QuestionType type;
        private final String scene;
        private final String situation;
        private final String question;
        private final List<Choice> responses;
    }

    @Getter
    @Builder
    public static class Choice {

        private final String id;
        private final String text;
        private final boolean pinnedLast;
    }
}
