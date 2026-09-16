package com.classet.learning.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/** Chapter 3에서 사용자가 선택한 ETF 또는 단일종목 한 건의 배분이다. */
public record Chapter3InvestedAssetRequest(
        @Schema(description = "앞자리 0을 보존하는 종목 코드", example = "069500")
        @NotBlank(message = "종목 코드는 필수입니다.")
        @JsonDeserialize(using = Chapter3StrictStringDeserializer.class)
        String code,
        @Schema(
                description = "종목 배분금액(원). 10,000원 이상, 10,000원 단위",
                example = "2000000",
                minimum = "10000",
                multipleOf = 10000)
        @NotNull(message = "종목 배분금액은 필수입니다.")
        @JsonDeserialize(using = Chapter3StrictLongDeserializer.class)
        Long amount
) {
}
