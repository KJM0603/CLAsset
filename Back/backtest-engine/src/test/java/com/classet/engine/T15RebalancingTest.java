package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.api.IntervalReport;
import com.classet.engine.api.IntervalType;
import com.classet.engine.api.RebalancingPolicy;
import com.classet.engine.core.PortfolioSimulator;
import com.classet.engine.core.PortfolioSimulator.Simulation;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;
import com.classet.engine.core.RebalanceSchedule;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import com.classet.engine.support.Fixtures;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.NavigableMap;
import java.util.TreeMap;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T15: 정기 리밸런싱 (계산 정책 v1.3 §4-2·§5·§6).
 *
 * 합성 픽스처: 주중 400거래일(2020-01-02 ~ 2021-07-14). 주식 정규화 경로는 t<250에서 1+0.002t로 오르고
 * 그 뒤 1.498 − 0.003(t−250)으로 내려 MDD 구간이 뒤쪽 리밸런싱일들을 품는다. 채권·금 1.0 고정, 콜금리 0.
 *
 * 분기 실행일(시작일 기준 3개월 경과 후 첫 거래일): 2020-04-02, 07-02, 10-02, 2021-01-04(1/2 토요일 → 월요일),
 * 04-02, 07-02 — 6회. 연 주기는 2021-01-04 1회. 시작일·종료일 당일은 제외.
 */
class T15RebalancingTest {

    private static final LocalDate START = LocalDate.of(2020, 1, 2);
    private static final int DAYS = 400;
    private static final List<LocalDate> AXIS = Fixtures.weekdays(START, DAYS);
    private static final LocalDate END = AXIS.get(DAYS - 1);

    private static double stockUnit(int t) {
        return t < 250 ? 1.0 + 0.002 * t : 1.498 - 0.003 * (t - 250);
    }

