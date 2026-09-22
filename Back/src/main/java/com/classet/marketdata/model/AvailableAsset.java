package com.classet.marketdata.model;

/**
 * 요청한 전체 계산 기간에 사용할 수 있는 종목의 내부 조회 결과.
 *
 * @param category 화면 필터용 분류. type 마다 어휘가 다르며 (단일종목은 업종, ETF는 상품 유형),
 *                 프로필 표에 없는 종목은 {@code null}이다 (S15P21A607-219)
 */
public record AvailableAsset(
        String code,
        String name,
        String category
) {
}
