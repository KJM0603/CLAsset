package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.LearningChapterCompletionResponse;
import com.classet.learning.dto.LearningStatusResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.repository.LearningChapterCompletionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class LearningChapterCompletionService {

    private static final int FIRST_CHAPTER_ID = 1;
    private static final int LAST_CHAPTER_ID = 3;

    private final LearningChapterCompletionRepository completionRepository;
    private final Clock clock;

    @Transactional
    public LearningChapterCompletionResponse complete(Long userId, Integer chapterId) {
        validateChapterId(chapterId);
        validatePreviousChapterCompletion(userId, chapterId);
        completionRepository.insertIfAbsent(userId, chapterId, Instant.now(clock));
        return new LearningChapterCompletionResponse(chapterId, true);
    }

    @Transactional(readOnly = true)
    public LearningStatusResponse getStatus(Long userId) {
        Set<Integer> completedChapterIds = new HashSet<>(
                completionRepository.findCompletedChapterIdsByUserId(userId));
        List<LearningStatusResponse.ChapterStatus> chapters = IntStream
                .rangeClosed(FIRST_CHAPTER_ID, LAST_CHAPTER_ID)
                .mapToObj(chapterId -> new LearningStatusResponse.ChapterStatus(
                        chapterId,
                        completedChapterIds.contains(chapterId),
                        isUnlocked(chapterId, completedChapterIds)))
                .toList();
        return new LearningStatusResponse(chapters);
    }

    private boolean isUnlocked(Integer chapterId, Set<Integer> completedChapterIds) {
        return chapterId == FIRST_CHAPTER_ID
                || completedChapterIds.contains(chapterId - 1);
    }

    private void validateChapterId(Integer chapterId) {
        if (chapterId == null || chapterId < FIRST_CHAPTER_ID || chapterId > LAST_CHAPTER_ID) {
            throw new BusinessException(LearningErrorCode.CHAPTER_NOT_FOUND);
        }
    }

    private void validatePreviousChapterCompletion(Long userId, Integer chapterId) {
        if (chapterId > FIRST_CHAPTER_ID
                && !completionRepository.existsByUserIdAndChapterId(userId, chapterId - 1)) {
            throw new BusinessException(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED);
        }
    }
}
