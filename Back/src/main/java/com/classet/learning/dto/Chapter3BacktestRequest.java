package com.classet.learning.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.util.List;

/**
 * Chapter 3 자산 배분 요청. 기간·총액·운용 조건은 요청받지 않고 시나리오에서 가져온다.
 */
public record Chapter3BacktestRequest(
        @NotNull List<@NotNull @Valid Chapter3InvestedAssetRequest> etf,
        @NotNull List<@NotNull @Valid Chapter3InvestedAssetRequest> stocks,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long bondAmount,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long goldAmount,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long cashAmount
) {
}
