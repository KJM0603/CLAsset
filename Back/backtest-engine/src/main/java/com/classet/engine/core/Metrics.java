package com.classet.engine.core;

import java.util.Optional;

/** 수익률·최대 낙폭·20거래일 롤링 구간 (계산 정책 §5) */
public final class Metrics {

    /** 20거래일 기준 (기능 명세서 확정) */
    public static final int ROLLING_WINDOW = 20;

    private Metrics() {
    }

    /** 누적 수익률 = 최종 ÷ 최초 − 1 */
    public static double cumulativeReturn(double[] v) {
        return v[v.length - 1] / v[0] - 1.0;
    }

    /** 최대 낙폭과 그 구간(peak 인덱스 ~ trough 인덱스). 낙폭이 없으면 mdd=0, peak=trough=0. */
    public record Drawdown(double mdd, int peakIdx, int troughIdx) {
    }

    public static Drawdown maxDrawdown(double[] v) {
        double peak = v[0];
        int peakIdx = 0;
        double best = 0.0;
        int bestPeak = 0;
        int bestTrough = 0;
        for (int t = 1; t < v.length; t++) {
            if (v[t] > peak) {
                peak = v[t];
                peakIdx = t;
            } else {
                double dd = v[t] / peak - 1.0;
                if (dd < best) {
                    best = dd;
                    bestPeak = peakIdx;
                    bestTrough = t;
                }
            }
        }
        return new Drawdown(best, bestPeak, bestTrough);
    }

    /** 구간 [start, end]와 그 수익률 */
    public record Window(int start, int end, double ret) {
    }

    /** 20거래일 롤링 수익률의 최대 상승 구간. 상승(>0)이 없으면 empty. */
    public static Optional<Window> maxRolling(double[] v, int window) {
        Window best = null;
        for (int t = window; t < v.length; t++) {
            double r = v[t] / v[t - window] - 1.0;
            if (r > 0 && (best == null || r > best.ret())) {
                best = new Window(t - window, t, r);
            }
        }
        return Optional.ofNullable(best);
    }

    /** 20거래일 롤링 수익률의 최대 하락 구간. 하락(<0)이 없으면 empty. */
    public static Optional<Window> minRolling(double[] v, int window) {
        Window best = null;
        for (int t = window; t < v.length; t++) {
            double r = v[t] / v[t - window] - 1.0;
            if (r < 0 && (best == null || r < best.ret())) {
                best = new Window(t - window, t, r);
            }
        }
        return Optional.ofNullable(best);
    }
}