    private BacktestEngine engine() {
        NavigableMap<LocalDate, Double> stock = new TreeMap<>();
        for (int t = 0; t < DAYS; t++) stock.put(AXIS.get(t), 100.0 * stockUnit(t));
        FixturePrices prices = new FixturePrices()
                .put("S", stock)
                .putFlat("BOND_REP", AXIS, 1.0)
                .putFlat("GOLD_REP", AXIS, 1.0);
        return new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));
    }

    private static BacktestSpec spec(long stock, long bond, long gold, long cash, RebalancingPolicy policy) {
        return new BacktestSpec(stock + bond + gold + cash, START, END,
                List.of(new Holding("S", stock)), List.of(), bond, gold, cash, policy);
    }

    @Test
    @DisplayName("T15: 실행일 규칙 — 시작일 기준 경과 개월, 시작·종료일 제외, 주말은 다음 거래일")
    void scheduleFollowsAnniversaryRule() {
        List<LocalDate> quarterly = RebalanceSchedule.dates(AXIS, RebalancingPolicy.QUARTERLY);
        assertEquals(List.of(
                LocalDate.of(2020, 4, 2), LocalDate.of(2020, 7, 2), LocalDate.of(2020, 10, 2),
                LocalDate.of(2021, 1, 4), LocalDate.of(2021, 4, 2), LocalDate.of(2021, 7, 2)), quarterly);

        assertEquals(List.of(LocalDate.of(2021, 1, 4)), RebalanceSchedule.dates(AXIS, RebalancingPolicy.ANNUAL));
        assertEquals(List.of(), RebalanceSchedule.dates(AXIS, RebalancingPolicy.NONE));

        // 정확히 1년 축(2020-01-02 ~ 2021-01-01, 마지막 거래일 2020-12-31): 연 주기 목표 2021-01-02가 종료일 이후 → 0회
        List<LocalDate> oneYear = new FixtureCalendar().tradingDaysBetween(START, LocalDate.of(2021, 1, 1));
        assertEquals(List.of(), RebalanceSchedule.dates(oneYear, RebalancingPolicy.ANNUAL));
        // 종료일 당일과 겹치는 목표는 실행하지 않는다: 축이 2020-04-02에 끝나면 분기 1회차는 제외
        List<LocalDate> endsOnTarget = new FixtureCalendar().tradingDaysBetween(START, LocalDate.of(2020, 4, 2));
        assertEquals(List.of(), RebalanceSchedule.dates(endsOnTarget, RebalancingPolicy.QUARTERLY));
    }

    @Test
    @DisplayName("T15: 시뮬레이터 손계산 — 리밸런싱 직후 비중 = 목표, 총액 연속, 순유입 합 0, 매매금액")
    void simulatorHandCalc() {
        // 주식 1+0.001t, 채권 1.0, 금·현금 1.0. 50:50 100만 원, 실행일 t=100·200
        int n = 400;
        double[] stock = new double[n];
        double[] flat = new double[n];
        for (int t = 0; t < n; t++) {
            stock[t] = 1.0 + 0.001 * t;
            flat[t] = 1.0;
        }
        UnitPaths up = new UnitPaths(stock, flat, flat, flat);
        Simulation sim = PortfolioSimulator.simulate(up, 500_000, 500_000, 0, 0, new int[]{100, 200});

        double[] s = sim.values().get(AssetClass.STOCK);
        double[] b = sim.values().get(AssetClass.BOND);
        // t=100 직전: 주식 550,000 · 채권 500,000 → 총 1,050,000 → 각 525,000
        assertEquals(525_000.0, s[100], 1e-6);
        assertEquals(525_000.0, b[100], 1e-6);
        assertEquals(-25_000.0, sim.flows()[AssetClass.STOCK.ordinal()][100], 1e-6);
        assertEquals(25_000.0, sim.flows()[AssetClass.BOND.ordinal()][100], 1e-6);
        // 세그먼트 안에서는 주식이 다시 자기 경로를 따른다: t=150 → 525,000 × 1.15 / 1.10
        assertEquals(525_000.0 * 1.15 / 1.10, s[150], 1e-6);
        // t=200 직전: 주식 525,000 × 1.2/1.1 = 572,727.27 · 채권 525,000 → 총 1,097,727.27 → 각 548,863.64
        double total200 = 525_000.0 * 1.2 / 1.1 + 525_000.0;
        assertEquals(total200 / 2, s[200], 1e-6);
        assertEquals(total200 / 2, b[200], 1e-6);
        // 매매금액 = (25,000 + 23,863.64) — 각 실행일 |flow| 합의 절반
        double turnover2 = Math.abs(total200 / 2 - 525_000.0 * 1.2 / 1.1);
        assertEquals(25_000.0 + turnover2, sim.turnover(), 1e-6);
        // 실행일마다 순유입 합 = 0
        for (int r : new int[]{100, 200}) {
            double sum = 0;
            for (int c = 0; c < 4; c++) sum += sim.flows()[c][r];
            assertEquals(0.0, sum, 1e-9, "t=" + r);
        }
        // 실행일이 아닌 날의 flow는 0
        assertEquals(0.0, sim.flows()[AssetClass.STOCK.ordinal()][150], 0.0);

        // 격자용 경량 경로는 자산군 배열 경로와 같은 총액을 낸다
        double[] light = PortfolioSimulator.totalPath(up, new double[]{0.5, 0.5, 0, 0}, new int[]{100, 200});
        double[] full = PortfolioSimulator.totalPath(sim.values());
        for (int t = 0; t < n; t++) assertEquals(full[t] / 1_000_000.0, light[t], 1e-12, "t=" + t);
    }

    @Test
    @DisplayName("T15: 없음 정책과 빈 실행일은 v1.2 매수 후 보유와 비트 단위로 같다")
    void noneIsBitwiseIdenticalToBuyAndHold() {
        BacktestEngine engine = engine();
        BacktestResult none = engine.run(spec(500_000, 300_000, 100_000, 100_000, RebalancingPolicy.NONE));
        BacktestResult legacy = engine.run(new BacktestSpec(1_000_000L, START, END,
                List.of(new Holding("S", 500_000L)), List.of(), 300_000L, 100_000L, 100_000L));
        assertArrayEquals(legacy.dailyValues(), none.dailyValues(), 0.0);
        assertEquals(legacy.finalValue(), none.finalValue());
        assertEquals(legacy.intervals(), none.intervals());
        assertEquals(0, none.rebalancing().count());
        assertEquals(0L, none.rebalancing().turnover());

        // 기간이 짧아 실행일이 없는 연 주기도 결과는 없음과 동일하고 횟수만 0이다
        List<LocalDate> oneYear = new FixtureCalendar().tradingDaysBetween(START, LocalDate.of(2020, 12, 31));
        NavigableMap<LocalDate, Double> stock = new TreeMap<>();
        for (int t = 0; t < oneYear.size(); t++) stock.put(oneYear.get(t), 100.0 * stockUnit(t));
        BacktestEngine shortEngine = new BacktestEngine(new FixturePrices().put("S", stock)
                .putFlat("BOND_REP", oneYear, 1.0).putFlat("GOLD_REP", oneYear, 1.0),
                new FixtureCalendar(), new FixtureRates(0.0), EngineConfig.defaults().withMinSpanYears(0));
        BacktestSpec annual = new BacktestSpec(1_000_000L, START, LocalDate.of(2020, 12, 31),
                List.of(new Holding("S", 500_000L)), List.of(), 500_000L, 0L, 0L, RebalancingPolicy.ANNUAL);
        BacktestResult a = shortEngine.run(annual);
        BacktestResult b = shortEngine.run(annual.withRebalancing(RebalancingPolicy.NONE));
        assertArrayEquals(b.dailyValues(), a.dailyValues(), 0.0);
        assertEquals(0, a.rebalancing().count());
    }

    @Test
    @DisplayName("T15: 분기 리밸런싱 — 6회 실행, 없음과 다른 결과, 매매금액 > 0, 끝 비중은 마지막 실행 후 드리프트")
    void quarterlyChangesOutcome() {
        BacktestEngine engine = engine();
        BacktestResult q = engine.run(spec(500_000, 500_000, 0, 0, RebalancingPolicy.QUARTERLY));
        BacktestResult none = engine.run(spec(500_000, 500_000, 0, 0, RebalancingPolicy.NONE));

        assertEquals(6, q.rebalancing().count());
        assertEquals(LocalDate.of(2020, 4, 2), q.rebalancing().dates().get(0));
        assertTrue(q.rebalancing().turnover() > 0);
        assertNotEquals(none.finalValue(), q.finalValue());
        // 주식이 올라가는 동안 팔아 채권으로 옮겼으니 고점이 낮고, 내려갈 때는 채권이 더 많아 낙폭이 작다
        assertTrue(q.maxDrawdown() > none.maxDrawdown(), "리밸런싱이 낙폭을 줄인다: " + q.maxDrawdown() + " vs " + none.maxDrawdown());
        // 첫날 값은 투자금, 마지막 값은 finalValue (규칙 C 유지)
        assertEquals(1_000_000.0, q.dailyValues()[0], 1e-9);
        assertEquals(q.finalValue(), Math.round(q.dailyValues()[DAYS - 1]));
        double endSum = q.endAssets().values().stream().mapToDouble(a -> a.endRatio()).sum();
        assertEquals(1.0, endSum, 1e-12);
    }

    @Test
    @DisplayName("T15: 단일 자산 100%는 어떤 주기여도 매수 후 보유와 같고 매매금액은 0")
    void singleAssetIsInvariant() {
        BacktestEngine engine = engine();
        BacktestResult none = engine.run(spec(1_000_000, 0, 0, 0, RebalancingPolicy.NONE));
        BacktestResult q = engine.run(spec(1_000_000, 0, 0, 0, RebalancingPolicy.QUARTERLY));
        assertArrayEquals(none.dailyValues(), q.dailyValues(), 1e-9);
        assertEquals(none.finalValue(), q.finalValue());
        assertEquals(6, q.rebalancing().count(), "실행일은 기록되지만");
        assertEquals(0L, q.rebalancing().turnover(), "사고팔 것이 없다");
    }

    @Test
    @DisplayName("T15: 구간 기여 — 리밸런싱을 품은 MDD 구간에서 Σ기여 = 구간 수익률, 수익률은 가격 수익률")
    void contributionIdentityAcrossRebalance() {
        BacktestEngine engine = engine();
        BacktestResult q = engine.run(spec(600_000, 400_000, 0, 0, RebalancingPolicy.QUARTERLY));
        IntervalReport mdd = q.intervals().stream()
                .filter(iv -> iv.types().contains(IntervalType.MDD)).findFirst().orElseThrow();
        // 고점 t=249(2020-12-17 근방) → 저점 t=399. 그 사이 2021-01-04·04-02·07-02 리밸런싱이 들어간다
        assertTrue(mdd.start().isBefore(LocalDate.of(2021, 1, 4)) && mdd.end().isAfter(LocalDate.of(2021, 7, 2)),
                "MDD 구간이 리밸런싱일을 품어야 한다: " + mdd.start() + " ~ " + mdd.end());

        double sum = mdd.assets().stream().mapToDouble(AssetContribution::contribution).sum();
        assertEquals(mdd.returnRate(), sum, 1e-9, "Σ기여 = 구간 수익률");

        AssetContribution stock = mdd.assets().stream()
                .filter(a -> a.assetClass() == AssetClass.STOCK).findFirst().orElseThrow();
        int startIdx = AXIS.indexOf(mdd.start());
        int endIdx = AXIS.indexOf(mdd.end());
        assertEquals(stockUnit(endIdx) / stockUnit(startIdx) - 1.0, stock.intervalReturn(), 1e-9, "가격 수익률");
        AssetContribution bond = mdd.assets().stream()
                .filter(a -> a.assetClass() == AssetClass.BOND).findFirst().orElseThrow();
        assertEquals(0.0, bond.intervalReturn(), 1e-12, "채권은 1.0 고정 → 가격 수익률 0");
        // 채권 값은 리밸런싱으로 유입된 돈만큼 늘었지만 가격 기여는 0이어야 한다
        assertEquals(0.0, bond.contribution(), 1e-9);
    }

    @Test
    @DisplayName("T15: 격자 비교는 사용자 주기로 시뮬레이션되고 토글은 없음 정책의 같은 배분이다")
    void comparisonsUseUserPolicyAndToggleFlipsIt() {
        BacktestEngine engine = engine();
        BacktestSpec user = spec(500_000, 300_000, 100_000, 100_000, RebalancingPolicy.QUARTERLY);
        BacktestRun run = engine.runWithComparisons(user);

        for (ComparisonResult c : run.comparisons()) {
            if (c.type() == ComparisonType.REBALANCING_TOGGLE) {
                assertEquals(RebalancingPolicy.NONE, c.spec().rebalancing());
                assertEquals(user.withRebalancing(RebalancingPolicy.NONE), c.spec());
                assertEquals(0, c.result().rebalancing().count());
                assertEquals(engine.run(c.spec()).finalValue(), c.result().finalValue());
            } else {
                assertEquals(RebalancingPolicy.QUARTERLY, c.spec().rebalancing(), c.type().toString());
                assertEquals(6, c.result().rebalancing().count(), c.type() + " 비교도 6회 리밸런싱");
                assertEquals(engine.run(c.spec()).finalValue(), c.result().finalValue(),
                        c.type() + " 비교 결과 = 비교 spec 재실행");
            }
        }
        // 격자 3종 승자는 분기 정책을 적용한 브루트포스와 일치한다
        T8GridComparisonTest.assertWinnersMatchOracle(engine, user, run);
    }
}
