package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.api.HoldingContribution;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.RebalancingPolicy;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import com.classet.engine.support.Fixtures;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.LocalDate;
import java.util.List;
import java.util.NavigableMap;
import java.util.TreeMap;
import java.util.function.IntToDoubleFunction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T17: 종목별 성과 기여 — 주식 자산군 기여를 ETF·단일종목별로 나눈다.
 *
 * 합성 픽스처: 주중 400거래일(2020-01-02 ~ 2021-07-14). 채권·금 1.0 고정, 콜금리 0이라
 * 주식 밖 자산군의 기여는 늘 0이다.
 * ETF "E"는 꾸준히 오르고, 단일종목 "A"는 t=250까지 오른 뒤 떨어지며, "B"는 꾸준히 내린다.
 */
class T17HoldingContributionTest {

    private static final LocalDate START = LocalDate.of(2020, 1, 2);
    private static final int DAYS = 400;
    private static final List<LocalDate> AXIS = Fixtures.weekdays(START, DAYS);
    private static final LocalDate END = AXIS.get(DAYS - 1);
    private static final double EPS = 1e-12;

    private static double unitE(int t) {
        return 1.0 + 0.001 * t;
    }

    private static double unitA(int t) {
        return t < 250 ? 1.0 + 0.002 * t : 1.498 - 0.004 * (t - 250);
    }

    private static double unitB(int t) {
        return 1.0 - 0.0005 * t;
    }

    private static NavigableMap<LocalDate, Double> series(IntToDoubleFunction unit) {
        NavigableMap<LocalDate, Double> out = new TreeMap<>();
        for (int t = 0; t < DAYS; t++) out.put(AXIS.get(t), 100.0 * unit.applyAsDouble(t));
        return out;
    }

    private BacktestEngine engine() {
        FixturePrices prices = new FixturePrices()
                .put("E", series(T17HoldingContributionTest::unitE))
                .put("A", series(T17HoldingContributionTest::unitA))
                .put("B", series(T17HoldingContributionTest::unitB))
                .putFlat("BOND_REP", AXIS, 1.0)
                .putFlat("GOLD_REP", AXIS, 1.0);
        return new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));
    }

    /** ETF E 20만 · 단일종목 A 30만 · B 10만 · 채권 40만 = 100만 원 */
    private static BacktestSpec basket(RebalancingPolicy policy) {
        return new BacktestSpec(1_000_000L, START, END,
                List.of(new Holding("E", 200_000L)),
                List.of(new Holding("A", 300_000L), new Holding("B", 100_000L)),
                400_000L, 0L, 0L, policy);
    }

    private static AssetContribution stockOf(IntervalReport interval) {
        return interval.assets().stream()
                .filter(a -> a.assetClass() == AssetClass.STOCK)
                .findFirst()
                .orElseThrow();
    }

    @ParameterizedTest
    @EnumSource(RebalancingPolicy.class)
    @DisplayName("T17: 구간마다 Σ종목 기여 = STOCK 기여, Σ종목 시작 비중 = STOCK 시작 비중")
    void holdingsSumToStockClass(RebalancingPolicy policy) {
        BacktestResult r = engine().run(basket(policy));
        assertFalse(r.intervals().isEmpty());
        for (IntervalReport interval : r.intervals()) {
            AssetContribution stock = stockOf(interval);
            assertEquals(List.of("E", "A", "B"),
                    interval.holdings().stream().map(HoldingContribution::assetId).toList(),
                    "입력 순서(ETF → 단일종목)를 지킨다");
            double contribution = interval.holdings().stream().mapToDouble(HoldingContribution::contribution).sum();
            double weight = interval.holdings().stream().mapToDouble(HoldingContribution::startWeight).sum();
            assertEquals(stock.contribution(), contribution, EPS, interval.types() + " 기여");
            assertEquals(stock.startWeight(), weight, EPS, interval.types() + " 비중");
        }
    }

    @Test
    @DisplayName("T17: 종목 구간 수익률은 가격 수익률이다")
    void intervalReturnIsPriceReturn() {
        BacktestResult r = engine().run(basket(RebalancingPolicy.QUARTERLY));
        for (IntervalReport interval : r.intervals()) {
            int s = AXIS.indexOf(interval.start());
            int e = AXIS.indexOf(interval.end());
            List<IntToDoubleFunction> units = List.of(
                    T17HoldingContributionTest::unitE, T17HoldingContributionTest::unitA, T17HoldingContributionTest::unitB);
            for (int i = 0; i < units.size(); i++) {
                double expected = units.get(i).applyAsDouble(e) / units.get(i).applyAsDouble(s) - 1.0;
                assertEquals(expected, interval.holdings().get(i).intervalReturn(), 1e-9, interval.types() + " #" + i);
            }
        }
    }

    @Test
    @DisplayName("T17: 전체 기간 매수 후 보유 손계산 — 기여 = 투자 비중 × 종목 수익률")
    void fullPeriodBuyAndHoldHandCalc() {
        BacktestResult r = engine().run(basket(RebalancingPolicy.NONE));
        int last = DAYS - 1;
        List<HoldingContribution> h = r.holdings();
        assertEquals(3, h.size());
        assertEquals(0.2, h.get(0).startWeight(), EPS);
        assertEquals(0.3, h.get(1).startWeight(), EPS);
        assertEquals(0.1, h.get(2).startWeight(), EPS);
        assertEquals(0.2 * (unitE(last) - 1.0), h.get(0).contribution(), 1e-9);
        assertEquals(0.3 * (unitA(last) - 1.0), h.get(1).contribution(), 1e-9);
        assertEquals(0.1 * (unitB(last) - 1.0), h.get(2).contribution(), 1e-9);
        assertTrue(h.get(2).contribution() < 0, "꾸준히 내린 B는 음의 기여");
    }

    @ParameterizedTest
    @EnumSource(RebalancingPolicy.class)
    @DisplayName("T17: 전체 기간 Σ종목 기여 = 포트폴리오 수익률 (주식 밖 자산군은 수익 0)")
    void fullPeriodHoldingsExplainReturn(RebalancingPolicy policy) {
        BacktestResult r = engine().run(basket(policy));
        double sum = r.holdings().stream().mapToDouble(HoldingContribution::contribution).sum();
        assertEquals(r.returnRate(), sum, EPS);
    }

    @Test
    @DisplayName("T17: 같은 종목이 두 번 들어오면 하나로 합친다")
    void duplicateHoldingsMerge() {
        BacktestSpec twice = new BacktestSpec(1_000_000L, START, END,
                List.of(), List.of(new Holding("A", 300_000L), new Holding("A", 200_000L)),
                500_000L, 0L, 0L);
        BacktestResult r = engine().run(twice);
        assertEquals(1, r.holdings().size());
        assertEquals(0.5, r.holdings().getFirst().startWeight(), EPS);
    }

    @Test
    @DisplayName("T17: 주식에 투자하지 않으면 종목 분해는 비어 있다")
    void noStockNoHoldings() {
        BacktestSpec bondOnly = new BacktestSpec(1_000_000L, START, END,
                List.of(), List.of(), 1_000_000L, 0L, 0L);
        BacktestResult r = engine().run(bondOnly);
        assertTrue(r.holdings().isEmpty());
        r.intervals().forEach(interval -> assertTrue(interval.holdings().isEmpty()));
    }
}
