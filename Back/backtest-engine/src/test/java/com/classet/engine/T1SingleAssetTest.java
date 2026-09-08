package com.classet.engine;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.api.IntervalType;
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

/**
 * T1: 단일 자산 전액 매수후보유 — 손계산 검증.
 * 가격 100→110→90→120→200: 수익률 +100%, MDD = 90/110-1 = -18.18% (3/3~3/4)
 */
class T1SingleAssetTest {

    @Test
    @DisplayName("T1: 단일 자산 수익률·MDD·구간·기여·끝 비중")
    void buyAndHoldSingleAsset() {
        List<LocalDate> axis = Fixtures.weekdays(LocalDate.of(2020, 3, 2), 5);
        FixturePrices prices = new FixturePrices()
                .putCsv("T1S", "t1_stock.csv")
                .putFlat("BOND_REP", axis, 1.0)
                .putFlat("GOLD_REP", axis, 1.0);
        BacktestEngine engine = new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));

        BacktestSpec spec = new BacktestSpec(
                1_000_000L, LocalDate.of(2020, 3, 2), LocalDate.of(2020, 3, 6),
                List.of(new Holding("T1S", 1_000_000L)), List.of(), 0, 0, 0);

        BacktestResult r = engine.run(spec);

        assertEquals(LocalDate.of(2020, 3, 2), r.actualStart());
        assertEquals(LocalDate.of(2020, 3, 6), r.actualEnd());
        assertEquals(1.0, r.returnRate(), 1e-12);
        assertEquals(2_000_000L, r.finalValue());
        assertEquals(90.0 / 110.0 - 1.0, r.maxDrawdown(), 1e-12);

        assertEquals(1, r.intervals().size());
        var iv = r.intervals().get(0);
        assertEquals(List.of(IntervalType.MDD), iv.types());
        assertEquals(LocalDate.of(2020, 3, 3), iv.start());
        assertEquals(LocalDate.of(2020, 3, 4), iv.end());
        assertEquals(90.0 / 110.0 - 1.0, iv.returnRate(), 1e-12);

        var stock = iv.assets().stream()
                .filter(a -> a.assetClass() == AssetClass.STOCK).findFirst().orElseThrow();
        assertEquals(1.0, stock.startWeight(), 1e-12);
        assertEquals(90.0 / 110.0 - 1.0, stock.intervalReturn(), 1e-12);
        assertEquals(90.0 / 110.0 - 1.0, stock.contribution(), 1e-12);
        var bond = iv.assets().stream()
                .filter(a -> a.assetClass() == AssetClass.BOND).findFirst().orElseThrow();
        assertEquals(0.0, bond.contribution(), 0.0);
        assertNull(bond.intervalReturn(), "미투자 자산군의 구간 수익률은 정의 불가 → null");

        assertEquals(1.0, r.endAssets().get(AssetClass.STOCK).endRatio(), 1e-12);
        assertEquals(0.0, r.endAssets().get(AssetClass.BOND).endRatio(), 1e-12);
        assertEquals(0.0, r.endAssets().get(AssetClass.CASH).endRatio(), 1e-12);

        // 자산군별 성과 (ERD result_asset_ratio)
        var stockEnd = r.endAssets().get(AssetClass.STOCK);
        assertEquals(1.0, stockEnd.returnRate(), 1e-12);
        assertEquals(2_000_000L, stockEnd.endValue());
        assertNull(r.endAssets().get(AssetClass.BOND).returnRate(), "미투자 자산군의 누적 수익률은 null");
        assertEquals(0L, r.endAssets().get(AssetClass.BOND).endValue());
    }
}
