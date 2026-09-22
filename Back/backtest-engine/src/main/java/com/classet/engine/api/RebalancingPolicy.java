package com.classet.engine.api;

/**
 * 정기 리밸런싱 정책 (계산 정책 v1.3 §4-2).
 *
 * <p>리밸런싱은 네 자산군(주식·채권·금·현금)의 비중을 초기 비중으로 되돌리는 것이다. 주식 자산군 안의
 * ETF·단일종목은 매수 후 보유를 유지한다. 실행일은 실제 계산 시작일에서 {@link #months()}의 배수만큼 지난 날
 * 이상인 첫 거래일이며, 시작일 당일과 종료일 당일은 제외한다 ({@code core.RebalanceSchedule}).
 * 수수료·세금 없이 그날 종가로 체결한다.
 */
public enum RebalancingPolicy {
    /** 매수 후 보유. 기본값. */
    NONE(0),
    /** 3개월마다 초기 비중으로 복원. */
    QUARTERLY(3),
    /** 12개월마다 초기 비중으로 복원. */
    ANNUAL(12);

    private final int months;

    RebalancingPolicy(int months) {
        this.months = months;
    }

    /** 리밸런싱 주기(개월). NONE은 0. */
    public int months() {
        return months;
    }

    public boolean isNone() {
        return this == NONE;
    }

    /**
     * "같은 배분, 리밸런싱만 다르게" 비교에 쓰는 반대 정책.
     * 없음이면 분기를, 분기·연이면 없음을 돌려준다 (계산 정책 §6 {@code REBALANCING_TOGGLE}).
     */
    public RebalancingPolicy toggled() {
        return this == NONE ? QUARTERLY : NONE;
    }
}
