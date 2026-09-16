package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.global.exception.CommonErrorCode;
import com.classet.learning.content.model.LearningChapterContent;
import com.classet.learning.content.model.element.LearningElementContent;
import com.classet.learning.content.model.element.MatchingElement;
import com.classet.learning.content.model.element.QuizElement;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.dto.LearningResponseSaveRequest;
import com.classet.learning.entity.LearningResponseType;
import com.classet.learning.exception.LearningErrorCode;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class LearningResponseValidator {

    private final LearningChapterContentStore contentStore;

    public LearningElementContent validate(
            Integer chapterId,
            String elementId,
            LearningResponseSaveRequest request
    ) {
        LearningChapterContent chapter = contentStore.findChapter(chapterId);
        if (chapter == null) {
            throw new BusinessException(LearningErrorCode.CHAPTER_NOT_FOUND);
        }
        if (elementId == null || elementId.isBlank() || request == null || request.type() == null) {
            throw invalidRequest();
        }

        LearningElementContent element = chapter.bundles().stream()
                .flatMap(bundle -> bundle.pages().stream())
                .flatMap(page -> page.elements().stream())
                .filter(candidate -> hasId(candidate, elementId))
                .findFirst()
                .orElseThrow(this::invalidRequest);

        if (element instanceof QuizElement quiz) {
            validateQuiz(quiz, request);
        } else if (element instanceof MatchingElement matching) {
            validateMatching(matching, request);
        } else {
            throw invalidRequest();
        }
        return element;
    }

    private boolean hasId(LearningElementContent element, String elementId) {
        return element instanceof QuizElement quiz && quiz.questionId().equals(elementId)
                || element instanceof MatchingElement matching && matching.matchingId().equals(elementId);
    }

    private void validateQuiz(QuizElement quiz, LearningResponseSaveRequest request) {
        if (request.type() != LearningResponseType.QUIZ
                || request.selectedOptionId() == null
                || request.selectedOptionId().isBlank()
                || request.selections() != null
                || quiz.options().stream().noneMatch(option ->
                option.optionId().equals(request.selectedOptionId()))) {
            throw invalidRequest();
        }
    }

    private void validateMatching(MatchingElement matching, LearningResponseSaveRequest request) {
        if (request.type() != LearningResponseType.MATCHING
                || request.selectedOptionId() != null
                || request.selections() == null) {
            throw invalidRequest();
        }

        Set<String> itemIds = matching.items().stream()
                .map(MatchingElement.Item::itemId)
                .collect(java.util.stream.Collectors.toSet());
        Set<String> optionIds = matching.options().stream()
                .map(MatchingElement.Option::optionId)
                .collect(java.util.stream.Collectors.toSet());
        for (Map.Entry<String, String> selection : request.selections().entrySet()) {
            if (selection.getKey() == null || selection.getValue() == null
                    || !itemIds.contains(selection.getKey())
                    || !optionIds.contains(selection.getValue())) {
                throw invalidRequest();
            }
        }
    }

    private BusinessException invalidRequest() {
        return new BusinessException(CommonErrorCode.INVALID_REQUEST);
    }
}
