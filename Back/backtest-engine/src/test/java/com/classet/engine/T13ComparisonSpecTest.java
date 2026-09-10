package com.classet.engine;

import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertIterableEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T13: 비교 조합의 입력 복원과 계산 정책 버전.
 *
 * 비교 자식 Portfolio·StockAsset을 저장하려면 "이 비교는 어떤 금액으로 계산했나"가 필요하다.
 * {@link ComparisonResult#spec()}이 그 답이며, 자산군 합 = 총액, 종목 합 = 주식 자산군 금액,
 * 종목 간 비율 = 사용자 비율을 만족해야 한다. T8과 같은 픽스처를 쓴다(주식 +100% → MAX_RETURN은 항상 주식 100%).
 */
class T13ComparisonSpecTest {

    private static final LocalDate START = LocalDate.of(2020, 6, 1);
    private static final LocalDate END = LocalDate.of(2020, 7, 10);

    private BacktestEngine engine() {
        FixturePrices prices = new FixturePrices()
                .putCsv("S1", "t8_stock.csv")
                .putCsv("S2", "t8_stock.csv")
                .putCsv("BOND_REP", "t8_bond.csv")
                .putCsv("GOLD_REP", "t8_gold.csv");
        return new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));
    }

    @Test
    @DisplayName("T13: 비교 spec — 자산군 합 = 총액, 종목은 사용자 비율대로 주식 금액을 나눈다 (holdingAmounts)")
    void comparisonSpecRedistributesAmounts() {
        // 사용자: ETF S1 200만 + 단일종목 S2 200만 / 채권 300만 / 금 200만 / 현금 100만
        BacktestSpec user = new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 2_000_000L)), List.of(new Holding("S2", 2_000_000L)),
                3_000_000L, 2_000_000L, 1_000_000L);
        BacktestRun run = engine().runWithComparisons(user);

        for (ComparisonResult c : run.comparisons()) {
            BacktestSpec s = c.spec();
            assertEquals(user.totalAmount(), s.totalAmount(), c.type() + " 총액 유지");
            assertEquals(user.totalAmount(), s.allocatedTotal(), c.type() + " 자산군 합 = 총액");
            assertEquals(user.requestedStart(), s.requestedStart());
            assertEquals(user.requestedEnd(), s.requestedEnd());
            assertEquals(c.weightsPct()[1] / 100.0 * user.totalAmount(), s.bondAmount(), 0.0, c.type() + " 채권");
            assertEquals(c.weightsPct()[2] / 100.0 * user.totalAmount(), s.goldAmount(), 0.0, c.type() + " 금");
            assertEquals(c.weightsPct()[3] / 100.0 * user.totalAmount(), s.cashAmount(), 0.0, c.type() + " 현금");
            assertIterableEquals(List.of("S1", "S2"), c.holdingAmounts().keySet(), "종목 순서 = ETF → 단일종목, 요청 순서");
            long holdingSum = c.holdingAmounts().values().stream().mapToLong(Long::longValue).sum();
            assertEquals(s.stockTotal(), holdingSum, c.type() + " 종목 합 = 주식 자산군 금액");
        }

        // MAX_RETURN = 주식 100%: 사용자 50:50 비율 그대로 500만·500만
        ComparisonResult maxReturn = byType(run, ComparisonType.MAX_RETURN);
        assertEquals(Map.of("S1", 5_000_000L, "S2", 5_000_000L), maxReturn.holdingAmounts());
        assertEquals(0L, maxReturn.spec().bondAmount());

        // MIN_MDD = 주식 0%: 종목은 남되 금액 0원 (구성 동일, 배분 0)
        ComparisonResult minMdd = byType(run, ComparisonType.MIN_MDD);
        assertEquals(Map.of("S1", 0L, "S2", 0L), minMdd.holdingAmounts());
        assertEquals(4_500_000L, minMdd.spec().bondAmount());
        assertEquals(2_000_000L, minMdd.spec().goldAmount());
        assertEquals(3_500_000L, minMdd.spec().cashAmount());
    }

    @Test
    @DisplayName("T13: 나눠떨어지지 않는 비율은 원 단위로 반올림하되 합을 보존한다 (규칙 A)")
    void holdingRoundingPreservesStockTotal() {
        // 주식 300만 중 S1 100만(1/3)·S2 200만(2/3). MAX_RETURN(주식 100%)이면 1,000만을 1/3·2/3로 나눈다
        BacktestSpec user = new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 1_000_000L)), List.of(new Holding("S2", 2_000_000L)),
                3_000_000L, 2_000_000L, 2_000_000L);
        ComparisonResult maxReturn = byType(engine().runWithComparisons(user), ComparisonType.MAX_RETURN);

        assertEquals(Map.of("S1", 3_333_333L, "S2", 6_666_667L), maxReturn.holdingAmounts());
        assertEquals(10_000_000L, maxReturn.spec().stockTotal());
        assertEquals(10_000_000L, maxReturn.spec().allocatedTotal());
    }

    @Test
    @DisplayName("T13: 비교 결과는 비교 spec을 그대로 실행한 결과와 같다")
    void comparisonResultEqualsRunOfItsSpec() {
        BacktestSpec user = new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 1_000_000L)), List.of(new Holding("S2", 2_000_000L)),
                3_000_000L, 2_000_000L, 2_000_000L);
        BacktestEngine engine = engine();

        for (ComparisonResult c : engine.runWithComparisons(user).comparisons()) {
            var rerun = engine.run(c.spec());
            assertEquals(rerun.finalValue(), c.result().finalValue(), c.type() + " 최종 평가금");
            assertEquals(rerun.returnRate(), c.result().returnRate(), 1e-12, c.type() + " 수익률");
            assertEquals(rerun.maxDrawdown(), c.result().maxDrawdown(), 1e-12, c.type() + " MDD");
        }
    }

    @Test
    @DisplayName("T13: 주식 0원 사용자 — 비교 spec의 종목 목록은 비어 있고 holdingAmounts도 빈 맵")
    void zeroStockUserHasNoHoldings() {
        BacktestSpec user = new BacktestSpec(1_000_000L, START, END,
                List.of(), List.of(), 400_000L, 300_000L, 300_000L);
        for (ComparisonResult c : engine().runWithComparisons(user).comparisons()) {
            assertTrue(c.holdingAmounts().isEmpty(), c.type().toString());
            assertEquals(0L, c.spec().stockTotal());
            assertEquals(1_000_000L, c.spec().allocatedTotal());
        }
    }

    @Test
    @DisplayName("T13: 실행 결과는 계산 정책 버전을 싣는다 — 호스트가 문자열을 따로 적지 않는다")
    void runCarriesCalculationPolicyVersion() {
        BacktestSpec user = new BacktestSpec(1_000_000L, START, END,
                List.of(), List.of(), 400_000L, 300_000L, 300_000L);
        BacktestEngine engine = engine();

        BacktestRun run = engine.runWithComparisons(user);
        assertEquals(EngineConfig.CALCULATION_POLICY_VERSION, run.calculationPolicyVersion());
        assertEquals(engine.config().calculationPolicyVersion(), run.calculationPolicyVersion());
        assertFalse(run.calculationPolicyVersion().isBlank());
        assertTrue(run.calculationPolicyVersion().startsWith("calc-policy-v"), "API v6 1.7 예시 형식");
    }

    private static ComparisonResult byType(BacktestRun run, ComparisonType type) {
        return run.comparisons().stream().filter(c -> c.type() == type).findFirst().orElseThrow();
    }
}
