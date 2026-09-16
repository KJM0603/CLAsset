package com.classet.learning.provider;

import com.classet.learning.content.model.LearningChapterContent;
import com.classet.learning.content.store.LearningChapterContentStore;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class LearningChapterMetadataProvider {

    private final LearningChapterContentStore contentStore;

    public boolean isValidLocation(Integer chapterId, String bundleId, String pageId) {
        LearningChapterContent chapter = contentStore.findChapter(chapterId);
        if (chapter == null) {
            return false;
        }

        List<String> pageIds = chapter.locations().get(bundleId);
        return pageIds != null && pageIds.contains(pageId);
    }
}
