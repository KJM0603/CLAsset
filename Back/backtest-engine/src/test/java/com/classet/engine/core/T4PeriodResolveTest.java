package com.classet.engine.core;

import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.support.FixtureCalendar;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * T4: 요청 기간 → 실제 계산 기간 (계산 정책 §1).
 * actualStart = 이후 첫 거래일, actualEnd = 이전 마지막 거래일.
 * 최소 1년: 기간(양끝 포함) 1년 ⇔ end ≥ start + 1년 − 1일.
 */
class T4PeriodResolveTest {

    private final FixtureCalendar cal = new FixtureCalendar();
    private final EngineConfig cfg = EngineConfig.defaults(); // minSpanYears = 1

    @Test
    @DisplayName("T4: 주말 요청일이 거래일로 보정된다")
    void weekendResolvesToTradingDays() {
        var rp = PeriodResolver.resolve(LocalDate.of(2020, 1, 4), LocalDate.of(2021, 1, 10), cfg, cal);
        assertEquals(LocalDate.of(2020, 1, 6), rp.actualStart()); // 토 → 월
        assertEquals(LocalDate.of(2021, 1, 8), rp.actualEnd());   // 일 → 금
    }

    @Test
    @DisplayName("T4: 최소 1년 경계 — start+1년−1일은 통과, 그보다 하루 짧으면 차단")
    void minSpanBoundary() {
        assertDoesNotThrow(() ->
                PeriodResolver.resolve(LocalDate.of(2020, 1, 6), LocalDate.of(2021, 1, 5), cfg, cal));
        EngineException ex = assertThrows(EngineException.class, () ->
                PeriodResolver.resolve(LocalDate.of(2020, 1, 6), LocalDate.of(2021, 1, 4), cfg, cal));
        assertEquals(ErrorCode.PERIOD_TOO_SHORT, ex.code());
    }
}
