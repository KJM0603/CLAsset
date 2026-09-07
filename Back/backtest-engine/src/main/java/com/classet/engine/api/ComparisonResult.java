package com.classet.engine.api;

/**
 * 같은 조건 비교 한 건.
 * weightsPct는 STOCK·BOND·GOLD·CASH 순서의 정수 %p (합 100).
 * 주식 내부의 ETF·단일종목 구성(종목·분할 비율)은 사용자와 동일하다. (계산 정책 §6)
 */
public record ComparisonResult(
        ComparisonType type,
        int[] weightsPct,
        BacktestResult result
) {
}
