package com.classet.engine.core;

import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetContribution;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 구간별 자산군 성과 기여 (계산 정책 §5, API 명세 5.1 비고).
 * 기여 = 구간 시작 시점 비중 × 자산군 구간 수익률.
 * 보유 금액 0원 자산의 기여는 0이고, 수익률은 정의할 수 없어 null이다.
 */
public final class ContributionCalc {

    private ContributionCalc() {
    }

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
}
