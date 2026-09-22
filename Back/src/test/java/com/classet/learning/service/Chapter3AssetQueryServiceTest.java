package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.spi.TradingCalendar;
import com.classet.global.exception.BusinessException;
import com.classet.learning.dto.Chapter3AssetQuery;
import com.classet.learning.dto.Chapter3AssetResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMasterType;
import com.classet.marketdata.model.AvailableAsset;
import com.classet.marketdata.repository.AssetAvailabilityRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.ClassPathResource;

class Chapter3AssetQueryServiceTest {

    private static final LocalDate REQUESTED_START = LocalDate.of(2020, 2, 19);
    private static final LocalDate REQUESTED_END = LocalDate.of(2020, 3, 23);
    private static final LocalDate ACTUAL_START = LocalDate.of(2020, 2, 20);
    private static final LocalDate ACTUAL_END = LocalDate.of(2020, 3, 20);
    private static final EngineConfig CONFIG = EngineConfig.defaults();

    private AssetAvailabilityRepository repository;
    private TradingCalendar calendar;
    private Chapter3AssetQueryService service;

    @BeforeEach
    void setUp() {
        Chapter3ScenarioStore scenarioStore = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"));
        repository = mock(AssetAvailabilityRepository.class);
        calendar = mock(TradingCalendar.class);
        Chapter3ScenarioPeriodResolver periodResolver =
                new Chapter3ScenarioPeriodResolver(calendar, CONFIG);
        service = new Chapter3AssetQueryService(scenarioStore, repository, periodResolver, CONFIG);
    }

    @Test
    void scenarioDatesAreAdjustedAndEngineMissingLimitIsUsedForEtfQuery() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(ACTUAL_START);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END)).thenReturn(ACTUAL_END);
        when(repository.findAvailableAcrossPeriod(
                AssetMasterType.ETF, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays()))
                .thenReturn(List.of(
                        new AvailableAsset("069500", "KODEX 200", "국내 시장지수", null),
                        new AvailableAsset("102110", "TIGER 200", "국내 시장지수", null)));

        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .containsExactly(
                        new Chapter3AssetResponse("069500", "KODEX 200", "국내 시장지수", null),
                        new Chapter3AssetResponse("102110", "TIGER 200", "국내 시장지수", null));

        verify(calendar).nextTradingDayOnOrAfter(REQUESTED_START);
        verify(calendar).prevTradingDayOnOrBefore(REQUESTED_END);
        verify(repository).findAvailableAcrossPeriod(
                AssetMasterType.ETF, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays());
    }

    @Test
    void stockQueryUsesOnlyStockCandidates() {
        givenTradingPeriod();
        when(repository.findAvailableAcrossPeriod(
                AssetMasterType.STOCK, ACTUAL_START, ACTUAL_END, CONFIG.ffillLimitDays()))
                .thenReturn(List.of(new AvailableAsset("005930", "삼성전자", "IT", "반도체와반도체장비")));

        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("STOCK")))
                .containsExactly(new Chapter3AssetResponse("005930", "삼성전자", "IT", "반도체와반도체장비"));
    }

    @Test
    void emptyRepositoryResultReturnsEmptyList() {
        givenTradingPeriod();
        when(repository.findAvailableAcrossPeriod(any(), any(), any(), anyInt()))
                .thenReturn(List.of());

        assertThat(service.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF"))).isEmpty();
    }

    @ParameterizedTest
    @NullSource
    @ValueSource(strings = {"", "BOND", "etf", "stock"})
    void missingOrUnsupportedTypeIsInvalidRequest(String type) {
        assertThatThrownBy(() -> service.findAssets("SCENARIO_01", new Chapter3AssetQuery(type)))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.INVALID_SCENARIO_ASSET_TYPE));

        verify(calendar, never()).nextTradingDayOnOrAfter(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void unknownScenarioIsLearningScenarioNotFound() {
        assertThatThrownBy(() -> service.findAssets("UNKNOWN", new Chapter3AssetQuery("ETF")))
                .isInstanceOf(BusinessException.class)
                .satisfies(exception -> assertThat(((BusinessException) exception).getErrorCode())
                        .isEqualTo(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND));

        verify(calendar, never()).nextTradingDayOnOrAfter(any());
        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    @Test
    void missingTradingCalendarDataIsServerDataError() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(null);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END)).thenReturn(ACTUAL_END);

        assertThatThrownBy(() -> service.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("거래일 데이터가 없습니다");

        verify(repository, never()).findAvailableAcrossPeriod(any(), any(), any(), anyInt());
    }

    private void givenTradingPeriod() {
        when(calendar.nextTradingDayOnOrAfter(REQUESTED_START)).thenReturn(ACTUAL_START);
        when(calendar.prevTradingDayOnOrBefore(REQUESTED_END)).thenReturn(ACTUAL_END);
    }
}
