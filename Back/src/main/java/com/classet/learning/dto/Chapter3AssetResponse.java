package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Chapter 3 시나리오 전체 기간에 사용 가능한 종목")
public record Chapter3AssetResponse(
        @Schema(description = "종목 코드", example = "069500")
        String code,
        @Schema(description = "화면 표시용 종목명", example = "KODEX 200")
        String name,
        @Schema(description = "화면 필터용 분류. 단일종목은 업종 대분류, ETF는 상품 유형. 모르면 null",
                example = "시장대표", nullable = true)
        String category
) {
}
