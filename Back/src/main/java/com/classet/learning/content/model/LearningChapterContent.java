package com.classet.learning.content.model;

import java.util.List;
import java.util.Map;

public record LearningChapterContent(
        Integer chapterId,
        Map<String, List<String>> locations,
        String title,
        List<LearningBundleContent> bundles,
        LearningCompletionContent completion
) {
}
