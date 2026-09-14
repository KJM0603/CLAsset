package com.classet.learning.service;

import com.classet.learning.content.model.element.LearningElementContent;
import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.dto.LearningResponseSaveRequest;
import com.classet.learning.dto.LearningResponseSaveResponse;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class LearningResponseService {

    private static final int MAX_SAVE_ATTEMPTS = 3;

    private final LearningResponseValidator validator;
    private final LearningResponseWriter writer;

    public LearningResponseSaveResponse save(
            Long userId,
            Integer chapterId,
            String elementId,
            LearningResponseSaveRequest request
    ) {
        LearningElementContent element = validator.validate(chapterId, elementId, request);
        if (element instanceof QuizElement quiz) {
            saveWithInsertRetry(() -> writer.saveQuiz(
                    userId, chapterId, elementId, request.selectedOptionId()));
            return new LearningResponseSaveResponse.Quiz(
                    quiz.questionId(), request.selectedOptionId());
        }

        MatchingElement matching = (MatchingElement) element;
        Map<String, String> orderedSelections = orderSelections(matching, request.selections());
        saveWithInsertRetry(() -> writer.saveMatching(
                userId, chapterId, elementId, orderedSelections));
        return new LearningResponseSaveResponse.Matching(
                matching.matchingId(), orderedSelections);
    }

    private Map<String, String> orderSelections(
            MatchingElement matching,
            Map<String, String> selections
    ) {
        Map<String, String> ordered = new LinkedHashMap<>();
        matching.items().forEach(item -> {
            String optionId = selections.get(item.itemId());
            if (optionId != null) {
                ordered.put(item.itemId(), optionId);
            }
        });
        return ordered;
    }

    private void saveWithInsertRetry(Runnable operation) {
        DataIntegrityViolationException lastFailure = null;
        for (int attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
            try {
                operation.run();
                return;
            } catch (DataIntegrityViolationException exception) {
                lastFailure = exception;
            }
        }
        throw lastFailure;
    }
}
