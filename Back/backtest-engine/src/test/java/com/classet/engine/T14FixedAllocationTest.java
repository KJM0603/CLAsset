package com.classet.engine;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.engine.spi.PriceProvider;
import com.classet.engine.spi.TradingCalendar;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import com.classet.engine.support.Fixtures;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class T14FixedAllocationTest {

    @Test
    void fixedAllocationsReuseOneMarketDataPreparation() {
        LocalDate start = LocalDate.of(2020, 3, 2);
        LocalDate end = LocalDate.of(2020, 3, 6);
        List<LocalDate> axis = Fixtures.weekdays(start, 5);
        FixturePrices fixturePrices = new FixturePrices()
                .putCsv("STOCK", "t1_stock.csv")
                .putFlat("BOND_REP", axis, 1.0)
                .putFlat("GOLD_REP", axis, 1.0);
        Map<String, Integer> priceCalls = new HashMap<>();
        PriceProvider prices = assetId -> {
            priceCalls.merge(assetId, 1, Integer::sum);
            return fixturePrices.series(assetId);
        };
        FixtureCalendar delegate = new FixtureCalendar();
        AtomicInteger rangeCalls = new AtomicInteger();
        TradingCalendar calendar = new TradingCalendar() {
            @Override
            public List<LocalDate> tradingDaysBetween(LocalDate from, LocalDate to) {
                rangeCalls.incrementAndGet();
                return delegate.tradingDaysBetween(from, to);
            }

            @Override
            public LocalDate nextTradingDayOnOrAfter(LocalDate date) {
                return delegate.nextTradingDayOnOrAfter(date);
            }

            @Override
            public LocalDate prevTradingDayOnOrBefore(LocalDate date) {
                return delegate.prevTradingDayOnOrBefore(date);
            }
        };
        BacktestEngine engine = new BacktestEngine(
                prices,
                calendar,
                new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));
        BacktestSpec composition = new BacktestSpec(
                1_000_000L,
                start,
                end,
                List.of(),
                List.of(new Holding("STOCK", 1_000_000L)),
                0,
                0,
                0);

        List<BacktestResult> results = engine.runFixedAllocations(
                composition,
                List.of(
                        new AssetClassAmounts(1_000_000L, 0, 0, 0),
                        new AssetClassAmounts(0, 1_000_000L, 0, 0)));

        assertEquals(2, results.size());
        assertEquals(2_000_000L, results.getFirst().finalValue());
        assertEquals(1_000_000L, results.getLast().finalValue());
        assertEquals(Map.of("STOCK", 1, "BOND_REP", 1, "GOLD_REP", 1), priceCalls);
        assertEquals(1, rangeCalls.get());
    }

    @Test
    void chapter3ShortPeriodUsesDistinctPolicyVersion() {
        EngineConfig chapter3 = EngineConfig.defaults().withMinSpanYears(
                0, EngineConfig.CHAPTER3_CALCULATION_POLICY_VERSION);

        assertEquals(0, chapter3.minSpanYears());
        assertEquals("calc-policy-v1.1-chapter3-short-period", chapter3.calculationPolicyVersion());
    }

    @Test
    void oneThousandSecuritiesUseOneBoundedBulkPriceLoad() {
        LocalDate start = LocalDate.of(2020, 3, 2);
        LocalDate end = LocalDate.of(2020, 3, 3);
        AtomicInteger bulkCalls = new AtomicInteger();
        AtomicInteger singleCalls = new AtomicInteger();
        AtomicInteger requestedAssetCount = new AtomicInteger();
        PriceProvider prices = new PriceProvider() {
            @Override
            public NavigableMap<LocalDate, Double> series(String assetId) {
                singleCalls.incrementAndGet();
                return new TreeMap<>();
            }

            @Override
            public Map<String, NavigableMap<LocalDate, Double>> series(
                    Collection<String> assetIds,
                    LocalDate startInclusive,
                    LocalDate endInclusive
            ) {
                bulkCalls.incrementAndGet();
                requestedAssetCount.set(assetIds.size());
                assertEquals(start, startInclusive);
                assertEquals(end, endInclusive);
                Map<String, NavigableMap<LocalDate, Double>> result = new LinkedHashMap<>();
                for (String assetId : assetIds) {
                    NavigableMap<LocalDate, Double> values = new TreeMap<>();
                    values.put(start, 100.0);
                    values.put(end, 100.0);
                    result.put(assetId, values);
                }
                return result;
            }
        };
        List<Holding> holdings = IntStream.range(0, 1_000)
                .mapToObj(index -> new Holding("STOCK-" + index, 10_000L))
                .toList();
        BacktestSpec spec = new BacktestSpec(
                10_000_000L,
                start,
                end,
                List.of(),
                holdings,
                0,
                0,
                0);
        BacktestEngine engine = new BacktestEngine(
                prices,
                new FixtureCalendar(),
                new FixtureRates(0.0),
                EngineConfig.defaults().withMinSpanYears(0));

        BacktestResult result = engine.run(spec);

        assertEquals(10_000_000L, result.finalValue());
        assertEquals(1, bulkCalls.get());
        assertEquals(0, singleCalls.get());
        assertEquals(1_002, requestedAssetCount.get());
    }
}
