package com.classet.engine;

import com.classet.engine.api.*;
import com.classet.engine.core.PortfolioSimulator;
import com.classet.engine.support.*;
import java.time.LocalDate;
import java.util.List;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Synthetic evidence for repository calculation policy, never proof of deployed price semantics. */
class T16PricePolicyAuditTest {
    private static final List<LocalDate> AXIS = Fixtures.weekdays(LocalDate.of(2020, 3, 2), 5);

    private BacktestResult run(boolean etf, double[] values) {
        var series = new TreeMap<LocalDate, Double>();
        for (int i = 0; i < AXIS.size(); i++) series.put(AXIS.get(i), values[i]);
        var prices = new FixturePrices().put("SYNTHETIC", series)
                .putFlat("BOND_REP", AXIS, 1).putFlat("GOLD_REP", AXIS, 1);
        var engine = new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0),
                EngineConfig.defaults().withMinSpanYears(0));
        var holding = List.of(new Holding("SYNTHETIC", 1_000_000L));
        return engine.run(new BacktestSpec(1_000_000L, AXIS.getFirst(), AXIS.getLast(),
                etf ? holding : List.of(), etf ? List.of() : holding, 0, 0, 0));
    }

    @Test void priceDropIsNotAutomaticallyCompensatedByDividendForStocksOrEtfs() {
        for (boolean etf : List.of(false, true)) {
            // Hypothetical ex-date price drop. No income events enter the Java API.
            var result = run(etf, new double[]{100, 90, 90, 90, 90});
            assertEquals(900_000L, result.finalValue());
            assertEquals(-0.10, result.returnRate(), 1e-12);
        }
    }

    @Test void suppliedTotalReturnIndexIsConsumedAsIsWithoutSecondDividendOrTradingFee() {
        for (boolean etf : List.of(false, true)) {
            // Synthetic precomputed index: a 100 -> 90 price move plus 10 income would be flat.
            var result = run(etf, new double[]{1, 1, 1, 1, 1});
            assertEquals(1_000_000L, result.finalValue());
            assertEquals(0.0, result.returnRate(), 1e-12);
            assertEquals(1_000_000.0, result.dailyValues()[0], 1e-12);
        }
    }

    @Test void positiveRebalanceTurnoverIsReportedButNotDeductedAsCost() {
        var up = new PortfolioSimulator.UnitPaths(new double[]{1, 2, 2}, new double[]{1, 1, 1},
                new double[]{1, 1, 1}, new double[]{1, 1, 1});
        var result = PortfolioSimulator.simulate(up, 500_000, 500_000, 0, 0, new int[]{1});
        assertEquals(250_000.0, result.turnover(), 1e-9);
        assertEquals(-250_000.0, result.flows()[AssetClass.STOCK.ordinal()][1], 1e-9);
        assertEquals(250_000.0, result.flows()[AssetClass.BOND.ordinal()][1], 1e-9);
        var total = PortfolioSimulator.totalPath(result.values());
        assertArrayEquals(new double[]{1_000_000, 1_500_000, 1_500_000}, total, 1e-9);
    }
}
