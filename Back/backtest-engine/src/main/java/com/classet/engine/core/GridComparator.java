package com.classet.engine.core;

import com.classet.engine.api.ComparisonType;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;

import java.util.ArrayList;
import java.util.List;

/**
 * 같은 조건 비교의 격자 탐색 (계산 정책 §6).
 *
 * <ul>
 *   <li>네 자산 비중을 stepPct 단위 격자(합 100, 0 허용)로 훑는다. 5%p → 1,771조합</li>
 *   <li>주식 내부 구성(종목·분할 비율)은 사용자와 동일 — 사용자 주식 정규화 경로를 그대로 사용</li>
 *   <li>사용자 주식 금액이 0원이면 "같은 주식 구성"이 없으므로 주식 0% 고정 (231조합)</li>
 *   <li>동률은 사용자 비중과의 L1 거리 최소 → 사전순으로 결정 (재현 가능성)</li>
 * </ul>
 */
public final class GridComparator {

    private static final double EPS = 1e-12;

    private GridComparator() {
    }

    public record Winner(ComparisonType type, int[] weightsPct) {
    }

    /** stepPct 단위, 합 100 조합 (STOCK, BOND, GOLD, CASH 순) */
    public static List<int[]> combos(int stepPct, boolean stockAllowed) {
        if (stepPct <= 0 || 100 % stepPct != 0) {
            throw new IllegalArgumentException("격자 단위는 100의 약수여야 합니다: " + stepPct);
        }
        List<int[]> out = new ArrayList<>();
        int maxStock = stockAllowed ? 100 : 0;
        for (int s = 0; s <= maxStock; s += stepPct) {
            for (int b = 0; s + b <= 100; b += stepPct) {
                for (int g = 0; s + b + g <= 100; g += stepPct) {
                    out.add(new int[]{s, b, g, 100 - s - b - g});
                }
            }
        }
        return out;
    }

    /**
     * 승자 탐색. userMddWindow가 null(사용자 낙폭 없음)이면 MDD_DEFENSE는 생략한다.
     *
     * @param userMddWindow  사용자 MDD 구간 인덱스 {peak, trough}, 낙폭 없으면 null
     * @param userWeightsPct 사용자 자산군 비중(%) — 동률 판정용
     */
    public static List<Winner> winners(UnitPaths up, int[] userMddWindow, double[] userWeightsPct, int stepPct) {
        boolean stockAllowed = up.stock() != null;
        int n = up.length();
        double[] stock = up.stock();
        double[] bond = up.bond();
        double[] gold = up.gold();
        double[] cash = up.cash();

        Best maxReturn = new Best(userWeightsPct);
        Best minMdd = new Best(userWeightsPct);
        Best defense = new Best(userWeightsPct);

        for (int[] w : combos(stepPct, stockAllowed)) {
            double f0 = w[0] / 100.0;
            double f1 = w[1] / 100.0;
            double f2 = w[2] / 100.0;
            double f3 = w[3] / 100.0;

            double peak = 1.0;
            double mdd = 0.0;
            double windowStartValue = 0.0;
            double windowEndValue = 0.0;
            double last = 0.0;
            for (int t = 0; t < n; t++) {
                double v = f1 * bond[t] + f2 * gold[t] + f3 * cash[t];
                if (f0 > 0) v += f0 * stock[t];
                if (v > peak) {
                    peak = v;
                } else {
                    double dd = v / peak - 1.0;
                    if (dd < mdd) mdd = dd;
                }
                if (userMddWindow != null) {
                    if (t == userMddWindow[0]) windowStartValue = v;
                    if (t == userMddWindow[1]) windowEndValue = v;
                }
                last = v;
            }
            maxReturn.offerMax(last - 1.0, w);           // v0 = 1
            minMdd.offerMax(mdd, w);                     // mdd ≤ 0 — 최댓값이 최소 낙폭
            if (userMddWindow != null) {
                defense.offerMax(windowEndValue / windowStartValue - 1.0, w);
            }
        }

        List<Winner> out = new ArrayList<>(3);
        out.add(new Winner(ComparisonType.MAX_RETURN, maxReturn.weights));
        out.add(new Winner(ComparisonType.MIN_MDD, minMdd.weights));
        if (userMddWindow != null) {
            out.add(new Winner(ComparisonType.MDD_DEFENSE, defense.weights));
        }
        return out;
    }

    /** 최댓값 추적 + 동률 규칙(사용자 L1 거리 최소 → 사전순) */
    private static final class Best {
        private final double[] userPct;
        private double metric = Double.NEGATIVE_INFINITY;
        private double l1 = Double.MAX_VALUE;
        private int[] weights;

        private Best(double[] userPct) {
            this.userPct = userPct;
        }

        void offerMax(double m, int[] w) {
            if (weights == null || m > metric + EPS) {
                metric = m;
                weights = w;
                l1 = l1Distance(w);
                return;
            }
            if (m >= metric - EPS) { // 동률
                double d = l1Distance(w);
                if (d < l1 - EPS || (Math.abs(d - l1) <= EPS && lexLess(w, weights))) {
                    weights = w;
                    l1 = d;
                }
            }
        }

        private double l1Distance(int[] w) {
            double sum = 0;
            for (int i = 0; i < w.length; i++) {
                sum += Math.abs(w[i] - userPct[i]);
            }
            return sum;
        }

        private static boolean lexLess(int[] a, int[] b) {
            for (int i = 0; i < a.length; i++) {
                if (a[i] != b[i]) return a[i] < b[i];
            }
            return false;
        }
    }
}
