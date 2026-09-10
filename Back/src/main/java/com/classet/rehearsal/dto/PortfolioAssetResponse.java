package com.classet.rehearsal.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * 실행 당시 자산 한 항목의 설정을 반환한다.
 *
 * <p>ETF와 STOCK은 코드와 이름을 포함한다. BOND/GOLD/CASH의 코드와 이름은
 * {@code null}로 전달하면 JSON에서 해당 두 필드만 생략한다.
 *
 * @param type 투자 항목의 유형
 * @param code 실행 당시 문자열 종목 코드, 채권·금·현금은 null
 * @param name 실행 당시 종목명, 채권·금·현금은 null
 * @param amount 원 단위 초기 투자금
 */
public record PortfolioAssetResponse(
        Type type,
        @JsonInclude(JsonInclude.Include.NON_NULL) String code,
        @JsonInclude(JsonInclude.Include.NON_NULL) String name,
        Long amount
) {
    /** 투자 설정 응답의 항목 유형. ETF와 단일종목을 구별한다. */
    public enum Type {
        /** 상장지수펀드 투자 항목. */
        ETF,
        /** 개별 종목 투자 항목. */
        STOCK,
        /** 채권 자산군 투자 항목. */
        BOND,
        /** 금 자산군 투자 항목. */
        GOLD,
        /** 현금 배분 항목. */
        CASH
    }
}
