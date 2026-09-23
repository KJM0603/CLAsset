package com.classet.engine.api;

/**
 * 기간 끝 자산군별 성과. ERD {@code result_asset_ratio}의 ratio·return_rate·final_value에 대응한다.
 *
 * <ul>
 *   <li>endRatio: 기간 끝 비중. 소수 8자리로 확정되어 있고 네 자산군의 합은 정확히 1이다 (계산 정책 §4 규칙 B)</li>
 *   <li>returnRate: 자산군 누적 수익률. <b>미투자 자산군은 null</b> — 0%가 아니라 정의 불가라는 뜻이며,
 *       계산 실패나 가격 결측을 숨기는 용도로 쓰지 않는다 (결측 초과는 실행 자체가 차단된다)</li>
 *   <li>endValue: 자산군 최종 평가금액(원). 네 자산군의 합은 정확히 {@link BacktestResult#finalValue()}다 (규칙 A)</li>
 * </ul>
 *
 * <p>주식은 ETF·단일종목을 합산한 하나의 자산군이다. 종목별 분해는 {@link BacktestResult#holdings()}에 있다.
 */
public record AssetOutcome(
        double endRatio,
        Double returnRate,
        long endValue
) {
}
