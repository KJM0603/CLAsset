package com.classet.rehearsal.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;

/**
 * {@code GET /api/rehearsal/asset}의 종목 조회 조건이다.
 *
 * <p>Controller에서 {@code @Valid @ModelAttribute}로 바인딩한다.
 * 실제 지원 기간과 종목별 거래 가능 여부는 조회 Service에서 확인한다.
 *
 * @param type 조회할 종목 유형
 * @param startDate 요청 분석 시작일, ISO 날짜 형식
 * @param endDate 요청 분석 종료일, ISO 날짜 형식
 */
public record AssetQueryRequest(
        @NotNull Type type,
        @NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
        @NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate
) {
    /** 선택 가능한 종목 조회에서 허용하는 입력 유형. */
    public enum Type {
        /** 상장지수펀드. */
        ETF,
        /** 개별 상장 종목. */
        STOCK
    }
}
