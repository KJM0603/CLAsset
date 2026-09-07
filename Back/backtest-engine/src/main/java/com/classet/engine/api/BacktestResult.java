package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 백테스트 결과. API 명세 4.2/5.1 응답의 result·intervals에 대응한다.
 *
 * <ul>
 *   <li>dailyValues: 거래일 축(dates)과 같은 길이의 일별 포트폴리오 가치(원, double)</li>
 *   <li>finalValue: 최종 평가금액 — 원 단위 반올림된 유일한 값 (계산 정책 §4)</li>
 *   <li>maxDrawdown: 음수 또는 0. MDD 구간은 intervals에서 관리 (API 명세 5.1 비고)</li>
 *   <li>endRatios: 기간 끝 자산군 비중 (합 = 1)</li>
 * </ul>
 */
public record BacktestResult(
        LocalDate actualStart,
        LocalDate actualEnd,
        List<LocalDate> dates,
        double[] dailyValues,
        long finalValue,
        double returnRate,
        double maxDrawdown,
        List<IntervalReport> intervals,
        Map<AssetClass, Double> endRatios
) {
}
