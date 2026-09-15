package com.classet.learning.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/** Chapter 3 종목 조회 조건. 기간은 요청받지 않고 시나리오 설정에서 가져온다. */
public record Chapter3AssetQuery(
        @Schema(
                description = "종목 유형. ETF 또는 STOCK",
                example = "ETF",
                requiredMode = Schema.RequiredMode.REQUIRED
        )
        String type
) {
}
