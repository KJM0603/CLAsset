package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.Holding;
import com.classet.engine.api.HoldingContribution;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.IntervalType;
import com.classet.engine.api.RebalanceSummary;
import com.classet.engine.api.RebalancingPolicy;
import com.classet.engine.core.ContributionCalc;
import com.classet.engine.core.GridComparator;
import com.classet.engine.core.HoldingContributionCalc;
import com.classet.engine.core.IntervalMerger;
import com.classet.engine.core.Metrics;
import com.classet.engine.core.PeriodResolver;
import com.classet.engine.core.PortfolioSimulator;
import com.classet.engine.core.PortfolioSimulator.Simulation;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;
import com.classet.engine.core.RebalanceSchedule;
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
 * 모든 계산 규칙은 계산 정책 v1.3을 따른다.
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
        return buildResult(p.axis, p.unitPaths, p.rebalanceIdx, p.sim);
    }

    /**
     * 같은 주식 종목 구성으로 자산군 금액만 다른 여러 결과를 계산한다.
     * 가격·거래일·금리 데이터와 정규화 경로는 {@code compositionSpec}으로 한 번만 준비한다.
     * 리밸런싱 정책은 {@code compositionSpec.rebalancing()}을 모든 배분에 적용하며, 각 배분의 목표 비중은
     * 그 배분의 금액 비율이다.
     */
    public List<BacktestResult> runFixedAllocations(
            BacktestSpec compositionSpec,
            List<AssetClassAmounts> allocations
    ) {
        if (allocations == null || allocations.isEmpty()) {
            throw new EngineException(ErrorCode.AMOUNT_MISMATCH, "계산할 자산군 배분이 없습니다.");
        }
        Prepared prepared = prepare(compositionSpec);
        List<BacktestResult> results = new ArrayList<>(allocations.size());
        for (AssetClassAmounts allocation : allocations) {
            validateAllocation(compositionSpec, allocation, prepared.unitPaths);
            Simulation sim = PortfolioSimulator.simulate(
                    prepared.unitPaths,
                    allocation.stockAmount(),
                    allocation.bondAmount(),
                    allocation.goldAmount(),
                    allocation.cashAmount(),
                    prepared.rebalanceIdx);
            results.add(buildResult(prepared.axis, prepared.unitPaths, prepared.rebalanceIdx, sim));
        }
        return List.copyOf(results);
    }

    /**
     * 사용자 배분 백테스트 + 같은 조건 비교(계산 정책 §6 v1.3).
     *
     * <ul>
     *   <li>격자 비교 최대 3종: 사용자 결과(수익률·MDD)를 기준선으로 둔 제약 비교. 사용자와 같은 리밸런싱 주기로
     *       시뮬레이션하며, 사용자보다 엄격히 나은 조합이 없는 유형은 생략된다</li>
     *   <li>{@code REBALANCING_TOGGLE} 1종: 사용자 배분 그대로 리밸런싱 정책만 반대로 바꾼 결과. 항상 생성된다</li>
     * </ul>
     */
    public BacktestRun runWithComparisons(BacktestSpec spec) {
        Prepared p = prepare(spec);
        BacktestResult user = buildResult(p.axis, p.unitPaths, p.rebalanceIdx, p.sim);

        double[] userWeightsPct = {
                spec.stockTotal() * 100.0 / spec.totalAmount(),
                spec.bondAmount() * 100.0 / spec.totalAmount(),
                spec.goldAmount() * 100.0 / spec.totalAmount(),
                spec.cashAmount() * 100.0 / spec.totalAmount()
        };
        // 기준선은 격자 반올림 없이 사용자 정확한 비중으로 계산한 값이다 (buildResult와 동일 경로)
        GridComparator.Baseline baseline =
                new GridComparator.Baseline(user.returnRate(), user.maxDrawdown(), userWeightsPct);

        List<ComparisonResult> comparisons = new ArrayList<>(4);
        for (GridComparator.Winner w : GridComparator.winners(
                p.unitPaths, baseline, config.gridStepPct(), p.rebalanceIdx)) {
            int[] pct = w.weightsPct();
            BacktestSpec cs = comparisonSpec(spec, pct);
            Simulation sim = PortfolioSimulator.simulate(
                    p.unitPaths, cs.stockTotal(), cs.bondAmount(), cs.goldAmount(), cs.cashAmount(), p.rebalanceIdx);
            comparisons.add(new ComparisonResult(w.type(), pct, cs,
                    buildResult(p.axis, p.unitPaths, p.rebalanceIdx, sim)));
        }

        // 같은 배분, 리밸런싱만 다르게. 데이터·정규화 경로는 그대로 쓰고 실행일만 다시 잡는다
        RebalancingPolicy toggledPolicy = spec.rebalancing().toggled();
        BacktestSpec toggledSpec = spec.withRebalancing(toggledPolicy);
        int[] toggledIdx = RebalanceSchedule.indices(p.axis, toggledPolicy);
        Simulation toggledSim = PortfolioSimulator.simulate(
                p.unitPaths, spec.stockTotal(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount(), toggledIdx);
        comparisons.add(new ComparisonResult(ComparisonType.REBALANCING_TOGGLE, roundedPct(userWeightsPct),
                toggledSpec, buildResult(p.axis, p.unitPaths, toggledIdx, toggledSim)));

        return new BacktestRun(user, comparisons, config.calculationPolicyVersion());
    }

    /**
     * 비교 조합의 입력. 격자 비율로 자산군 4개 금액을 원 단위 배분(합 = totalAmount)하고,
     * 주식 자산군 금액은 사용자 보유 비율대로 ETF·단일종목에 나눈다(합 = 주식 자산군 금액).
     * 주식 내부 구성과 리밸런싱 정책이 사용자와 같아야 "같은 조건" 비교다 (계산 정책 §6).
     */
    private static BacktestSpec comparisonSpec(BacktestSpec user, int[] pct) {
        long total = user.totalAmount();
        long[] byClass = Rounding.allocate(new double[]{
                pct[0] / 100.0 * total, pct[1] / 100.0 * total, pct[2] / 100.0 * total, pct[3] / 100.0 * total
        }, total);
        long stockAmount = byClass[0];

        long userStock = user.stockTotal();
        List<Holding> etf = new ArrayList<>(user.etfHoldings().size());
        List<Holding> stocks = new ArrayList<>(user.stockHoldings().size());
        if (stockAmount > 0) {
            if (userStock == 0) {
                // GridComparator가 사용자 주식 0원이면 격자도 주식 0%로 고정하므로 여기 올 수 없다
                throw new IllegalStateException("사용자 주식 구성이 없는데 비교 조합에 주식 금액이 배분됐습니다: " + stockAmount);
            }
            int n = user.etfHoldings().size() + user.stockHoldings().size();
            double[] raw = new double[n];
            int i = 0;
            for (Holding h : user.etfHoldings()) raw[i++] = (double) h.amount() / userStock * stockAmount;
            for (Holding h : user.stockHoldings()) raw[i++] = (double) h.amount() / userStock * stockAmount;
            long[] amounts = Rounding.allocate(raw, stockAmount);
            i = 0;
            for (Holding h : user.etfHoldings()) etf.add(new Holding(h.assetId(), amounts[i++]));
            for (Holding h : user.stockHoldings()) stocks.add(new Holding(h.assetId(), amounts[i++]));
        } else {
            for (Holding h : user.etfHoldings()) etf.add(new Holding(h.assetId(), 0L));
            for (Holding h : user.stockHoldings()) stocks.add(new Holding(h.assetId(), 0L));
        }
        return new BacktestSpec(total, user.requestedStart(), user.requestedEnd(), etf, stocks,
                byClass[1], byClass[2], byClass[3], user.rebalancing());
    }

    /** 사용자 비중(%)을 합 100인 정수로 (REBALANCING_TOGGLE의 weightsPct — 표시용, 금액은 spec이 정본). */
    private static int[] roundedPct(double[] weightsPct) {
        long[] rounded = Rounding.allocate(weightsPct, 100L);
        int[] out = new int[rounded.length];
        for (int i = 0; i < out.length; i++) out[i] = (int) rounded[i];
        return out;
    }

    private record Prepared(List<LocalDate> axis, UnitPaths unitPaths, int[] rebalanceIdx, Simulation sim) {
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
        int[] rebalanceIdx = RebalanceSchedule.indices(axis, spec.rebalancing());
        Simulation sim = PortfolioSimulator.simulate(
                up, spec.stockTotal(), spec.bondAmount(), spec.goldAmount(), spec.cashAmount(), rebalanceIdx);
        return new Prepared(axis, up, rebalanceIdx, sim);
    }

    private void validateAllocation(
            BacktestSpec compositionSpec,
            AssetClassAmounts allocation,
            UnitPaths unitPaths
    ) {
        if (allocation == null
                || allocation.stockAmount() < 0
                || allocation.bondAmount() < 0
                || allocation.goldAmount() < 0
                || allocation.cashAmount() < 0) {
            throw new EngineException(ErrorCode.AMOUNT_NEGATIVE, "자산군 배분금액은 0원 이상이어야 합니다.");
        }
        if (allocation.totalAmount() != compositionSpec.totalAmount()) {
            throw new EngineException(ErrorCode.AMOUNT_MISMATCH,
                    "자산군 배분금액 합계가 초기 투자금과 다릅니다: "
                            + allocation.totalAmount() + " != " + compositionSpec.totalAmount());
        }
        if (allocation.stockAmount() > 0 && unitPaths.stock() == null) {
            throw new EngineException(ErrorCode.ASSET_DATA_MISSING,
                    "주식 배분을 계산할 종목 구성이 없습니다.");
        }
    }

    private BacktestResult buildResult(List<LocalDate> axis, UnitPaths up, int[] rebalanceIdx, Simulation sim) {
        Map<AssetClass, double[]> classValues = sim.values();
        boolean rebalanced = rebalanceIdx.length > 0;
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
            // 매수 후 보유는 v1.2 식 그대로(비트 단위 동일), 리밸런싱은 순유입 차감식 (계산 정책 v1.3 §5)
            List<AssetContribution> contributions = rebalanced
                    ? ContributionCalc.compute(classValues, up, sim.flows(), total, m.start(), m.end())
                    : ContributionCalc.compute(classValues, total, m.start(), m.end());
            intervals.add(new IntervalReport(
                    m.types(),
                    axis.get(m.start()),
                    axis.get(m.end()),
                    total[m.end()] / total[m.start()] - 1.0,
                    contributions,
                    HoldingContributionCalc.compute(classValues, up, sim.flows(), total, m.start(), m.end())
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
            // 미투자 자산군의 수익률은 0%가 아니라 정의 불가 → null.
            // 리밸런싱이 있으면 이 값은 가격 수익률이 아닌 "그 자산군에 머문 돈의 시작 대비 끝" 비율이다 (§4-2)
            Double assetReturn = startValue > 0 ? rawEndValues[i] / startValue - 1.0 : null;
            endAssets.put(c, new AssetOutcome(endShares[i], assetReturn, endValues[i]));
        }

        List<LocalDate> rebalanceDates = new ArrayList<>(rebalanceIdx.length);
        for (int idx : rebalanceIdx) rebalanceDates.add(axis.get(idx));
        RebalanceSummary summary = rebalanced
                ? new RebalanceSummary(rebalanceDates, Rounding.won(sim.turnover()))
                : RebalanceSummary.none();
        List<HoldingContribution> holdings =
                HoldingContributionCalc.compute(classValues, up, sim.flows(), total, 0, last);

        return new BacktestResult(
                axis.get(0),
                axis.get(last),
                List.copyOf(axis),
                total,
                finalValue,
                returnRate,
                dd.mdd(),
                intervals,
                endAssets,
                summary,
                holdings
        );
    }
}
