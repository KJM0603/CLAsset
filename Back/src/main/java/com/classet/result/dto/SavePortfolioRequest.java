package com.classet.result.dto;

import com.classet.rehearsal.dto.StrictLongDeserializer;
import com.classet.rehearsal.dto.StrictStringDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * 기존 실행을 보관함에 등록하기 위한 요청이다.
 *
 * <p>제목 중복은 허용한다. 존재 여부·소유권·이미 저장된 상태는 Service가 확인한다.
 * 제목의 길이 제한이나 공백 정규화 정책을 이 DTO에서 임의로 추가하지 않는다.
 *
 * @param portfolioId 보관함에 등록할 기존 Portfolio ID
 * @param title 공백이 아닌 전략명
 */
public record SavePortfolioRequest(
        @NotNull @JsonDeserialize(using = StrictLongDeserializer.class)
        Long portfolioId,
        @NotBlank @JsonDeserialize(using = StrictStringDeserializer.class)
        String title
) {
}
