package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;

public record LearningChapterCompletionResponse(
        @Schema(description = "완료 처리된 Chapter ID", example = "1")
        Integer chapterId,
        @Schema(description = "Chapter 완료 여부", example = "true")
        boolean completed
) {
}
