package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;

/**
 * 주요 변동 구간 보고. 겹치는 후보 구간은 하나로 병합되어 types에 유형이 모인다.
 * 구간 수익률 = v[end 종가] / v[start 종가] − 1. (계산 정책 §5)
 */
public record IntervalReport(
        List<IntervalType> types,
        LocalDate start,
        LocalDate end,
        double returnRate,
        List<AssetContribution> assets
) {
}
