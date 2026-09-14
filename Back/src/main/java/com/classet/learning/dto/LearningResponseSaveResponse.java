package com.classet.learning.dto;

import com.classet.learning.entity.LearningResponseType;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

@Schema(
        description = "저장된 확인 문제 답안",
        oneOf = {
                LearningResponseSaveResponse.Quiz.class,
                LearningResponseSaveResponse.Matching.class
        })
public sealed interface LearningResponseSaveResponse permits
        LearningResponseSaveResponse.Quiz,
        LearningResponseSaveResponse.Matching {

    LearningResponseType type();

    record Quiz(
            LearningResponseType type,
            String questionId,
            String selectedOptionId
    ) implements LearningResponseSaveResponse {

        public Quiz(String questionId, String selectedOptionId) {
            this(LearningResponseType.QUIZ, questionId, selectedOptionId);
        }
    }

    record Matching(
            LearningResponseType type,
            String matchingId,
            Map<String, String> selections
    ) implements LearningResponseSaveResponse {

        public Matching(String matchingId, Map<String, String> selections) {
            this(
                    LearningResponseType.MATCHING,
                    matchingId,
                    Collections.unmodifiableMap(new LinkedHashMap<>(selections)));
        }
    }
}
