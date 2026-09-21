package com.classet.engine.core;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 구간별 자산군 성과 기여 (계산 정책 §5, v1.3 개정).
 *
 * <p>매수 후 보유: 기여 = 구간 시작 시점 비중 × 자산군 구간 수익률.
 * 정기 리밸런싱: 구간 안의 리밸런싱이 자산군 사이로 돈을 옮기므로 {@code V_c[end]/V_c[start]}는 가격 수익률이 아니다.
 * 그래서 수익률은 자산군 정규화 경로의 비율({@code unit_c[end]/unit_c[start] − 1}, 가격 수익률)로,
 * 기여는 순유입을 뺀 {@code (V_c[end] − V_c[start] − Σ_{(start,end]} flow_c) / T[start]}로 정의한다.
 * 리밸런싱마다 자산군 순유입 합이 0이라 Σ기여 = 구간 수익률 항등식이 유지된다.
 * 보유 금액 0원 자산의 기여는 0이고, 수익률은 정의할 수 없어 null이다.
 */
public final class ContributionCalc {

    private ContributionCalc() {
    }

    /** 매수 후 보유 (v1.2와 동일). */
    public static List<AssetContribution> compute(Map<AssetClass, double[]> classValues,
                                                  double[] total, int start, int end) {
        List<AssetContribution> out = new ArrayList<>(AssetClass.values().length);
        for (AssetClass c : AssetClass.values()) {
            double[] v = classValues.get(c);
            double sv = v[start];
            if (sv <= 0) {
                out.add(new AssetContribution(c, 0.0, null, 0.0));
                continue;
            }
            double weight = sv / total[start];
            double ret = v[end] / sv - 1.0;
            out.add(new AssetContribution(c, weight, ret, weight * ret));
        }
        return out;
    }

    /**
     * 정기 리밸런싱 포함 (v1.3). {@code flows}는 {@link PortfolioSimulator.Simulation#flows()}.
     * 리밸런싱이 구간 밖에만 있으면 매수 후 보유 식과 같은 값이다.
     */
    public static List<AssetContribution> compute(Map<AssetClass, double[]> classValues, UnitPaths up,
                                                  double[][] flows, double[] total, int start, int end) {
        double[][] unit = up.byClass();
        List<AssetContribution> out = new ArrayList<>(AssetClass.values().length);
        for (AssetClass c : AssetClass.values()) {
            int i = c.ordinal();
            double[] v = classValues.get(c);
            double sv = v[start];
            if (sv <= 0 || unit[i] == null) {
                out.add(new AssetContribution(c, 0.0, null, 0.0));
                continue;
            }
            double weight = sv / total[start];
            double priceReturn = unit[i][end] / unit[i][start] - 1.0;
            double inflow = 0.0;
            for (int t = start + 1; t <= end; t++) inflow += flows[i][t];
            double contribution = (v[end] - sv - inflow) / total[start];
            out.add(new AssetContribution(c, weight, priceReturn, contribution));
        }
        return out;
    }
}
