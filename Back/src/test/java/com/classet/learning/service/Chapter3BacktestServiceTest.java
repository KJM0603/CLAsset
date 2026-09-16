package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineException;
import com.classet.engine.api.ErrorCode;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.scenario.model.Chapter3BacktestExecution;
import com.classet.learning.scenario.model.Chapter3ComparisonExecution;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.DataVersion;
import com.classet.marketdata.repository.DataVersionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ClassPathResource;

@ExtendWith(MockitoExtension.class)
class Chapter3BacktestServiceTest {

    @Mock
    private Chapter3AssetResolver assetResolver;
    @Mock
    private DataVersionRepository dataVersionRepository;
    @Mock
    private Chapter3BacktestExecutor backtestExecutor;
    @Mock
    private Chapter3BacktestResponseMapper responseMapper;
    @Mock
    private DataVersion dataVersion;

    private Chapter3BacktestService service;
    private Chapter3Scenario scenario;
    private ResolvedChapter3Backtest resolved;
    private Chapter3BacktestRequest request;

    @BeforeEach
    void setUp() {
        service = new Chapter3BacktestService(
                assetResolver, dataVersionRepository, backtestExecutor, responseMapper);
        scenario = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"))
                .findScenario("SCENARIO_01");
        resolved = new ResolvedChapter3Backtest(
                scenario, org.mockito.Mockito.mock(BacktestSpec.class), List.of(), List.of());
        request = new Chapter3BacktestRequest(List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L);
    }

    @Test
    void resolvesOnceReadsFinancialVersionExecutesOnceAndMapsWithoutPersistence() {
        Chapter3BacktestExecution execution = execution(4);
        Chapter3BacktestResponse response = org.mockito.Mockito.mock(Chapter3BacktestResponse.class);
        when(assetResolver.resolve("SCENARIO_01", request)).thenReturn(resolved);
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        when(dataVersion.getFinancialDataVersion()).thenReturn("fin-v1");
        when(backtestExecutor.execute(resolved)).thenReturn(execution);
        when(responseMapper.toResponse(resolved, execution, "fin-v1")).thenReturn(response);

        assertThat(service.run("SCENARIO_01", request)).isSameAs(response);

        verify(assetResolver).resolve("SCENARIO_01", request);
        verify(dataVersionRepository).findById((short) 1);
        verify(backtestExecutor).execute(resolved);
        verify(responseMapper).toResponse(resolved, execution, "fin-v1");
    }

    @Test
    void missingFinancialVersionStopsBeforeEngineExecution() {
        when(assetResolver.resolve("SCENARIO_01", request)).thenReturn(resolved);
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.run("SCENARIO_01", request))
                .isInstanceOf(MarketDataUnavailableException.class);

        verifyNoInteractions(backtestExecutor, responseMapper);
    }

    @Test
    void serverOwnedEngineFailureIsReportedAsInternalDataFailure() {
        when(assetResolver.resolve("SCENARIO_01", request)).thenReturn(resolved);
        when(dataVersionRepository.findById((short) 1)).thenReturn(Optional.of(dataVersion));
        when(dataVersion.getFinancialDataVersion()).thenReturn("fin-v1");
        when(backtestExecutor.execute(resolved))
                .thenThrow(new EngineException(ErrorCode.INCOMPLETE_DATA, "결측"));

        assertThatThrownBy(() -> service.run("SCENARIO_01", request))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("INCOMPLETE_DATA")
                .hasCauseInstanceOf(EngineException.class);

        verifyNoInteractions(responseMapper);
    }

    private Chapter3BacktestExecution execution(int comparisonCount) {
        BacktestResult userResult = org.mockito.Mockito.mock(BacktestResult.class);
        List<Chapter3ComparisonExecution> comparisons = scenario.comparisonStrategies().stream()
                .limit(comparisonCount)
                .map(strategy -> new Chapter3ComparisonExecution(
                        strategy,
                        new AssetClassAmounts(1_000_000L, 5_000_000L, 1_000_000L, 3_000_000L),
                        org.mockito.Mockito.mock(BacktestResult.class)))
                .toList();
        return new Chapter3BacktestExecution(userResult, comparisons, "calc-v1");
    }
}
