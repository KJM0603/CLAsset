package com.classet.learning.service;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.Chapter3TradingPeriod;
import java.time.LocalDate;
import org.springframework.stereotype.Component;

/** Chapter 3 조회와 백테스트 준비가 공유하는 시나리오 거래일 보정 기준. */
@Component
public class Chapter3ScenarioPeriodResolver {

    private final TradingCalendar tradingCalendar;
    private final EngineConfig engineConfig;

    public Chapter3ScenarioPeriodResolver(TradingCalendar tradingCalendar, EngineConfig engineConfig) {
        this.tradingCalendar = tradingCalendar;
        this.engineConfig = engineConfig;
    }

    public Chapter3TradingPeriod resolve(Chapter3Scenario scenario) {
        LocalDate requestedStart = scenario.investmentPeriod().startDate();
        LocalDate requestedEnd = scenario.investmentPeriod().endDate();
        if (requestedStart.isBefore(engineConfig.supportStart())
                || requestedEnd.isAfter(engineConfig.supportEnd())) {
            throw new MarketDataUnavailableException(
                    "Chapter 3 시나리오 기간이 시장 데이터 지원 범위를 벗어났습니다: "
                            + scenario.scenarioId());
        }

        LocalDate actualStart = tradingCalendar.nextTradingDayOnOrAfter(requestedStart);
        LocalDate actualEnd = tradingCalendar.prevTradingDayOnOrBefore(requestedEnd);
        if (actualStart == null || actualEnd == null || !actualStart.isBefore(actualEnd)) {
            throw new MarketDataUnavailableException(
                    "Chapter 3 시나리오 기간의 거래일 데이터가 없습니다: " + scenario.scenarioId());
        }
        return new Chapter3TradingPeriod(actualStart, actualEnd);
    }
}
