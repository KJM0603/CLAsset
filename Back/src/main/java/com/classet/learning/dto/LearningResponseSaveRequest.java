package com.classet.learning.dto;

import com.classet.learning.entity.LearningResponseType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.Map;

public record LearningResponseSaveRequest(
        @NotNull
        @Schema(description = "확인 문제 유형", allowableValues = {"QUIZ", "MATCHING"})
        LearningResponseType type,

        @Schema(description = "QUIZ에서 선택한 Option ID", example = "C1-04-Q01-O02")
        String selectedOptionId,

        @Schema(
                description = "MATCHING의 현재 전체 선택 상태 (itemId -> optionId)",
                example = "{\"C1-14-M01-I01\":\"C1-14-M01-O02\"}")
        Map<String, String> selections
) {
}
