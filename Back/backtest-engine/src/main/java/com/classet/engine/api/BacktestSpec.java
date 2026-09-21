package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;

/**
 * 백테스트 입력. API 명세 6.2의 요청 본문과 1:1 대응한다.
 * 채권·금은 종목 선택이 없는 대표 시계열 자산군이므로 금액만 받는다
 * (시계열 식별자는 {@link EngineConfig}가 갖는다).
 *
 * <p>{@code rebalancing}은 계산 정책 v1.3에서 추가된 정기 리밸런싱 정책이다. {@code null}은 {@link RebalancingPolicy#NONE}으로
 * 정규화되며, 정책을 받지 않는 8-인자 생성자는 매수 후 보유(v1.2 이전과 동일)다.
 */
public record BacktestSpec(
        long totalAmount,
        LocalDate requestedStart,
        LocalDate requestedEnd,
        List<Holding> etfHoldings,
        List<Holding> stockHoldings,
        long bondAmount,
        long goldAmount,
        long cashAmount,
        RebalancingPolicy rebalancing
) {
    public BacktestSpec {
        etfHoldings = etfHoldings == null ? List.of() : List.copyOf(etfHoldings);
        stockHoldings = stockHoldings == null ? List.of() : List.copyOf(stockHoldings);
        rebalancing = rebalancing == null ? RebalancingPolicy.NONE : rebalancing;
    }

    /** 매수 후 보유(리밸런싱 없음) 입력. v1.2 이전 호출 지점과 호환된다. */
    public BacktestSpec(long totalAmount, LocalDate requestedStart, LocalDate requestedEnd,
                        List<Holding> etfHoldings, List<Holding> stockHoldings,
                        long bondAmount, long goldAmount, long cashAmount) {
        this(totalAmount, requestedStart, requestedEnd, etfHoldings, stockHoldings,
                bondAmount, goldAmount, cashAmount, RebalancingPolicy.NONE);
    }

    /** 같은 입력에 리밸런싱 정책만 바꾼 사본. */
    public BacktestSpec withRebalancing(RebalancingPolicy policy) {
        return new BacktestSpec(totalAmount, requestedStart, requestedEnd, etfHoldings, stockHoldings,
                bondAmount, goldAmount, cashAmount, policy);
    }

    /** 주식 자산군 총액 = ETF 금액 + 단일종목 금액 */
    public long stockTotal() {
        long sum = 0;
        for (Holding h : etfHoldings) sum += h.amount();
        for (Holding h : stockHoldings) sum += h.amount();
        return sum;
    }

    /** 네 자산군 금액 합계 (초기 투자금과 일치해야 실행 가능) */
    public long allocatedTotal() {
        return stockTotal() + bondAmount + goldAmount + cashAmount;
    }
}
