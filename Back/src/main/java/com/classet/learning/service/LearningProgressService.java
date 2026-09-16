package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.LearningProgressRequest;
import com.classet.learning.dto.LearningProgressResponse;
import com.classet.learning.entity.LearningProgress;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.provider.LearningChapterMetadataProvider;
import com.classet.learning.repository.LearningProgressRepository;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class LearningProgressService {

    private static final int DEFAULT_CHAPTER_ID = 1;

    private final LearningProgressRepository learningProgressRepository;
    private final LearningChapterMetadataProvider learningChapterMetadataProvider;

    @Transactional(readOnly = true)
    public LearningProgressResponse getProgress(Long userId) {
        return learningProgressRepository.findByUserId(userId)
                .map(this::toResponse)
                .orElseGet(() -> LearningProgressResponse.builder()
                        .chapterId(DEFAULT_CHAPTER_ID)
                        .bundleId(null)
                        .pageId(null)
                        .build());
    }

    @Transactional
    public void saveProgress(Long userId, LearningProgressRequest request) {
        validateLocation(request);

        Instant accessedAt = Instant.now();
        learningProgressRepository.findByUserId(userId)
                .ifPresentOrElse(
                        progress -> progress.updateLocation(
                                request.getChapterId(), request.getBundleId(), request.getPageId(), accessedAt),
                        () -> learningProgressRepository.save(new LearningProgress(
                                userId,
                                request.getChapterId(),
                                request.getBundleId(),
                                request.getPageId(),
                                accessedAt)));
    }

    private void validateLocation(LearningProgressRequest request) {
        if (request == null
                || request.getChapterId() == null
                || request.getBundleId() == null
                || request.getBundleId().isBlank()
                || request.getPageId() == null
                || request.getPageId().isBlank()
                || !learningChapterMetadataProvider.isValidLocation(
                        request.getChapterId(), request.getBundleId(), request.getPageId())) {
            throw new BusinessException(LearningErrorCode.INVALID_LOCATION);
        }
    }

    private LearningProgressResponse toResponse(LearningProgress progress) {
        return LearningProgressResponse.builder()
                .chapterId(progress.getCurrentChapter())
                .bundleId(progress.getCurrentBundleId())
                .pageId(progress.getCurrentPageId())
                .build();
    }
}
