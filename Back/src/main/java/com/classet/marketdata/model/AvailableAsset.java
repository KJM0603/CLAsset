package com.classet.marketdata.model;

/**
 * 요청한 전체 계산 기간에 사용할 수 있는 종목의 내부 조회 결과.
 *
 * @param category 화면 거르기용 분류. type 마다 어휘가 다르며 (단일종목은 WICS 대분류,
 *                 ETF는 네이버 금융 ETF 분류), 프로필 표에 없는 종목은 {@code null}이다
 * @param industry 단일종목의 WICS 소분류. ETF와 프로필이 없는 종목은 {@code null}
 */
public record AvailableAsset(
        String code,
        String name,
        String category,
        String industry
) {
}
