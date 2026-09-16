package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public record LearningStatusResponse(
        List<ChapterStatus> chapters
) {

    public record ChapterStatus(
            @Schema(description = "Chapter ID", example = "1")
            Integer chapterId,
            @Schema(description = "Chapter 완료 여부", example = "true")
            boolean completed,
            @Schema(description = "Chapter 접근 가능 여부", example = "true")
            boolean unlocked
    ) {
    }
}
