package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class LearningProgressResponse {

    @Schema(description = "마지막으로 학습한 Chapter ID", example = "1")
    private final Integer chapterId;

    @Schema(description = "마지막으로 학습한 Bundle ID. 미시작 사용자는 null", example = "C1-B03", nullable = true)
    private final String bundleId;

    @Schema(description = "마지막으로 학습한 Page ID. 미시작 사용자는 null", example = "C1-12", nullable = true)
    private final String pageId;
}
