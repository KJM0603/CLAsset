package com.classet.rehearsal.dto;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * ETF 또는 단일종목 한 항목의 투자 설정이다.
 *
 * <p>종목명과 지원 여부는 서버에서 확인한다. 코드를 숫자로 변환하거나
 * 코드 길이 및 중복 정책을 이 DTO에서 정하지 않는다.
 *
 * @param code 앞자리 0을 보존하는 공백 아닌 종목 코드
 * @param amount 원 단위 투자금, 0 이상
 */
public record InvestedAssetRequest(
        @NotBlank
        @JsonDeserialize(using = StrictStringDeserializer.class)
        String code,
        @NotNull @PositiveOrZero
        @JsonDeserialize(using = StrictLongDeserializer.class)
        Long amount
) {
}
