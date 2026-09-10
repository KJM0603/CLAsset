package com.classet.test.asset;

import java.util.List;

public record QuestionData(List<Question> questions) {

    public record Question(
            String id,
            QuestionType type,
            String situation,
            String question,
            List<Response> responses
    ) {
    }

    public record Response(String id, String text) {
    }
}
