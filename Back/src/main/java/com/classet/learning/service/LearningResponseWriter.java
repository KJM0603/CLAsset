package com.classet.learning.service;

import com.classet.learning.entity.LearningResponse;
import com.classet.learning.entity.LearningResponseType;
import com.classet.learning.repository.LearningResponseRepository;
import java.time.Instant;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
@RequiredArgsConstructor
public class LearningResponseWriter {

    private final LearningResponseRepository repository;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void saveQuiz(
            Long userId,
            Integer chapterId,
            String elementId,
            String selectedOptionId
    ) {
        Instant now = Instant.now();
        LearningResponse response = repository.findForUpdate(userId, chapterId, elementId)
                .map(existing -> updateQuiz(existing, selectedOptionId, now))
                .orElseGet(() -> LearningResponse.quiz(
                        userId, chapterId, elementId, selectedOptionId, now));
        repository.saveAndFlush(response);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void saveMatching(
            Long userId,
            Integer chapterId,
            String elementId,
            Map<String, String> selections
    ) {
        LearningResponse existing = repository.findForUpdate(userId, chapterId, elementId)
                .orElse(null);
        if (selections.isEmpty()) {
            if (existing != null) {
                repository.delete(existing);
                repository.flush();
            }
            return;
        }

        Instant now = Instant.now();
        LearningResponse response;
        if (existing == null) {
            response = LearningResponse.matching(userId, chapterId, elementId, selections, now);
        } else {
            ensureType(existing, LearningResponseType.MATCHING);
            existing.clearMatchingSelections(now);
            repository.flush();
            existing.replaceMatchingSelections(selections, now);
            response = existing;
        }
        repository.saveAndFlush(response);
    }

    private LearningResponse updateQuiz(
            LearningResponse response,
            String selectedOptionId,
            Instant now
    ) {
        ensureType(response, LearningResponseType.QUIZ);
        response.updateQuiz(selectedOptionId, now);
        return response;
    }

    private void ensureType(LearningResponse response, LearningResponseType expected) {
        if (response.getResponseType() != expected) {
            throw new IllegalStateException("저장된 학습 응답 유형이 콘텐츠와 일치하지 않습니다.");
        }
    }
}
