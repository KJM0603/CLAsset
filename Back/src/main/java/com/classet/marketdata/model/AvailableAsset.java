package com.classet.marketdata.model;

/** 요청한 전체 계산 기간에 사용할 수 있는 종목의 내부 조회 결과. */
public record AvailableAsset(
        String code,
        String name
) {
}
