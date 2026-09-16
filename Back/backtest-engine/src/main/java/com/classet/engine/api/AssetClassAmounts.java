package com.classet.engine.api;

/**
 * 같은 종목 구성의 정규화 경로에 적용할 자산군별 원금이다.
 *
 * <p>Chapter 3처럼 종목 구성은 같고 자산군 비율만 다른 여러 전략을 한 번의 데이터 조회로 계산할 때 사용한다.
 */
public record AssetClassAmounts(
        long stockAmount,
        long bondAmount,
        long goldAmount,
        long cashAmount
) {

    public long totalAmount() {
        try {
            return Math.addExact(
                    Math.addExact(stockAmount, bondAmount),
                    Math.addExact(goldAmount, cashAmount));
        } catch (ArithmeticException exception) {
            throw new EngineException(ErrorCode.AMOUNT_OUT_OF_RANGE, "자산군 배분금액 합계가 범위를 벗어났습니다.");
        }
    }
}
