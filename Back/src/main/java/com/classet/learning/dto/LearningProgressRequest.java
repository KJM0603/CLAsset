package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor
@AllArgsConstructor
public class LearningProgressRequest {

    @Schema(description = "현재 학습 중인 Chapter ID", example = "1", requiredMode = Schema.RequiredMode.REQUIRED)
    private Integer chapterId;

    @Schema(description = "현재 학습 중인 Bundle ID", example = "C1-B03", requiredMode = Schema.RequiredMode.REQUIRED)
    private String bundleId;

    @Schema(description = "현재 학습 중인 Page ID", example = "C1-12", requiredMode = Schema.RequiredMode.REQUIRED)
    private String pageId;
}
