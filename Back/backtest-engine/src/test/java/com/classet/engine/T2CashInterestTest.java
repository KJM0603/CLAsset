package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import com.classet.engine.support.Fixtures;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T2: 현금 100% + CD금리 이자 — 계산 정책 §3 (act/365, 경과 달력일수, 세전 단순 일복리).
 * 거래일 금(1/3)→월(1/6)→화(1/7): 주말 포함 3일 경과분 + 1일 경과분.
 */
class T2CashInterestTest {

    @Test
    @DisplayName("T2: 현금 이자 act/365 손계산 일치 (주말 경과일수 반영)")
    void cashOnlyWithCdInterest() {
        double rate = 0.0365;
        List<LocalDate> axis = Fixtures.weekdays(LocalDate.of(2020, 1, 3), 3); // 1/3(금), 1/6(월), 1/7(화)
        FixturePrices prices = new FixturePrices()
                .putFlat("BOND_REP", axis, 1.0)
                .putFlat("GOLD_REP", axis, 1.0);
        BacktestEngine engine = new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(rate),
                EngineConfig.defaults().withMinSpanYears(0));

        BacktestSpec spec = new BacktestSpec(
                1_000_000L, LocalDate.of(2020, 1, 3), LocalDate.of(2020, 1, 7),
                List.of(), List.of(), 0, 0, 1_000_000L);

        BacktestResult r = engine.run(spec);

        // 손계산: v = 1,000,000 × (1 + r/365×3) × (1 + r/365×1)
        double expected = 1_000_000.0 * (1.0 + rate / 365.0 * 3) * (1.0 + rate / 365.0 * 1);
        assertEquals(expected / 1_000_000.0 - 1.0, r.returnRate(), 1e-15);
        assertEquals(Math.round(expected), r.finalValue()); // = 1,000,400
        assertEquals(1_000_400L, r.finalValue());
        assertEquals(0.0, r.maxDrawdown(), 0.0);
        assertTrue(r.intervals().isEmpty(), "낙폭 없음 + 20거래일 미만 → 구간 없음");
        assertEquals(1.0, r.endAssets().get(AssetClass.CASH).endRatio(), 1e-12);
        assertEquals(1_000_400L, r.endAssets().get(AssetClass.CASH).endValue());
        assertNull(r.endAssets().get(AssetClass.STOCK).returnRate(), "미투자 자산군의 누적 수익률은 null");
    }
}
