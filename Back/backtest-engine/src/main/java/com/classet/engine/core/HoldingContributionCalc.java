package com.classet.engine.core;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.HoldingContribution;
import com.classet.engine.core.PortfolioSimulator.HoldingPath;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 구간별 종목 성과 기여. 주식 자산군 기여({@link ContributionCalc})를 종목별로 나눈다.
 *
 * <p>주식 자산군 안은 늘 매수 후 보유이고, 자산군 리밸런싱은 주식 자산군 전체를 한 배율로 늘리거나 줄인다.
 * 그래서 t일 종목 i의 주식 내 몫 {@code s_i[t] = w_i × u_i[t] / U[t]}(U = 주식 정규화 경로)으로
 * 종목 가치 {@code V_i = V_STOCK × s_i}, 리밸런싱 순유입 {@code flow_i = flow_STOCK × s_i}를 얻는다.
 * 기여는 {@link ContributionCalc}와 같은 순유입 차감식 {@code (V_i[end] − V_i[start] − Σ flow_i) / T[start]}이며,
 * 종목 기여의 합은 주식 자산군 기여와 같다. 매수 후 보유면 순유입이 모두 0이라 같은 식이 그대로 성립한다.
 */
public final class HoldingContributionCalc {

    private HoldingContributionCalc() {
    }

    /**
     * @param flows {@link PortfolioSimulator.Simulation#flows()}
     * @return 입력 종목 순서. 주식 자산군이 구간 시작에 비어 있으면 빈 목록
     */
    public static List<HoldingContribution> compute(Map<AssetClass, double[]> classValues, UnitPaths up,
                                                    double[][] flows, double[] total, int start, int end) {
        double[] stockValue = classValues.get(AssetClass.STOCK);
        double[] stockUnit = up.stock();
        if (stockUnit == null || up.holdings().isEmpty() || stockValue[start] <= 0) {
            return List.of();
        }
        double[] stockFlow = flows[AssetClass.STOCK.ordinal()];
        List<HoldingContribution> out = new ArrayList<>(up.holdings().size());
        for (HoldingPath h : up.holdings()) {
            double[] u = h.unit();
            double startValue = stockValue[start] * share(h, stockUnit, start);
            double endValue = stockValue[end] * share(h, stockUnit, end);
            double inflow = 0.0;
            for (int t = start + 1; t <= end; t++) {
                if (stockFlow[t] != 0.0) inflow += stockFlow[t] * share(h, stockUnit, t);
            }
            out.add(new HoldingContribution(
                    h.assetId(),
                    startValue / total[start],
                    u[end] / u[start] - 1.0,
                    (endValue - startValue - inflow) / total[start]));
        }
        return List.copyOf(out);
    }

    private static double share(HoldingPath h, double[] stockUnit, int t) {
        return h.weight() * h.unit()[t] / stockUnit[t];
    }
}
