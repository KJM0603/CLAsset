package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ClassPathResource;

@ExtendWith(MockitoExtension.class)
class Chapter3ScenarioPeriodResolverTest {

    @Mock
    private TradingCalendar tradingCalendar;

    private Chapter3ScenarioPeriodResolver resolver;
    private Chapter3Scenario scenario;

    @BeforeEach
    void setUp() {
        resolver = new Chapter3ScenarioPeriodResolver(tradingCalendar, EngineConfig.defaults());
        scenario = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"))
                .findScenario("SCENARIO_01");
    }

    @Test
    void rejectsPeriodThatCollapsesToOneTradingDay() {
        LocalDate onlyTradingDay = LocalDate.of(2020, 2, 19);
        when(tradingCalendar.nextTradingDayOnOrAfter(scenario.investmentPeriod().startDate()))
                .thenReturn(onlyTradingDay);
        when(tradingCalendar.prevTradingDayOnOrBefore(scenario.investmentPeriod().endDate()))
                .thenReturn(onlyTradingDay);

        assertThatThrownBy(() -> resolver.resolve(scenario))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("거래일 데이터가 없습니다");
    }
}
