package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Chapter 3 시나리오 전체 기간에 사용 가능한 종목")
public record Chapter3AssetResponse(
        @Schema(description = "종목 코드", example = "069500")
        String code,
        @Schema(description = "화면 표시용 종목명", example = "KODEX 200")
        String name,
        @Schema(description = "거르기용 분류. 단일종목은 WICS 대분류, ETF는 네이버 금융 ETF 탭. 모르면 null",
                example = "국내 시장지수", nullable = true)
        String category,
        @Schema(description = "단일종목의 WICS 소분류. ETF는 null",
                example = "반도체와반도체장비", nullable = true)
        String industry
) {
}
