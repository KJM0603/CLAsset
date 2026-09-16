package com.classet.learning.chapter2.dto;

import com.classet.rehearsal.dto.StrictStringDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * POST /api/learning/chapters/2/allocation 요청.
 *
 * @param situation  제시된 상황 코드. GET /situations 목록의 code. 모르는 코드는 400
 * @param allocation 사용자가 정한 네 자산군 비중. 비교 유형 넷은 서버 고정값이다
 */
public record Chapter2PracticeRequest(
        @NotBlank @JsonDeserialize(using = StrictStringDeserializer.class) String situation,
        @NotNull @Valid Chapter2Allocation allocation) {
}
