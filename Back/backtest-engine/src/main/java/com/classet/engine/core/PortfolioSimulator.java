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
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Set;

/**
 * 포트폴리오 시뮬레이션 (계산 정책 §4, v1.3 §4-2).
 *
 * <p>매수 후 보유: 수량 = 금액 ÷ 시작일 종가 (소수 허용) — 자산군별 정규화 경로(시작=1)에 금액을 곱하는 것과 동치.
 * 정기 리밸런싱: 실행일마다 직전 총액을 초기 비중대로 다시 나누고, 그 시점부터 각 자산군이 다시 자기 정규화
 * 경로를 따른다. 주식 자산군 내부(ETF·단일종목 간)는 어느 경우에도 매수 후 보유다.
 * 자산군 경로를 유지해 구간 기여·끝 비중·격자 비교에 재사용한다.
 */
public final class PortfolioSimulator {

    private static final int[] NO_REBALANCE = new int[0];

    private PortfolioSimulator() {
    }

    /**
     * 자산군별 정규화(시작=1) 가치 경로. 주식 총액이 0원이면 stock은 null이고 holdings는 비어 있다.
     *
     * @param holdings 주식 자산군을 이루는 종목별 경로. {@code stock[t] = Σ weight × unit[t]}
     */
    public record UnitPaths(double[] stock, double[] bond, double[] gold, double[] cash, List<HoldingPath> holdings) {
        public UnitPaths {
            holdings = holdings == null ? List.of() : List.copyOf(holdings);
        }

        /** 종목 분해가 필요 없는 호출 지점(격자 비교 테스트 등)용. */
        public UnitPaths(double[] stock, double[] bond, double[] gold, double[] cash) {
            this(stock, bond, gold, cash, List.of());
        }

        public int length() {
            return bond.length;
        }

        /** {@link AssetClass#ordinal()} 순서의 경로 배열. 주식이 없으면 [0]은 null. */
        double[][] byClass() {
            return new double[][]{stock, bond, gold, cash};
        }
    }

    /**
     * 주식 자산군 안의 한 종목. 같은 종목이 여러 번 들어오면 하나로 합쳐 비중을 더한다.
     *
     * @param weight 주식 총액 대비 투자 금액 비중 (합 1)
     * @param unit   종목 정규화(시작=1) 가격 경로
     */
    public record HoldingPath(String assetId, double weight, double[] unit) {
    }

    /**
     * 시뮬레이션 결과.
     *
     * @param values   자산군별 일별 가치(원). 네 자산군 슬롯이 항상 존재한다
     * @param flows    {@code flows[class.ordinal()][t]} = t일 리밸런싱으로 그 자산군에 들어온 순유입액(원). 매도는 음수.
     *                 리밸런싱일이 아니면 0, 각 리밸런싱일의 자산군 합은 0
     * @param turnover 누적 매매금액(원, 반올림 전) = Σ_리밸런싱일 Σ_자산군 |flow| / 2
     */
    public record Simulation(Map<AssetClass, double[]> values, double[][] flows, double turnover) {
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
        List<HoldingPath> holdingPaths = List.of();
        if (stockTotal > 0) {
            stockUnit = new double[n];
            Map<String, HoldingPath> merged = new LinkedHashMap<>();
            addWeightedHoldings(stockUnit, merged, spec.etfHoldings(), stockTotal, priceSeries, axis, ffillLimit);
            addWeightedHoldings(stockUnit, merged, spec.stockHoldings(), stockTotal, priceSeries, axis, ffillLimit);
            holdingPaths = new ArrayList<>(merged.values());
        }
        double[] bondUnit = normalizedSeries(cfg.bondRepAssetId(), priceSeries, axis, ffillLimit);
        double[] goldUnit = normalizedSeries(cfg.goldRepAssetId(), priceSeries, axis, ffillLimit);
        double[] cashUnit = CashSeries.unitPath(axis, rates);
        return new UnitPaths(stockUnit, bondUnit, goldUnit, cashUnit, holdingPaths);
    }

    private static void addInvestedAssetIds(Set<String> assetIds, List<Holding> holdings) {
        holdings.stream()
                .filter(holding -> holding.amount() != 0)
                .map(Holding::assetId)
                .forEach(assetIds::add);
    }

