package com.classet.learning.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/** Chapter 3에서 사용자가 선택한 ETF 또는 단일종목 한 건의 배분이다. */
public record Chapter3InvestedAssetRequest(
        @NotBlank
        @JsonDeserialize(using = Chapter3StrictStringDeserializer.class)
        String code,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long amount
) {
}
