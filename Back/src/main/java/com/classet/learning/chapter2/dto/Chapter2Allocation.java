package com.classet.learning.chapter2.dto;

import com.classet.learning.chapter2.exception.Chapter2ErrorCode;
import com.classet.global.exception.BusinessException;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.classet.rehearsal.dto.StrictLongDeserializer;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * 네 자산군의 비중(%). 프론트 Chapter 2 배분 화면의 키(stock · bond · gold · cash)와 같다.
 * 각 값은 0~100 정수, 합계는 100 이어야 한다. 합계 검증은 서비스에서 한다.
 */
public record Chapter2Allocation(
        @NotNull @Min(0) @Max(100) @JsonDeserialize(using = StrictLongDeserializer.class) Long stock,
        @NotNull @Min(0) @Max(100) @JsonDeserialize(using = StrictLongDeserializer.class) Long bond,
        @NotNull @Min(0) @Max(100) @JsonDeserialize(using = StrictLongDeserializer.class) Long gold,
        @NotNull @Min(0) @Max(100) @JsonDeserialize(using = StrictLongDeserializer.class) Long cash) {

    public static final long TOTAL_PERCENT = 100L;

    public static Chapter2Allocation of(long stock, long bond, long gold, long cash) {
        return new Chapter2Allocation(stock, bond, gold, cash);
    }

    public long sum() {
        return stock + bond + gold + cash;
    }

    /** 합계가 100 이 아니면 INVALID_REQUEST. Bean Validation 은 필드 단위라 합계는 여기서 본다. */
    public void requireTotal() {
        if (sum() != TOTAL_PERCENT) {
            throw new BusinessException(Chapter2ErrorCode.ALLOCATION_SUM_MISMATCH);
        }
    }
}
