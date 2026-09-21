package com.classet.engine;

import com.classet.engine.api.BacktestRun;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.Holding;
import com.classet.engine.api.RebalancingPolicy;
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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 성능 스모크: 합성 2,900거래일(≈11.5년) + 격자 1,771조합 + 비교 4종(격자 3 + 토글 1) 결과 생성. 매수 후 보유와 분기 리밸런싱 각각.
 * 목표 < 1초, 가드 3초 (계획 Verification 2).
 */
class PerfSmokeTest {

    @Test
    @DisplayName("성능: 최악 케이스(전체 기간 + 격자)가 제한 시간 내 완료")
    void fullPeriodGridUnderBudget() {
        int n = 2_900;
        List<LocalDate> axis = Fixtures.weekdays(LocalDate.of(2015, 3, 2), n); // 지원 기간 첫 거래일

        NavigableMap<LocalDate, Double> stock = new TreeMap<>();
        NavigableMap<LocalDate, Double> bond = new TreeMap<>();
        NavigableMap<LocalDate, Double> gold = new TreeMap<>();
        for (int t = 0; t < n; t++) {
            LocalDate d = axis.get(t);
            stock.put(d, 100.0 * (1.0 + 0.0002 * t + 0.05 * Math.sin(t / 17.0)));
            bond.put(d, 100.0 * (1.0 + 0.00012 * t));
            gold.put(d, 100.0 * (1.0 + 0.0001 * t + 0.03 * Math.sin(t / 23.0)));
        }
        FixturePrices prices = new FixturePrices()
                .put("SYN_STOCK", stock)
                .put("BOND_REP", bond)
                .put("GOLD_REP", gold);
        BacktestEngine engine = BacktestEngine.withDefaults(prices, new FixtureCalendar(), new FixtureRates(0.02));

        BacktestSpec spec = new BacktestSpec(10_000_000L, axis.get(0), axis.get(n - 1),
                List.of(new Holding("SYN_STOCK", 4_000_000L)), List.of(),
                3_000_000L, 2_000_000L, 1_000_000L);

        engine.runWithComparisons(spec); // 워밍업 (JIT)

        long start = System.nanoTime();
        BacktestRun run = engine.runWithComparisons(spec);
        long ms = (System.nanoTime() - start) / 1_000_000;

        System.out.println("[PerfSmoke] " + n + "거래일 + 격자 1,771조합 + 비교 4종: " + ms + "ms");
        assertEquals(4, run.comparisons().size(), "격자 3종 + 토글 1종");
        assertTrue(ms < 3_000, "성능 가드 초과: " + ms + "ms (목표 <1000ms, 가드 3000ms)");

        // v1.3: 분기 리밸런싱은 격자 1,771조합을 선형 결합 대신 세그먼트 재정규화로 시뮬레이션한다
        BacktestSpec quarterly = spec.withRebalancing(RebalancingPolicy.QUARTERLY);
        engine.runWithComparisons(quarterly); // 워밍업
        long startQ = System.nanoTime();
        BacktestRun runQ = engine.runWithComparisons(quarterly);
        long msQ = (System.nanoTime() - startQ) / 1_000_000;

        System.out.println("[PerfSmoke] " + n + "거래일 + 격자 1,771조합(분기 리밸런싱) + 비교 4종: " + msQ + "ms");
        assertEquals(4, runQ.comparisons().size());
        assertTrue(runQ.user().rebalancing().count() > 40, "11.5년 분기 리밸런싱은 40회 이상: " + runQ.user().rebalancing().count());
        assertTrue(msQ < 3_000, "리밸런싱 성능 가드 초과: " + msQ + "ms (목표 <1000ms, 가드 3000ms)");
    }
}
