package com.classet.engine.core;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** T7: 20거래일 롤링 최대 상승/하락 구간 (계산 정책 §5) */
class T7RollingWindowTest {

    @Test
    @DisplayName("T7: 단조 상승 — UP20은 [0,20], DOWN20 없음")
    void monotoneUpSeries() {
        double[] v = new double[25];
        for (int t = 0; t < v.length; t++) v[t] = 100 + t;

        var up = Metrics.maxRolling(v, 20).orElseThrow();
        assertEquals(0, up.start());
        assertEquals(20, up.end());
        assertEquals(120.0 / 100.0 - 1.0, up.ret(), 1e-12);
        assertTrue(Metrics.minRolling(v, 20).isEmpty());
    }

    @Test
    @DisplayName("T7: 단조 하락 — DOWN20은 롤링 수익률이 가장 낮은 [4,24], UP20 없음")
    void monotoneDownSeries() {
        double[] v = new double[25];
        for (int t = 0; t < v.length; t++) v[t] = 200 - 2 * t;

        var down = Metrics.minRolling(v, 20).orElseThrow();
        assertEquals(4, down.start());
        assertEquals(24, down.end());
        assertEquals(152.0 / 192.0 - 1.0, down.ret(), 1e-12);
        assertTrue(Metrics.maxRolling(v, 20).isEmpty());
    }

    @Test
    @DisplayName("T7: 20거래일 미만 시계열은 롤링 구간이 없다")
    void shortSeriesHasNoRollingWindows() {
        double[] v = {100, 110, 120};
        assertTrue(Metrics.maxRolling(v, 20).isEmpty());
        assertTrue(Metrics.minRolling(v, 20).isEmpty());
    }
}
