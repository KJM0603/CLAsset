package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.ComparisonResult;
import com.classet.engine.api.ComparisonType;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.core.GridComparator;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * T8 + T10: 같은 조건 비교 격자 탐색과 끝 상태 (계산 정책 §6).
 *
 * 픽스처 손계산 (사용자 40/30/20/10):
 * - 주식 +100% (MDD -60%, t5~t9) / 채권 +14.5% 단조 상승 / 금 +2.9% (t2 소폭 낙폭) / 현금 0%
 * - MAX_RETURN = 주식 100% (유일 최대)
 * - MIN_MDD: mdd=0 동률군 = 주식 0이고 t1→t2에서 채권 상승(+0.005b%)이 금 낙폭(-0.011g%)을
 *   상쇄하는 조합(5b ≥ 11g). 사용자와의 L1 최소는 b≥30·g≥20·c≥10에 초과 40%p를 얹는 조합들(L1=80)이고,
 *   그중 사전순 최소 = (0,45,20,35) (b=45가 5b≥11g를 만족하는 최소 b)
 * - MDD_DEFENSE: 사용자 MDD 구간(t5~t9)에서 채권 +1.95%가 유일 최대 → (0,100,0,0)
 */
class T8GridComparisonTest {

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

    private BacktestSpec userSpec() {
        // 주식 400만(ETF 200만 + 단일종목 200만, 같은 시계열) / 채권 300만 / 금 200만 / 현금 100만
        return new BacktestSpec(10_000_000L, START, END,
                List.of(new Holding("S1", 2_000_000L)),
                List.of(new Holding("S2", 2_000_000L)),
                3_000_000L, 2_000_000L, 1_000_000L);
    }

    @Test
    @DisplayName("T8: 격자 조합 수 — 5%p 4자산 1,771개, 주식 0 고정 시 231개")
    void comboCounts() {
        assertEquals(1771, GridComparator.combos(5, true).size());
        assertEquals(231, GridComparator.combos(5, false).size());
    }

    @Test
    @DisplayName("T8: 사용자 결과 — 수익률·MDD·최종 평가금액 손계산 일치")
    void userResultMatchesHandCalc() {
        BacktestRun run = engine().runWithComparisons(userSpec());

        // 최종: 4M×2.0 + 3M×1.145 + 2M×1.029 + 1M = 14,493,000
        assertEquals(0.4493, run.user().returnRate(), 1e-9);
        assertEquals(14_493_000L, run.user().finalValue());

        // 사용자 MDD: peak t5 = .4×2.0+.3×1.025+.2×1.005+.1, trough t9 = .4×0.8+.3×1.045+.2×1.009+.1
        double peak = 0.4 * 2.0 + 0.3 * 1.025 + 0.2 * 1.005 + 0.1;
        double trough = 0.4 * 0.8 + 0.3 * 1.045 + 0.2 * 1.009 + 0.1;
        assertEquals(trough / peak - 1.0, run.user().maxDrawdown(), 1e-9);

        // T10: 끝 비중 — 합 1, 주식 = 0.8/1.4493
        double endSum = run.user().endAssets().values().stream()
                .mapToDouble(AssetOutcome::endRatio).sum();
        assertEquals(1.0, endSum, 1e-12);
        // 비중은 소수 8자리로 확정되고 잔차를 가장 큰 자산군이 흡수하므로
        // 원시값과 최대 1.5e-8까지 벌어질 수 있다 (규칙 B, T12에서 별도 검증)
        assertEquals(0.8 / 1.4493, run.user().endAssets().get(AssetClass.STOCK).endRatio(), 2e-8);

        // 규칙 A: 자산군 평가금 합 = 총 평가금 (반올림 잔차 흡수)
        long assetSum = run.user().endAssets().values().stream()
                .mapToLong(AssetOutcome::endValue).sum();
        assertEquals(run.user().finalValue(), assetSum);
    }

    @Test
    @DisplayName("T8: 승자 3종 — MAX_RETURN·MIN_MDD(동률 규칙)·MDD_DEFENSE 손계산 일치")
    void gridWinners() {
        BacktestRun run = engine().runWithComparisons(userSpec());
        assertEquals(3, run.comparisons().size());

        ComparisonResult maxReturn = byType(run, ComparisonType.MAX_RETURN);
        assertArrayEquals(new int[]{100, 0, 0, 0}, maxReturn.weightsPct());
        assertEquals(1.0, maxReturn.result().returnRate(), 1e-9);

        ComparisonResult minMdd = byType(run, ComparisonType.MIN_MDD);
        assertArrayEquals(new int[]{0, 45, 20, 35}, minMdd.weightsPct());
        assertEquals(0.0, minMdd.result().maxDrawdown(), 0.0);

        ComparisonResult defense = byType(run, ComparisonType.MDD_DEFENSE);
        assertArrayEquals(new int[]{0, 100, 0, 0}, defense.weightsPct());
    }

    @Test
    @DisplayName("T8: 주식 0원 사용자 — 격자도 주식 0% 고정 (같은 주식 구성 부재)")
    void zeroStockUserRestrictsGrid() {
        BacktestSpec spec = new BacktestSpec(1_000_000L, START, END,
                List.of(), List.of(), 400_000L, 300_000L, 300_000L);
        BacktestRun run = engine().runWithComparisons(spec);

        assertEquals(3, run.comparisons().size(), "금 낙폭이 있어 MDD_DEFENSE 포함");
        for (ComparisonResult c : run.comparisons()) {
            assertEquals(0, c.weightsPct()[0], "주식 비중은 항상 0이어야 한다: " + c.type());
        }
        assertArrayEquals(new int[]{0, 100, 0, 0}, byType(run, ComparisonType.MAX_RETURN).weightsPct());
    }

    private static ComparisonResult byType(BacktestRun run, ComparisonType type) {
        return run.comparisons().stream().filter(c -> c.type() == type).findFirst().orElseThrow();
    }
}
