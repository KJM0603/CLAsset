package com.classet.engine;

import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** T9: 입력 검증 — 기능 명세서 PAGE-08 입력 규칙 + 계산 정책 §1·§4 */
class T9ValidationTest {

    private final BacktestEngine engine = new BacktestEngine(
            new FixturePrices(), new FixtureCalendar(), new FixtureRates(0.0), EngineConfig.defaults());

    private static BacktestSpec cashOnly(long total, long cash, LocalDate start, LocalDate end) {
        return new BacktestSpec(total, start, end, List.of(), List.of(), 0, 0, cash);
    }

    private void expect(ErrorCode code, BacktestSpec spec) {
        EngineException ex = assertThrows(EngineException.class, () -> engine.run(spec));
        assertEquals(code, ex.code());
    }

    @Test
    @DisplayName("T9: 만원 단위 위반")
    void amountUnit() {
        expect(ErrorCode.AMOUNT_UNIT_VIOLATION,
                cashOnly(10_000_005L, 10_000_005L, LocalDate.of(2020, 1, 6), LocalDate.of(2021, 6, 30)));
    }

    @Test
    @DisplayName("T9: 투자금 범위(10만~10억) 위반")
    void amountRange() {
        expect(ErrorCode.AMOUNT_OUT_OF_RANGE,
                cashOnly(50_000L, 50_000L, LocalDate.of(2020, 1, 6), LocalDate.of(2021, 6, 30)));
        expect(ErrorCode.AMOUNT_OUT_OF_RANGE,
                cashOnly(1_000_010_000L, 1_000_010_000L, LocalDate.of(2020, 1, 6), LocalDate.of(2021, 6, 30)));
    }

    @Test
    @DisplayName("T9: 자산 합계 ≠ 초기 투자금")
    void amountMismatch() {
        expect(ErrorCode.AMOUNT_MISMATCH,
                cashOnly(1_000_000L, 900_000L, LocalDate.of(2020, 1, 6), LocalDate.of(2021, 6, 30)));
    }

    @Test
    @DisplayName("T9: 음수 금액")
    void negativeAmount() {
        expect(ErrorCode.AMOUNT_NEGATIVE, new BacktestSpec(
                1_000_000L, LocalDate.of(2020, 1, 6), LocalDate.of(2021, 6, 30),
                List.of(), List.of(), -1, 0, 1_000_001L));
    }

    @Test
    @DisplayName("T9: 최소 1년 미만 기간")
    void periodTooShort() {
        expect(ErrorCode.PERIOD_TOO_SHORT,
                cashOnly(1_000_000L, 1_000_000L, LocalDate.of(2020, 1, 6), LocalDate.of(2020, 6, 30)));
    }

    @Test
    @DisplayName("T9: 지원 기간(2015-03-01~2026-07-31) 밖")
    void unsupportedRange() {
        expect(ErrorCode.UNSUPPORTED_RANGE,
                cashOnly(1_000_000L, 1_000_000L, LocalDate.of(2014, 12, 1), LocalDate.of(2016, 1, 5)));
        // 폐기된 정책 v1.1 시작일(2015-02-01)은 지원 기간 밖이어야 한다
        expect(ErrorCode.UNSUPPORTED_RANGE,
                cashOnly(1_000_000L, 1_000_000L, LocalDate.of(2015, 2, 1), LocalDate.of(2016, 3, 1)));
        expect(ErrorCode.UNSUPPORTED_RANGE,
                cashOnly(1_000_000L, 1_000_000L, LocalDate.of(2025, 1, 6), LocalDate.of(2026, 8, 15)));
    }

    @Test
    @DisplayName("T9: 종료일이 시작일보다 늦지 않음")
    void periodOrder() {
        expect(ErrorCode.PERIOD_ORDER,
                cashOnly(1_000_000L, 1_000_000L, LocalDate.of(2020, 6, 1), LocalDate.of(2020, 6, 1)));
    }
}
