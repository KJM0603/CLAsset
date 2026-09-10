package com.classet.result.dto;

import java.math.BigDecimal;

/**
 * 주식·채권·금·현금 자산군 중 하나의 비중을 표현한다.
 *
 * <p>초기 비중인지 종료 비중인지는 이 객체를 담는 응답 필드가 결정한다.
 * STOCK에는 ETF와 단일종목이 합산되며 DTO에서 재계산하거나 반올림하지 않는다.
 *
 * @param type 집계 자산군
 * @param ratio 소수 비율, 예: 0.4는 40%
 */
public record AssetRatioResponse(Type type, BigDecimal ratio) {
    /** 결과와 비중을 집계하는 네 자산군. */
    public enum Type {
        /** ETF와 단일종목을 합산한 주식 자산군. */
        STOCK,
        /** 채권 자산군. */
        BOND,
        /** 금 자산군. */
        GOLD,
        /** 현금 자산군. */
        CASH
    }
}
