package com.classet.learning.service;

import com.classet.global.exception.BusinessException;
import com.classet.learning.content.model.LearningChapterContent;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.dto.LearningChapterResponse;
import com.classet.learning.exception.LearningErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class LearningChapterContentService {

    private final LearningChapterContentStore contentStore;

    public LearningChapterResponse getChapter(Integer chapterId) {
        LearningChapterContent chapter = contentStore.findChapter(chapterId);
        if (chapter == null) {
            throw new BusinessException(LearningErrorCode.CHAPTER_NOT_FOUND);
        }
        return toResponse(chapter);
    }

    private LearningChapterResponse toResponse(LearningChapterContent chapter) {
        return LearningChapterResponse.builder()
                .chapterId(chapter.chapterId())
                .title(chapter.title())
                .bundles(chapter.bundles())
                .completion(chapter.completion())
                .build();
    }
}
