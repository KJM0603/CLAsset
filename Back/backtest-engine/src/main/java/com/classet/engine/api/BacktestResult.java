package com.classet.engine.api;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 백테스트 결과. API 명세 6.2/7.1 응답의 result·intervals에 대응한다.
 *
 * <ul>
 *   <li>dailyValues: 거래일 축(dates)과 같은 길이의 일별 포트폴리오 가치(원, double).
 *       저장할 때는 {@code Rounding.won}으로 원 단위로 만든다 — 그래야 마지막 값이 finalValue와 일치한다</li>
 *   <li>finalValue: 최종 평가금액 — 원 단위 (계산 정책 §4)</li>
 *   <li>maxDrawdown: 음수 또는 0. MDD 구간은 intervals에서 관리 (API 명세 7.1 비고)</li>
 *   <li>endAssets: 기간 끝 자산군별 비중·수익률·평가금.
 *       비중 합 = 1, 평가금 합 = finalValue가 보장된다 (ERD result_asset_ratio)</li>
 *   <li>rebalancing: 리밸런싱 실행일·누적 매매금액 (계산 정책 v1.3 §4-2). 없음 정책이면 {@link RebalanceSummary#none()}</li>
 *   <li>holdings: 전체 기간(첫 거래일 ~ 마지막 거래일)의 종목별 성과 분해. 주식에 투자하지 않았으면 비어 있다</li>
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
        Map<AssetClass, AssetOutcome> endAssets,
        RebalanceSummary rebalancing,
        List<HoldingContribution> holdings
) {
    public BacktestResult {
        rebalancing = rebalancing == null ? RebalanceSummary.none() : rebalancing;
        holdings = holdings == null ? List.of() : List.copyOf(holdings);
    }

    /** 종목 분해 없는 결과. 종목 분해 이전 호출 지점(테스트·어댑터)과 호환된다. */
    public BacktestResult(LocalDate actualStart, LocalDate actualEnd, List<LocalDate> dates, double[] dailyValues,
                          long finalValue, double returnRate, double maxDrawdown,
                          List<IntervalReport> intervals, Map<AssetClass, AssetOutcome> endAssets,
                          RebalanceSummary rebalancing) {
        this(actualStart, actualEnd, dates, dailyValues, finalValue, returnRate, maxDrawdown, intervals, endAssets,
                rebalancing, List.of());
    }

    /** 리밸런싱 없는 결과. v1.2 이전 호출 지점(테스트·어댑터)과 호환된다. */
    public BacktestResult(LocalDate actualStart, LocalDate actualEnd, List<LocalDate> dates, double[] dailyValues,
                          long finalValue, double returnRate, double maxDrawdown,
                          List<IntervalReport> intervals, Map<AssetClass, AssetOutcome> endAssets) {
        this(actualStart, actualEnd, dates, dailyValues, finalValue, returnRate, maxDrawdown, intervals, endAssets,
                RebalanceSummary.none());
    }
}
