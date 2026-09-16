package com.classet.learning.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

/**
 * Chapter 3 자산 배분 요청. 기간·총액·운용 조건은 요청받지 않고 시나리오에서 가져온다.
 */
@Schema(description = "Chapter 3 사용자 자산 배분 요청")
public record Chapter3BacktestRequest(
        @Schema(description = "ETF 배분 목록. 미선택 시 빈 배열")
        @NotNull(message = "ETF 배분 목록은 필수입니다.")
        List<@NotNull(message = "ETF 배분 항목은 null일 수 없습니다.") @Valid Chapter3InvestedAssetRequest> etf,
        @Schema(description = "단일종목 배분 목록. 미선택 시 빈 배열")
        @NotNull(message = "단일종목 배분 목록은 필수입니다.")
        List<@NotNull(message = "단일종목 배분 항목은 null일 수 없습니다.") @Valid Chapter3InvestedAssetRequest> stocks,
        @Schema(
                description = "채권 배분금액(원). 0원 이상, 10,000원 단위",
                example = "4000000",
                minimum = "0",
                multipleOf = 10000)
        @NotNull(message = "채권 배분금액은 필수입니다.")
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long bondAmount,
        @Schema(
                description = "금 배분금액(원). 0원 이상, 10,000원 단위",
                example = "1000000",
                minimum = "0",
                multipleOf = 10000)
        @NotNull(message = "금 배분금액은 필수입니다.")
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long goldAmount,
        @Schema(
                description = "현금 배분금액(원). 0원 이상, 10,000원 단위",
                example = "2000000",
                minimum = "0",
                multipleOf = 10000)
        @NotNull(message = "현금 배분금액은 필수입니다.")
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long cashAmount
) {
}
