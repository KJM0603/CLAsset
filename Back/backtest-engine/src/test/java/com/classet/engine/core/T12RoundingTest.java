package com.classet.engine.core;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T12: DB 경계 반올림 (계산 정책 §4 규칙 A·B·C).
 *
 * <p>자산군 네 개를 각각 반올림하면 합이 총액과 1~3원 어긋난다.
 * 화면에서 자산군 금액을 더한 값이 총액과 다르게 보이는 것이 제일 나쁘므로,
 * 잔차는 가장 큰 자산군이 흡수한다.
 */
class T12RoundingTest {

    @Test
    @DisplayName("T12: 규칙 A — 자산군 평가금 합 = 총 평가금 (내림 쪽 잔차)")
    void allocateAbsorbsUnderflow() {
        // 1/3씩 나눠 가진 세 자산군: 각각 반올림하면 9,999,999원 → 1원이 빈다
        double[] raw = {3_333_333.33, 3_333_333.33, 3_333_333.34, 0.0};
        long total = Rounding.won(raw[0] + raw[1] + raw[2] + raw[3]);

        long[] out = Rounding.allocate(raw, total);

        assertEquals(10_000_000L, total);
        assertEquals(total, out[0] + out[1] + out[2] + out[3], "합이 총액과 정확히 일치해야 한다");
        assertEquals(3_333_333L, out[0]);
        assertEquals(3_333_333L, out[1]);
        assertEquals(3_333_334L, out[2], "잔차는 가장 큰 자산군이 흡수한다");
        assertEquals(0L, out[3], "미투자 자산군은 0원 그대로");
    }

    @Test
    @DisplayName("T12: 규칙 A — 반올림이 올림으로 몰려도 합이 유지된다")
    void allocateAbsorbsOverflow() {
        // 넷 다 올림되어 합이 총액을 1원 넘어서는 경우
        double[] raw = {4_000_000.6, 3_000_000.6, 2_000_000.6, 999_998.2};
        long total = Rounding.won(raw[0] + raw[1] + raw[2] + raw[3]);

        long[] out = Rounding.allocate(raw, total);

        assertEquals(10_000_000L, total);
        assertEquals(total, out[0] + out[1] + out[2] + out[3]);
        assertEquals(4_000_000L, out[0], "가장 큰 자산군이 초과분을 되돌린다");
        assertEquals(3_000_001L, out[1]);
    }

    @Test
    @DisplayName("T12: 규칙 B — 비중 합 = 1, NUMERIC(15,8)에 손실 없이 들어간다")
    void sharesSumToExactlyOne() {
        // 1/2 + 1/6 × 3: 소수 8자리로 반올림하면 합이 1.00000001이 된다
        double[] raw = {0.5, 1.0 / 6, 1.0 / 6, 1.0 / 6};

        double[] out = Rounding.shares(raw);

        BigDecimal sum = BigDecimal.ZERO;
        for (double s : out) {
            BigDecimal stored = BigDecimal.valueOf(s);
            assertTrue(stored.scale() <= Rounding.RATIO_SCALE,
                    "어댑터가 setScale(8) 할 때 반올림이 일어나면 안 된다: " + stored);
            sum = sum.add(stored);
        }
        assertEquals(0, sum.compareTo(BigDecimal.ONE), "저장된 비중의 합이 정확히 1이어야 한다: " + sum);
        assertEquals(0.49999999, out[0], 0.0, "잔차는 가장 큰 비중이 흡수한다");
        assertEquals(0.16666667, out[1], 0.0);
    }

    @Test
    @DisplayName("T12: 규칙 C — 원 단위 반올림은 BigDecimal HALF_UP과 같은 결과를 낸다")
    void wonMatchesHalfUp() {
        // 금액은 항상 양수라 Math.round(half-up)와 BigDecimal.HALF_UP이 일치한다.
        // 일별 곡선·최종 평가금·자산군 평가금이 모두 이 함수를 써야 양 끝단이 맞는다.
        double[] samples = {0.4, 0.5, 1.5, 2.5, 1_234_567.49, 1_234_567.5, 9_999_999.999};
        for (double v : samples) {
            long expected = BigDecimal.valueOf(v).setScale(0, RoundingMode.HALF_UP).longValueExact();
            assertEquals(expected, Rounding.won(v), "값 " + v);
        }
    }
}