    private static void addWeightedHoldings(double[] acc, Map<String, HoldingPath> merged,
                                            List<Holding> holdings, long stockTotal,
                                            Map<String, NavigableMap<LocalDate, Double>> priceSeries,
                                            List<LocalDate> axis, int ffillLimit) {
        for (Holding h : holdings) {
            if (h.amount() == 0) continue;
            double[] p = SeriesAligner.align(
                    h.assetId(), seriesFor(priceSeries, h.assetId()), axis, ffillLimit);
            requirePositiveStart(h.assetId(), p);
            double w = (double) h.amount() / stockTotal;
            double[] unit = new double[p.length];
            for (int t = 0; t < acc.length; t++) {
                unit[t] = p[t] / p[0];
                acc[t] += w * unit[t];
            }
            merged.merge(h.assetId(), new HoldingPath(h.assetId(), w, unit),
                    (a, b) -> new HoldingPath(a.assetId(), a.weight() + b.weight(), a.unit()));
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

    /** 매수 후 보유: 자산군별 금액 × 정규화 경로 = 자산군별 일별 가치 (원) */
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

    /**
     * 정기 리밸런싱 시뮬레이션 (계산 정책 v1.3 §4-2).
     *
     * <p>{@code rebalanceIdx}가 비어 있으면 {@link #classValues}와 비트 단위로 같은 값을 돌려준다(매수 후 보유).
     * 그렇지 않으면 실행일 r마다 직전 총액 T = ΣV_c[r]을 초기 비중 w_c = amount_c / Σamount로 재배분하고
     * ({@code V_c[r]^{after} = w_c × T}), 다음 실행일 전까지 {@code V_c[t] = V_c[r]^{after} × unit_c[t] / unit_c[r]}로 이어간다.
     * 초기 금액이 0인 자산군은 끝까지 0이다.
     *
     * @param rebalanceIdx {@link RebalanceSchedule#indices} — 오름차순, 0과 마지막 인덱스 제외
     */
    public static Simulation simulate(UnitPaths up, double stockAmount, double bondAmount,
                                      double goldAmount, double cashAmount, int[] rebalanceIdx) {
        int n = up.length();
        int classCount = AssetClass.values().length;
        Map<AssetClass, double[]> values = classValues(up, stockAmount, bondAmount, goldAmount, cashAmount);
        double[][] flows = new double[classCount][n];
        if (rebalanceIdx == null || rebalanceIdx.length == 0) {
            return new Simulation(values, flows, 0.0);
        }

        double[] amounts = {stockAmount, bondAmount, goldAmount, cashAmount};
        double total0 = 0;
        for (double a : amounts) total0 += a;
        if (total0 <= 0) {
            return new Simulation(values, flows, 0.0);
        }
        double[] weights = new double[classCount];
        for (int c = 0; c < classCount; c++) weights[c] = amounts[c] / total0;

        double[][] unit = up.byClass();
        double[][] v = new double[classCount][];
        for (AssetClass c : AssetClass.values()) v[c.ordinal()] = values.get(c);

        double turnover = 0.0;
        for (int k = 0; k < rebalanceIdx.length; k++) {
            int r = rebalanceIdx[k];
            // 세그먼트는 다음 실행일 당일까지(포함) 이어 써야 다음 실행일의 "직전 총액"이 이 세그먼트의 연속값이 된다.
            // 다음 실행일 자체는 다음 반복에서 재배분 값으로 덮어쓴다
            int lastInclusive = k + 1 < rebalanceIdx.length ? rebalanceIdx[k + 1] : n - 1;
            double before = 0.0;
            for (int c = 0; c < classCount; c++) before += v[c][r];
            for (int c = 0; c < classCount; c++) {
                double target = weights[c] * before;
                double flow = target - v[c][r];
                flows[c][r] = flow;
                turnover += Math.abs(flow);
                if (target > 0) {
                    double base = requirePositive(unit[c], r);
                    for (int t = r; t <= lastInclusive; t++) {
                        v[c][t] = target * unit[c][t] / base;
                    }
                } else {
                    for (int t = r; t <= lastInclusive; t++) v[c][t] = 0.0;
                }
            }
        }
        return new Simulation(values, flows, turnover / 2.0);
    }

    /**
     * 격자 비교용 경량 경로: 비중 {@code weights}(합 1)로 시작값 1인 총액 경로만 계산한다.
     * 자산군 배열을 만들지 않아 1,771조합 × 수천 거래일에서도 할당이 없다.
     */
    public static double[] totalPath(UnitPaths up, double[] weights, int[] rebalanceIdx) {
        int n = up.length();
        double[][] unit = up.byClass();
        int classCount = weights.length;
        double[] v = weights.clone();   // 현재 세그먼트 시작 시점의 자산군 가치
        int segStart = 0;
        int k = 0;
        double[] total = new double[n];
        for (int t = 0; t < n; t++) {
            if (k < rebalanceIdx.length && t == rebalanceIdx[k]) {
                double before = 0.0;
                for (int c = 0; c < classCount; c++) {
                    if (v[c] > 0) before += v[c] * unit[c][t] / unit[c][segStart];
                }
                for (int c = 0; c < classCount; c++) v[c] = weights[c] * before;
                segStart = t;
                k++;
            }
            double sum = 0.0;
            for (int c = 0; c < classCount; c++) {
                if (v[c] > 0) sum += v[c] * unit[c][t] / unit[c][segStart];
            }
            total[t] = sum;
        }
        return total;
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

    private static double requirePositive(double[] unit, int t) {
        if (unit == null || unit[t] <= 0) {
            throw new EngineException(ErrorCode.INCOMPLETE_DATA,
                    "리밸런싱일의 정규화 가격이 0 이하입니다: t=" + t);
        }
        return unit[t];
    }

    private static double[] scale(double[] unit, double amount) {
        double[] out = new double[unit.length];
        for (int t = 0; t < unit.length; t++) {
            out[t] = unit[t] * amount;
        }
        return out;
    }
}
