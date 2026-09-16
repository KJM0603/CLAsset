package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.classet.calculation.BacktestEngineFactory;
import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.BacktestEngine;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.EngineConfig;
import com.classet.engine.api.Holding;
import com.classet.learning.scenario.model.Chapter3BacktestExecution;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ClassPathResource;

@ExtendWith(MockitoExtension.class)
class Chapter3BacktestExecutorTest {

    @Mock
    private BacktestEngineFactory engineFactory;
    @Mock
    private Chapter3DefaultStockProvider defaultStockProvider;
    @Mock
    private BacktestEngine engine;

    private Chapter3BacktestExecutor executor;
    private Chapter3Scenario scenario;

    @BeforeEach
    void setUp() {
        executor = new Chapter3BacktestExecutor(engineFactory, defaultStockProvider);
        scenario = new Chapter3ScenarioStore(
                new ObjectMapper().findAndRegisterModules(),
                new ClassPathResource("data/learning/chapter3-scenarios.json"))
                .findScenario("SCENARIO_01");
        lenient().when(engineFactory.createForChapter3()).thenReturn(engine);
        lenient().when(engine.config()).thenReturn(EngineConfig.defaults().withMinSpanYears(
                0, EngineConfig.CHAPTER3_CALCULATION_POLICY_VERSION));
        lenient().when(engine.runFixedAllocations(any(), any())).thenReturn(List.of(
                org.mockito.Mockito.mock(BacktestResult.class),
                org.mockito.Mockito.mock(BacktestResult.class),
                org.mockito.Mockito.mock(BacktestResult.class),
                org.mockito.Mockito.mock(BacktestResult.class),
                org.mockito.Mockito.mock(BacktestResult.class)));
    }

    @Test
    void executesUserAndFourComparisonsInConfiguredOrderAndPreservesStockComposition() {
        BacktestSpec userSpec = spec(
                List.of(new Holding("ETF-A", 2_000_000L)),
                List.of(new Holding("STOCK-B", 1_000_000L)),
                4_000_000L, 1_000_000L, 2_000_000L);

        Chapter3BacktestExecution execution = executor.execute(resolved(userSpec));

        assertThat(execution.comparisons())
                .extracting(comparison -> comparison.strategy().comparisonType())
                .containsExactly("CONSERVATIVE", "MODERATE", "GROWTH", "AGGRESSIVE");
        assertThat(execution.calculationPolicyVersion())
                .isEqualTo(EngineConfig.CHAPTER3_CALCULATION_POLICY_VERSION);
        ArgumentCaptor<BacktestSpec> composition = ArgumentCaptor.forClass(BacktestSpec.class);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<AssetClassAmounts>> allocations = ArgumentCaptor.forClass(List.class);
        verify(engine).runFixedAllocations(composition.capture(), allocations.capture());
        assertThat(composition.getValue()).isSameAs(userSpec);
        assertThat(allocations.getValue()).extracting(
                        AssetClassAmounts::stockAmount,
                        AssetClassAmounts::bondAmount,
                        AssetClassAmounts::goldAmount,
                        AssetClassAmounts::cashAmount)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(3_000_000L, 4_000_000L, 1_000_000L, 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple(1_000_000L, 5_000_000L, 1_000_000L, 3_000_000L),
                        org.assertj.core.groups.Tuple.tuple(3_000_000L, 4_000_000L, 1_000_000L, 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple(5_000_000L, 3_000_000L, 1_000_000L, 1_000_000L),
                        org.assertj.core.groups.Tuple.tuple(7_000_000L, 2_000_000L, 500_000L, 500_000L));
        verify(defaultStockProvider, never()).findTopFiveAssetIds(any());
    }

    @Test
    void zeroUserStockUsesFiveHistoricalStocksAtEqualWeights() {
        when(defaultStockProvider.findTopFiveAssetIds(scenario))
                .thenReturn(List.of("S1", "S2", "S3", "S4", "S5"));
        BacktestSpec userSpec = spec(List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L);

        executor.execute(resolved(userSpec));

        ArgumentCaptor<BacktestSpec> composition = ArgumentCaptor.forClass(BacktestSpec.class);
        verify(engine).runFixedAllocations(composition.capture(), any());
        BacktestSpec conservative = composition.getValue();
        assertThat(conservative.etfHoldings()).isEmpty();
        assertThat(conservative.stockHoldings())
                .extracting(Holding::assetId, Holding::amount)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("S1", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("S2", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("S3", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("S4", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("S5", 2_000_000L));
        assertThat(conservative.bondAmount()).isZero();
        assertThat(conservative.goldAmount()).isZero();
        assertThat(conservative.cashAmount()).isZero();
    }

    @Test
    void zeroUserStockCompositionDoesNotDependOnFirstComparisonStockPercent() {
        when(defaultStockProvider.findTopFiveAssetIds(any()))
                .thenReturn(List.of("S1", "S2", "S3", "S4", "S5"));
        scenario = withFirstComparisonStockPercentZero(scenario);
        BacktestSpec userSpec = spec(List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L);

        executor.execute(resolved(userSpec));

        ArgumentCaptor<BacktestSpec> composition = ArgumentCaptor.forClass(BacktestSpec.class);
        verify(engine).runFixedAllocations(composition.capture(), any());
        assertThat(composition.getValue().stockTotal()).isEqualTo(10_000_000L);
        assertThat(composition.getValue().stockHoldings())
                .extracting(Holding::amount)
                .containsExactly(2_000_000L, 2_000_000L, 2_000_000L, 2_000_000L, 2_000_000L);
    }

    @Test
    void incompleteDefaultStockDataFailsTheWholeExecution() {
        when(defaultStockProvider.findTopFiveAssetIds(scenario)).thenReturn(List.of("S1"));
        BacktestSpec userSpec = spec(List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L);

        assertThatThrownBy(() -> executor.execute(resolved(userSpec)))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("5개");
        verify(engineFactory, never()).createForChapter3();
    }

    private ResolvedChapter3Backtest resolved(BacktestSpec spec) {
        return new ResolvedChapter3Backtest(scenario, spec, List.of(), List.of());
    }

    private Chapter3Scenario withFirstComparisonStockPercentZero(Chapter3Scenario source) {
        List<Chapter3Scenario.ComparisonStrategy> strategies =
                new ArrayList<>(source.comparisonStrategies());
        Chapter3Scenario.ComparisonStrategy first = strategies.getFirst();
        strategies.set(0, new Chapter3Scenario.ComparisonStrategy(
                first.comparisonType(), first.name(), 0, 60, 10, 30));
        return new Chapter3Scenario(
                source.scenarioId(),
                source.title(),
                source.decisionDate(),
                source.decisionPoint(),
                source.decisionPointLabel(),
                source.investmentPeriod(),
                source.totalAmount(),
                source.currency(),
                source.concepts(),
                source.introduction(),
                source.economicIssues(),
                source.marketConditions(),
                source.investmentPolicy(),
                source.allocationRules(),
                source.defaultComparisonStockCodes(),
                strategies);
    }

    private BacktestSpec spec(
            List<Holding> etf,
            List<Holding> stocks,
            long bond,
            long gold,
            long cash
    ) {
        return new BacktestSpec(
                10_000_000L,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                etf,
                stocks,
                bond,
                gold,
                cash);
    }
}
