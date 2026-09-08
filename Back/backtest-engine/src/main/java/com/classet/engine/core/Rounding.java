package com.classet.engine.core;

/**
 * DB 경계 반올림 (계산 정책 §4).
 *
 * <p>엔진 내부는 double로 계산하고, 저장·표시에 쓰는 원 단위 금액과 비중은 여기서 한 번만 확정한다.
 * 어댑터가 각자 반올림하면 자산군 네 개의 합이 총액과 1~3원 어긋나 화면에서 숫자가 맞지 않으므로,
 * 반올림은 반드시 이 클래스를 거친다.
 *
 * <ul>
 *   <li>규칙 A: 자산군별 평가금 합 = 총 평가금 — {@link #allocate(double[], long)}</li>
 *   <li>규칙 B: 자산군별 비중 합 = 1 — {@link #shares(double[])}</li>
 *   <li>규칙 C: 일별 곡선의 양 끝단이 초기 투자금·최종 평가금과 일치 — 모두 {@link #won(double)}을 쓰면 성립한다</li>
 * </ul>
 *
 * <p>잔차는 <b>가장 큰 자산군</b>이 흡수한다. 비중이 작은 자산에 몰아주면 상대 오차가 커지기 때문이다.
 */
public final class Rounding {

    /** 비중 저장 소수 자리수 (result_asset_ratio.ratio = NUMERIC(15,8)) */
    public static final int RATIO_SCALE = 8;

    private static final double RATIO_UNIT = 1e8;
    private static final long RATIO_UNIT_L = 100_000_000L;

    private Rounding() {
    }

    /**
     * 원 단위 반올림. 일별 평가금·최종 평가금·자산군 평가금이 모두 이 함수를 쓴다.
     * 금액은 항상 양수라 {@code Math.round}(half-up)와 {@code BigDecimal.HALF_UP}이 같은 결과를 낸다.
     */
    public static long won(double value) {
        return Math.round(value);
    }

    /**
     * 원 단위 배분 (규칙 A). 각 값을 원 단위로 반올림하되, 합이 정확히 {@code total}이 되도록
     * 잔차를 가장 큰 항목에 더한다. 잔차는 항목 수의 절반 원을 넘지 않는다.
     *
     * @param raw   자산군별 원시 평가금 (반올림 전)
     * @param total 맞춰야 할 총 평가금 — {@code won(합계)}
     */
    public static long[] allocate(double[] raw, long total) {
        long[] out = new long[raw.length];
        if (raw.length == 0) {
            return out;
        }
        long sum = 0;
        int biggest = 0;
        for (int i = 0; i < raw.length; i++) {
            out[i] = won(raw[i]);
            sum += out[i];
            if (raw[i] > raw[biggest]) {
                biggest = i;
            }
        }
        out[biggest] += total - sum;
        return out;
    }

    /**
     * 비중 배분 (규칙 B). 각 비중을 소수 8자리로 반올림하되, 합이 정확히 1이 되도록
     * 잔차를 가장 큰 항목에 더한다.
     *
     * <p>반환값은 1e-8 격자 위의 값이라 {@code BigDecimal.valueOf(v).setScale(8)}가 손실 없이 떨어진다.
     *
     * @param raw 자산군별 원시 비중 (합 ≈ 1)
     */
    public static double[] shares(double[] raw) {
        double[] out = new double[raw.length];
        if (raw.length == 0) {
            return out;
        }
        long[] units = new long[raw.length];
        long sum = 0;
        int biggest = 0;
        for (int i = 0; i < raw.length; i++) {
            units[i] = Math.round(raw[i] * RATIO_UNIT);
            sum += units[i];
            if (raw[i] > raw[biggest]) {
                biggest = i;
            }
        }
        units[biggest] += RATIO_UNIT_L - sum;
        for (int i = 0; i < raw.length; i++) {
            out[i] = units[i] / RATIO_UNIT;
        }
        return out;
    }
}
