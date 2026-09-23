package com.classet.result.dto;

import java.math.BigDecimal;

/**
 * 주식 자산군 안의 한 종목(ETF·단일종목)의 비중과 성과 기여를 표현한다.
 *
 * <p>{@link IntervalAssetResponse}와 같은 기준이다. 비중은 포트폴리오 전체 대비이고,
 * 같은 기간 종목 항목의 ratio·contribution 합은 STOCK 항목의 값과 같다.
 * 종목 안에는 매매가 없어 수익률은 가격 수익률이며 null이 아니다.
 *
 * @param type 종목 유형
 * @param code 실행 당시 문자열 종목 코드
 * @param name 실행 당시 종목명
 * @param ratio 기간 시작 시점 포트폴리오 전체 대비 소수 비중
 * @param returnRate 종목의 기간 소수 가격 수익률
 * @param contribution 포트폴리오 기간 수익률에 대한 소수 기여도
 */
public record HoldingContributionResponse(
        Type type,
        String code,
        String name,
        BigDecimal ratio,
        BigDecimal returnRate,
        BigDecimal contribution
) {
    /** 종목 유형. 주식 자산군을 이루는 두 가지다. */
    public enum Type {
        /** 상장지수펀드. */
        ETF,
        /** 개별 종목. */
        STOCK
    }
}
