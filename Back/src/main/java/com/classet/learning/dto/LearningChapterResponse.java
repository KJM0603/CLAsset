package com.classet.learning.dto;

import com.classet.learning.content.model.LearningBundleContent;
import com.classet.learning.content.model.LearningCompletionContent;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class LearningChapterResponse {

    @Schema(description = "Chapter ID", example = "1")
    private final Integer chapterId;

    @Schema(description = "Chapter 제목")
    private final String title;

    @Schema(description = "Chapter의 Bundle 목록")
    private final List<LearningBundleContent> bundles;

    @Schema(description = "Chapter 완료 콘텐츠")
    private final LearningCompletionContent completion;
}
