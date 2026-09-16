package com.classet.engine.core;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.Holding;
import com.classet.engine.spi.CashRateProvider;
import com.classet.engine.spi.PriceProvider;

import java.time.LocalDate;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Set;

/**
 * 매수 후 보유 시뮬레이션 (계산 정책 §4).
 * 수량 = 금액 ÷ 시작일 종가 (소수 허용) — 자산군별 정규화 경로(시작=1)에 금액을 곱하는 것과 동치.
 * 자산군 경로를 유지해 구간 기여·끝 비중·격자 비교에 재사용한다.
 */
public final class PortfolioSimulator {

    private PortfolioSimulator() {
    }

    /** 자산군별 정규화(시작=1) 가치 경로. 주식 총액이 0원이면 stock은 null. */
    public record UnitPaths(double[] stock, double[] bond, double[] gold, double[] cash) {
        public int length() {
            return bond.length;
        }
    }

    public static UnitPaths unitPaths(BacktestSpec spec, EngineConfig cfg,
                                      PriceProvider prices, CashRateProvider rates,
                                      List<LocalDate> axis, int ffillLimit) {
        int n = axis.size();
        long stockTotal = spec.stockTotal();
        Set<String> assetIds = new LinkedHashSet<>();
        if (stockTotal > 0) {
            addInvestedAssetIds(assetIds, spec.etfHoldings());
            addInvestedAssetIds(assetIds, spec.stockHoldings());
        }
        assetIds.add(cfg.bondRepAssetId());
        assetIds.add(cfg.goldRepAssetId());
        Map<String, NavigableMap<LocalDate, Double>> priceSeries = prices.series(
                assetIds, axis.getFirst(), axis.getLast());

        double[] stockUnit = null;
        if (stockTotal > 0) {
            stockUnit = new double[n];
            addWeightedHoldings(stockUnit, spec.etfHoldings(), stockTotal, priceSeries, axis, ffillLimit);
            addWeightedHoldings(stockUnit, spec.stockHoldings(), stockTotal, priceSeries, axis, ffillLimit);
        }
        double[] bondUnit = normalizedSeries(cfg.bondRepAssetId(), priceSeries, axis, ffillLimit);
        double[] goldUnit = normalizedSeries(cfg.goldRepAssetId(), priceSeries, axis, ffillLimit);
        double[] cashUnit = CashSeries.unitPath(axis, rates);
        return new UnitPaths(stockUnit, bondUnit, goldUnit, cashUnit);
    }

    private static void addInvestedAssetIds(Set<String> assetIds, List<Holding> holdings) {
        holdings.stream()
                .filter(holding -> holding.amount() != 0)
                .map(Holding::assetId)
                .forEach(assetIds::add);
    }

    private static void addWeightedHoldings(double[] acc, List<Holding> holdings, long stockTotal,
                                            Map<String, NavigableMap<LocalDate, Double>> priceSeries,
                                            List<LocalDate> axis, int ffillLimit) {
        for (Holding h : holdings) {
            if (h.amount() == 0) continue;
            double[] p = SeriesAligner.align(
                    h.assetId(), seriesFor(priceSeries, h.assetId()), axis, ffillLimit);
            requirePositiveStart(h.assetId(), p);
            double w = (double) h.amount() / stockTotal;
            for (int t = 0; t < acc.length; t++) {
                acc[t] += w * (p[t] / p[0]);
            }
        }
    }

    private static double[] normalizedSeries(String assetId,
                                             Map<String, NavigableMap<LocalDate, Double>> priceSeries,
                                             List<LocalDate> axis, int ffillLimit) {
        double[] p = SeriesAligner.align(assetId, seriesFor(priceSeries, assetId), axis, ffillLimit);
        requirePositiveStart(assetId, p);
        double[] out = new double[p.length];
        for (int t = 0; t < p.length; t++) {
            out[t] = p[t] / p[0];
        }
        return out;
    }

    private static NavigableMap<LocalDate, Double> seriesFor(
            Map<String, NavigableMap<LocalDate, Double>> priceSeries,
            String assetId
    ) {
        return priceSeries.getOrDefault(assetId, Collections.emptyNavigableMap());
    }

    private static void requirePositiveStart(String assetId, double[] p) {
        if (p[0] <= 0) {
            throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                    assetId + "의 시작일 가격이 0 이하입니다: " + p[0]);
        }
    }

    /** 자산군별 금액 × 정규화 경로 = 자산군별 일별 가치 (원) */
    public static Map<AssetClass, double[]> classValues(UnitPaths up, double stockAmount, double bondAmount,
                                                        double goldAmount, double cashAmount) {
        int n = up.length();
        Map<AssetClass, double[]> out = new EnumMap<>(AssetClass.class);
        out.put(AssetClass.STOCK, stockAmount > 0 ? scale(up.stock(), stockAmount) : new double[n]);
        out.put(AssetClass.BOND, bondAmount > 0 ? scale(up.bond(), bondAmount) : new double[n]);
        out.put(AssetClass.GOLD, goldAmount > 0 ? scale(up.gold(), goldAmount) : new double[n]);
        out.put(AssetClass.CASH, cashAmount > 0 ? scale(up.cash(), cashAmount) : new double[n]);
        return out;
    }

    public static double[] totalPath(Map<AssetClass, double[]> classValues) {
        int n = classValues.get(AssetClass.STOCK).length;
        double[] total = new double[n];
        for (double[] v : classValues.values()) {
            for (int t = 0; t < n; t++) {
                total[t] += v[t];
            }
        }
        return total;
    }

    private static double[] scale(double[] unit, double amount) {
        double[] out = new double[unit.length];
        for (int t = 0; t < unit.length; t++) {
            out[t] = unit[t] * amount;
        }
        return out;
    }
}
