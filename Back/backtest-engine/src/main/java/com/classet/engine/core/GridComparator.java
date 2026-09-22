package com.classet.engine.core;

import com.classet.engine.api.ComparisonType;
import com.classet.engine.core.PortfolioSimulator.UnitPaths;

import java.util.ArrayList;
import java.util.List;

/**
 * 같은 조건 비교의 격자 탐색 (계산 정책 §6, v1.2).
 *
 * <ul>
 *   <li>네 자산 비중을 stepPct 단위 격자(합 100, 0 허용)로 훑는다. 5%p → 1,771조합</li>
 *   <li>주식 내부 구성(종목·분할 비율)은 사용자와 동일 — 사용자 주식 정규화 경로를 그대로 사용</li>
 *   <li>사용자 주식 금액이 0원이면 "같은 주식 구성"이 없으므로 주식 0% 고정 (231조합)</li>
 *   <li>선택은 <b>사용자 결과를 기준선으로 둔 제약 비교</b>다. 매수 후 보유 가치는 비중의 선형 결합이라
 *       무제약 수익률 최대는 항상 최고 수익 자산 100%, 무제약 낙폭 최소는 항상 현금 100%(콜금리 ≥ 0)가 나온다.
 *       그래서 "사용자보다 엄격히 나은" 조합만 후보로 삼고, 후보가 없으면 그 유형을 생략한다</li>
 *   <li>동률은 사용자 비중과의 L1 거리 최소 → 사전순으로 결정 (재현 가능성)</li>
 * </ul>
 */
public final class GridComparator {

    private static final double EPS = 1e-12;

    private GridComparator() {
    }

    /**
     * 사용자 결과 기준선.
     *
     * @param returnRate  사용자 누적 수익률
     * @param maxDrawdown 사용자 최대 낙폭 (0 또는 음수)
     * @param weightsPct  사용자 자산군 비중(%) STOCK·BOND·GOLD·CASH 순 — 동률·근접 판정용
     */
    public record Baseline(double returnRate, double maxDrawdown, double[] weightsPct) {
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
     * 승자 탐색. 유형별로 후보가 없으면 그 유형은 결과에 없다 (0~3개).
     *
     * <ul>
     *   <li>{@code SAME_RISK_MAX_RETURN}: mdd ≥ 사용자 mdd 이고 수익률 > 사용자 수익률인 조합 중 수익률 최대</li>
     *   <li>{@code SAME_RETURN_MIN_RISK}: 수익률 ≥ 사용자 수익률 이고 mdd > 사용자 mdd인 조합 중 mdd 최대</li>
     *   <li>{@code NEAREST_BETTER}: 둘 다 사용자 이상이고 하나는 엄격히 나은 조합 중 사용자 비중과 L1 거리 최소</li>
     * </ul>
     *
     * @param user         사용자 결과 기준선 (정확한 비중으로 계산한 수익률·mdd — 격자 위에 없어도 된다)
     * @param rebalanceIdx 사용자와 같은 리밸런싱 실행일 인덱스 ({@link RebalanceSchedule#indices}). 비면 매수 후 보유.
     *                     비교 조합에도 같은 주기를 적용해야 "같은 조건" 비교다 (계산 정책 v1.3 §6)
     */
    public static List<Winner> winners(UnitPaths up, Baseline user, int stepPct, int[] rebalanceIdx) {
        boolean stockAllowed = up.stock() != null;
        List<int[]> combos = combos(stepPct, stockAllowed);
        int m = combos.size();
        double[] ret = new double[m];
        double[] mdd = new double[m];
        if (rebalanceIdx == null || rebalanceIdx.length == 0) {
            evaluate(up, combos, ret, mdd);
        } else {
            evaluateRebalanced(up, combos, rebalanceIdx, ret, mdd);
        }

        double userRet = user.returnRate();
        double userMdd = user.maxDrawdown();
        Best sameRisk = new Best(user.weightsPct());
        Best sameReturn = new Best(user.weightsPct());
        Best nearest = new Best(user.weightsPct());

        for (int i = 0; i < m; i++) {
            int[] w = combos.get(i);
            boolean riskOk = mdd[i] >= userMdd - EPS;
            boolean returnOk = ret[i] >= userRet - EPS;
            boolean returnBetter = ret[i] > userRet + EPS;
            boolean riskBetter = mdd[i] > userMdd + EPS;

            if (riskOk && returnBetter) {
                sameRisk.offerMax(ret[i], w);
            }
            if (returnOk && riskBetter) {
                sameReturn.offerMax(mdd[i], w);          // mdd ≤ 0 — 최댓값이 최소 낙폭
            }
            if (riskOk && returnOk && (returnBetter || riskBetter)) {
                nearest.offerMax(-nearest.l1Distance(w), w); // 거리 최소 = 음의 거리 최대, 동률은 사전순
            }
        }

        List<Winner> out = new ArrayList<>(3);
        if (sameRisk.weights != null) out.add(new Winner(ComparisonType.SAME_RISK_MAX_RETURN, sameRisk.weights));
        if (sameReturn.weights != null) out.add(new Winner(ComparisonType.SAME_RETURN_MIN_RISK, sameReturn.weights));
        if (nearest.weights != null) out.add(new Winner(ComparisonType.NEAREST_BETTER, nearest.weights));
        return out;
    }

    /** 정기 리밸런싱 조합: 세그먼트별 재정규화 경로({@link PortfolioSimulator#totalPath(UnitPaths, double[], int[])})로 수익률·MDD. */
    private static void evaluateRebalanced(UnitPaths up, List<int[]> combos, int[] rebalanceIdx,
                                           double[] ret, double[] mdd) {
        double[] weights = new double[4];
        for (int i = 0; i < combos.size(); i++) {
            int[] w = combos.get(i);
            for (int c = 0; c < 4; c++) weights[c] = w[c] / 100.0;
            double[] total = PortfolioSimulator.totalPath(up, weights, rebalanceIdx);
            ret[i] = Metrics.cumulativeReturn(total);
            mdd[i] = Metrics.maxDrawdown(total).mdd();
        }
    }

    /** 조합별 누적 수익률과 최대 낙폭. 매수 후 보유라 조합 가치 = 비중 × 자산군 정규화 경로의 합 (시작 = 1). */
    private static void evaluate(UnitPaths up, List<int[]> combos, double[] ret, double[] mdd) {
        int n = up.length();
        double[] stock = up.stock();
        double[] bond = up.bond();
        double[] gold = up.gold();
        double[] cash = up.cash();

        for (int i = 0; i < combos.size(); i++) {
            int[] w = combos.get(i);
            double f0 = w[0] / 100.0;
            double f1 = w[1] / 100.0;
            double f2 = w[2] / 100.0;
            double f3 = w[3] / 100.0;

            double peak = 1.0;
            double worst = 0.0;
            double last = 0.0;
            for (int t = 0; t < n; t++) {
                double v = f1 * bond[t] + f2 * gold[t] + f3 * cash[t];
                if (f0 > 0) v += f0 * stock[t];
                if (v > peak) {
                    peak = v;
                } else {
                    double dd = v / peak - 1.0;
                    if (dd < worst) worst = dd;
                }
                last = v;
            }
            ret[i] = last - 1.0; // v0 = 1
            mdd[i] = worst;
        }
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
