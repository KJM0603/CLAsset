package com.classet.engine;

import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.engine.api.Holding;
import com.classet.engine.support.FixtureCalendar;
import com.classet.engine.support.FixturePrices;
import com.classet.engine.support.FixtureRates;
import com.classet.engine.support.Fixtures;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * T5: 결측 처리 (계산 정책 §1) — 연속 결측 ≤ 한도(5거래일)는 직전값 채움,
 * 초과는 INCOMPLETE_DATA 차단. 데이터 시작일이 늦으면 ASSET_DATA_MISSING (룩어헤드 방지).
 */
class T5DataQualityTest {

    private final EngineConfig cfg = EngineConfig.defaults().withMinSpanYears(0); // ffillLimit 5

    private BacktestEngine engine(FixturePrices prices) {
        return new BacktestEngine(prices, new FixtureCalendar(), new FixtureRates(0.0), cfg);
    }

    private BacktestSpec spec(String assetId, LocalDate start, LocalDate end) {
        return new BacktestSpec(1_000_000L, start, end,
                List.of(new Holding(assetId, 1_000_000L)), List.of(), 0, 0, 0);
    }

    @Test
    @DisplayName("T5: 연속 결측 5거래일 → ffill로 통과, 결측 구간 가치는 직전값 유지")
    void gapWithinLimitIsForwardFilled() {
        List<LocalDate> axis = Fixtures.weekdays(LocalDate.of(2020, 3, 2), 20);
        FixturePrices prices = new FixturePrices()
                .putCsv("T5G5", "t5_gap5.csv")
                .putFlat("BOND_REP", axis, 1.0)
                .putFlat("GOLD_REP", axis, 1.0);

        BacktestResult r = engine(prices).run(spec("T5G5", LocalDate.of(2020, 3, 2), LocalDate.of(2020, 3, 27)));

        assertEquals(119.0 / 100.0 - 1.0, r.returnRate(), 1e-12);
        // 결측 구간(3/9~3/13, 인덱스 5~9)은 직전값(3/6, 인덱스 4)과 같아야 한다
        assertEquals(r.dailyValues()[4], r.dailyValues()[9], 0.0);
    }

    @Test
    @DisplayName("T5: 연속 결측 6거래일 → INCOMPLETE_DATA 차단, 자산 식별자 명시")
    void gapOverLimitIsBlocked() {
        List<LocalDate> axis = Fixtures.weekdays(LocalDate.of(2020, 3, 2), 20);
        FixturePrices prices = new FixturePrices()
                .putCsv("T5G6", "t5_gap6.csv")
                .putFlat("BOND_REP", axis, 1.0)
                .putFlat("GOLD_REP", axis, 1.0);

        EngineException ex = assertThrows(EngineException.class, () ->
                engine(prices).run(spec("T5G6", LocalDate.of(2020, 3, 2), LocalDate.of(2020, 3, 27))));
        assertEquals(ErrorCode.INCOMPLETE_DATA, ex.code());
        assertTrue(ex.getMessage().contains("T5G6"));
    }

    @Test
    @DisplayName("T5: 데이터 시작일이 분석 시작일보다 늦으면 ASSET_DATA_MISSING")
    void dataStartingAfterAnalysisStartIsBlocked() {
        List<LocalDate> axis = Fixtures.weekdays(LocalDate.of(2020, 2, 24), 25);
        FixturePrices prices = new FixturePrices()
                .putCsv("T5G5", "t5_gap5.csv") // 데이터 시작 2020-03-02
                .putFlat("BOND_REP", axis, 1.0)
                .putFlat("GOLD_REP", axis, 1.0);

        EngineException ex = assertThrows(EngineException.class, () ->
                engine(prices).run(spec("T5G5", LocalDate.of(2020, 2, 24), LocalDate.of(2020, 3, 27))));
        assertEquals(ErrorCode.ASSET_DATA_MISSING, ex.code());
    }
}
