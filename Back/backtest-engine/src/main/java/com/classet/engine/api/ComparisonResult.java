package com.classet.engine.api;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 같은 조건 비교 한 건 (계산 정책 §6).
 *
 * <ul>
 *   <li>{@code weightsPct}: STOCK·BOND·GOLD·CASH 순서의 정수 %p (합 100)</li>
 *   <li>{@code spec}: 이 비교를 실제로 계산한 입력. 기간·종목 구성은 사용자와 같고 금액만 {@code weightsPct}로
 *       다시 배분한 것이다. 자산군 4개 금액의 합은 {@code totalAmount}와 정확히 같고, ETF·단일종목은 사용자
 *       보유 비율대로 주식 자산군 금액을 나눠 원 단위로 반올림한 값이다(합 = 주식 자산군 금액). 만원 단위가
 *       아닐 수 있다. 비교 자식 Portfolio·StockAsset을 저장할 때 이 값을 그대로 쓴다.</li>
 *   <li>{@code result}: {@code spec}으로 계산한 결과</li>
 * </ul>
 */
public record ComparisonResult(
        ComparisonType type,
        int[] weightsPct,
        BacktestSpec spec,
        BacktestResult result
) {

    /**
     * 종목별 초기 투자금. ETF 다음 단일종목, 각각 사용자 요청 순서를 유지한다.
     *
     * @return assetId → 원 단위 금액. 사용자가 주식에 0원을 넣었으면 빈 맵
     */
    public Map<String, Long> holdingAmounts() {
        Map<String, Long> out = new LinkedHashMap<>();
        for (Holding h : spec.etfHoldings()) out.put(h.assetId(), h.amount());
        for (Holding h : spec.stockHoldings()) out.put(h.assetId(), h.amount());
        return out;
    }
}
