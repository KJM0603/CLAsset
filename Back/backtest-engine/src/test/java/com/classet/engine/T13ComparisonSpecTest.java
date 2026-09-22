package com.classet.engine;

import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.api.RebalancingPolicy;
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
 * 종목 간 비율 = 사용자 비율을 만족해야 한다. T8과 같은 픽스처를 쓴다
 * (사용자 40/30/20/10 → SAME_RISK_MAX_RETURN = (40,60,0,0), NEAREST_BETTER = (40,30,25,5); 손계산은 T8 참조).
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

        // SAME_RISK_MAX_RETURN = (40,60,0,0): 주식 400만을 사용자 50:50 비율 그대로 200만·200만, 채권 600만
        ComparisonResult sameRisk = byType(run, ComparisonType.SAME_RISK_MAX_RETURN);
        assertEquals(Map.of("S1", 2_000_000L, "S2", 2_000_000L), sameRisk.holdingAmounts());
        assertEquals(6_000_000L, sameRisk.spec().bondAmount());
        assertEquals(0L, sameRisk.spec().goldAmount());
        assertEquals(0L, sameRisk.spec().cashAmount());

        // NEAREST_BETTER = (40,30,25,5): 사용자와 주식 금액이 같고 금·현금만 5%p 이동
        ComparisonResult nearest = byType(run, ComparisonType.NEAREST_BETTER);
        assertEquals(Map.of("S1", 2_000_000L, "S2", 2_000_000L), nearest.holdingAmounts());
        assertEquals(3_000_000L, nearest.spec().bondAmount());
        assertEquals(2_500_000L, nearest.spec().goldAmount());
        assertEquals(500_000L, nearest.spec().cashAmount());

        // 격자 3종의 spec은 사용자 정책(없음)을 그대로 싣고, 토글은 반대 정책(분기)에 금액은 사용자와 동일
        for (ComparisonResult c : run.comparisons()) {
            RebalancingPolicy expected = c.type() == ComparisonType.REBALANCING_TOGGLE
                    ? RebalancingPolicy.QUARTERLY : RebalancingPolicy.NONE;
            assertEquals(expected, c.spec().rebalancing(), c.type() + " 정책");
        }
        ComparisonResult toggle = byType(run, ComparisonType.REBALANCING_TOGGLE);
        assertEquals(user.withRebalancing(RebalancingPolicy.QUARTERLY), toggle.spec(), "토글 spec = 사용자 spec + 정책만 교체");
    }

    @Test
    @DisplayName("T13: 나눠떨어지지 않는 비율은 원 단위로 반올림하되 합을 보존한다 (규칙 A)")
    void holdingRoundingPreservesStockTotal() {
        // 사용자 20/20/30/30, 주식 200만 = S1 666,667 + S2 1,333,333 (정수로 나눠지지 않는 비율).
        // 수익률 +23.77%, MDD −19.46%. 금·현금이 무거워 비효율적이므로 비교가 생긴다.
        // SAME_RETURN_MIN_RISK = (15,85,0,0): 수익률 ≥ 23.77%를 유지하며 낙폭 최소(−13.9%).
        // 주식 150만을 사용자 비율로 나누면 500,000.25 / 999,999.75 → 원 단위 반올림 500,000 / 1,000,000 (합 보존).
        BacktestSpec user = new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 666_667L)), List.of(new Holding("S2", 1_333_333L)),
                2_000_000L, 3_000_000L, 3_000_000L);
        BacktestRun run = engine().runWithComparisons(user);

        ComparisonResult sameReturn = byType(run, ComparisonType.SAME_RETURN_MIN_RISK);
        assertEquals(1_500_000L, sameReturn.spec().stockTotal(), "주식 15%");
        assertEquals(Map.of("S1", 500_000L, "S2", 1_000_000L), sameReturn.holdingAmounts());

        for (ComparisonResult c : run.comparisons()) {
            long stock = c.spec().stockTotal();
            long s1 = c.holdingAmounts().get("S1");
            long s2 = c.holdingAmounts().get("S2");
            assertEquals(stock, s1 + s2, c.type() + " 종목 합 = 주식 자산군 금액");
            assertEquals(stock * (666_667.0 / 2_000_000.0), s1, 1.0, c.type() + " S1 = 사용자 비율 (원 단위 반올림)");
            assertEquals(10_000_000L, c.spec().allocatedTotal(), c.type() + " 자산군 합 = 총액");
        }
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
