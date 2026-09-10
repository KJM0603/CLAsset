package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;

/**
 * 백테스트 입력. API 명세 4.2의 요청 본문과 1:1 대응한다.
 * 채권·금은 종목 선택이 없는 대표 시계열 자산군이므로 금액만 받는다
 * (시계열 식별자는 {@link EngineConfig}가 갖는다).
 */
public record BacktestSpec(
        long totalAmount,
        LocalDate requestedStart,
        LocalDate requestedEnd,
        List<Holding> etfHoldings,
        List<Holding> stockHoldings,
        long bondAmount,
        long goldAmount,
        long cashAmount
) {
    public BacktestSpec {
        etfHoldings = etfHoldings == null ? List.of() : List.copyOf(etfHoldings);
        stockHoldings = stockHoldings == null ? List.of() : List.copyOf(stockHoldings);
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
