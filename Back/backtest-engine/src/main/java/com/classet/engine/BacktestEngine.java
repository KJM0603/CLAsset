package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.IntervalType;
import com.classet.engine.core.ContributionCalc;
import com.classet.engine.core.GridComparator;
import com.classet.engine.core.IntervalMerger;
import com.classet.engine.core.Metrics;
import com.classet.engine.core.PeriodResolver;
import com.classet.engine.core.PortfolioSimulator;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;
import com.classet.engine.core.Rounding;
import com.classet.engine.core.SpecValidator;
import com.classet.engine.spi.CashRateProvider;
import com.classet.engine.spi.PriceProvider;
import com.classet.engine.spi.TradingCalendar;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * 클라셋 백테스트 엔진 파사드. 웹 프레임워크·DB 무의존 순수 계산 모듈이며,
 * 데이터 접근은 SPI(PriceProvider·TradingCalendar·CashRateProvider)로 주입받는다.
 * 모든 계산 규칙은 계산 정책 v1을 따른다.
 */
public final class BacktestEngine {

    private final PriceProvider prices;
    private final TradingCalendar calendar;
    private final CashRateProvider rates;
    private final EngineConfig config;

    public BacktestEngine(PriceProvider prices, TradingCalendar calendar, CashRateProvider rates, EngineConfig config) {
        this.prices = prices;
        this.calendar = calendar;
        this.rates = rates;
        this.config = config;
    }

    public static BacktestEngine withDefaults(PriceProvider prices, TradingCalendar calendar, CashRateProvider rates) {
        return new BacktestEngine(prices, calendar, rates, EngineConfig.defaults());
    }

    public EngineConfig config() {
        return config;
    }

    /** 사용자 배분 백테스트 */
    public BacktestResult run(BacktestSpec spec) {
        Prepared p = prepare(spec);
        return buildResult(p.axis, p.classValues);
    }

    /** 사용자 배분 백테스트 + 같은 조건 비교(시스템 계산 3종) */
    public BacktestRun runWithComparisons(BacktestSpec spec) {
        Prepared p = prepare(spec);
        BacktestResult user = buildResult(p.axis, p.classValues);

        double[] total = PortfolioSimulator.totalPath(p.classValues);
        Metrics.Drawdown dd = Metrics.maxDrawdown(total);
        int[] window = dd.mdd() < 0 ? new int[]{dd.peakIdx(), dd.troughIdx()} : null;

        double[] userWeightsPct = {
                spec.stockTotal() * 100.0 / spec.totalAmount(),
                spec.bondAmount() * 100.0 / spec.totalAmount(),
                spec.goldAmount() * 100.0 / spec.totalAmount(),
                spec.cashAmount() * 100.0 / spec.totalAmount()
        };

        List<ComparisonResult> comparisons = new ArrayList<>(3);
        for (GridComparator.Winner w : GridComparator.winners(p.unitPaths, window, userWeightsPct, config.gridStepPct())) {
            int[] pct = w.weightsPct();
            Map<AssetClass, double[]> cv = PortfolioSimulator.classValues(
                    p.unitPaths,
                    pct[0] / 100.0 * spec.totalAmount(),
                    pct[1] / 100.0 * spec.totalAmount(),
                    pct[2] / 100.0 * spec.totalAmount(),
                    pct[3] / 100.0 * spec.totalAmount()
            );
            comparisons.add(new ComparisonResult(w.type(), pct, buildResult(p.axis, cv)));
        }
        return new BacktestRun(user, comparisons);
    }

    private record Prepared(List<LocalDate> axis, UnitPaths unitPaths, Map<AssetClass, double[]> classValues) {
    }

    private Prepared prepare(BacktestSpec spec) {
        SpecValidator.validate(spec, config);
        PeriodResolver.ResolvedPeriod rp =
                PeriodResolver.resolve(spec.requestedStart(), spec.requestedEnd(), config, calendar);
        List<LocalDate> axis = calendar.tradingDaysBetween(rp.actualStart(), rp.actualEnd());
        if (axis.size() < 2) {
            throw new EngineException(ErrorCode.NO_TRADING_DAYS, "기간 내 거래일이 부족합니다: " + axis.size() + "일");
        }
        UnitPaths up = PortfolioSimulator.unitPaths(spec, config, prices, rates, axis, config.ffillLimitDays());
        Map<AssetClass, double[]> cv = PortfolioSimulator.classValues(
                up, spec.stockTotal(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount());
        return new Prepared(axis, up, cv);
    }

    private BacktestResult buildResult(List<LocalDate> axis, Map<AssetClass, double[]> classValues) {
        double[] total = PortfolioSimulator.totalPath(classValues);
        int last = total.length - 1;

        double returnRate = Metrics.cumulativeReturn(total);
        Metrics.Drawdown dd = Metrics.maxDrawdown(total);

        List<IntervalMerger.Candidate> candidates = new ArrayList<>(3);
        if (dd.mdd() < 0) {
            candidates.add(new IntervalMerger.Candidate(IntervalType.MDD, dd.peakIdx(), dd.troughIdx()));
        }
        Metrics.minRolling(total, Metrics.ROLLING_WINDOW)
                .ifPresent(w -> candidates.add(new IntervalMerger.Candidate(IntervalType.DOWN20, w.start(), w.end())));
        Metrics.maxRolling(total, Metrics.ROLLING_WINDOW)
                .ifPresent(w -> candidates.add(new IntervalMerger.Candidate(IntervalType.UP20, w.start(), w.end())));

        List<IntervalReport> intervals = new ArrayList<>();
        for (IntervalMerger.Merged m : IntervalMerger.merge(candidates)) {
            intervals.add(new IntervalReport(
                    m.types(),
                    axis.get(m.start()),
                    axis.get(m.end()),
                    total[m.end()] / total[m.start()] - 1.0,
                    ContributionCalc.compute(classValues, total, m.start(), m.end())
            ));
        }

        // 기간 끝 자산군별 성과. 반올림은 Rounding에서 한 번만 하고
        // 잔차를 흡수해 "비중 합 = 1", "평가금 합 = finalValue"를 보장한다 (계산 정책 §4 규칙 A·B)
        int classCount = AssetClass.values().length;
        double[] rawEndValues = new double[classCount];
        double[] rawEndShares = new double[classCount];
        for (AssetClass c : AssetClass.values()) {
            double endValue = classValues.get(c)[last];
            rawEndValues[c.ordinal()] = endValue;
            rawEndShares[c.ordinal()] = endValue / total[last];
        }
        long finalValue = Rounding.won(total[last]);
        long[] endValues = Rounding.allocate(rawEndValues, finalValue);
        double[] endShares = Rounding.shares(rawEndShares);

        Map<AssetClass, AssetOutcome> endAssets = new EnumMap<>(AssetClass.class);
        for (AssetClass c : AssetClass.values()) {
            int i = c.ordinal();
            double startValue = classValues.get(c)[0];
            // 미투자 자산군의 수익률은 0%가 아니라 정의 불가 → null
            Double assetReturn = startValue > 0 ? rawEndValues[i] / startValue - 1.0 : null;
            endAssets.put(c, new AssetOutcome(endShares[i], assetReturn, endValues[i]));
        }

        return new BacktestResult(
                axis.get(0),
                axis.get(last),
                List.copyOf(axis),
                total,
                finalValue,
                returnRate,
                dd.mdd(),
                intervals,
                endAssets
        );
    }
}
