package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Chapter 3 시나리오 전체 기간에 사용 가능한 종목")
public record Chapter3AssetResponse(
        @Schema(description = "종목 코드", example = "069500")
        String code,
        @Schema(description = "화면 표시용 종목명", example = "KODEX 200")
        String name
) {
}
