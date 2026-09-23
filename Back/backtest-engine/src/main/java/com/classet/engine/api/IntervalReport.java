package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;

/**
 * 주요 변동 구간 보고. 겹치는 후보 구간은 하나로 병합되어 types에 유형이 모인다.
 * 구간 수익률 = v[end 종가] / v[start 종가] − 1. (계산 정책 §5)
 *
 * <p>holdings는 assets의 STOCK을 종목별로 나눈 것이다. 주식에 투자하지 않았으면 비어 있다.
 */
public record IntervalReport(
        List<IntervalType> types,
        LocalDate start,
        LocalDate end,
        double returnRate,
        List<AssetContribution> assets,
        List<HoldingContribution> holdings
) {
    public IntervalReport {
        holdings = holdings == null ? List.of() : List.copyOf(holdings);
    }

    /** 종목 분해 없는 구간. 종목 분해 이전 호출 지점(테스트·어댑터)과 호환된다. */
    public IntervalReport(List<IntervalType> types, LocalDate start, LocalDate end, double returnRate,
                          List<AssetContribution> assets) {
        this(types, start, end, returnRate, assets, List.of());
    }
}
