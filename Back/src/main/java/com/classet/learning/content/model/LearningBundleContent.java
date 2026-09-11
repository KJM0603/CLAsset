package com.classet.learning.content.model;

import java.util.List;

public record LearningBundleContent(
        String bundleId,
        String title,
        String subTitle,
        List<LearningPageContent> pages
) {
}
