package com.classet.learning.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.engine.api.AssetClass;
import com.classet.engine.api.AssetClassAmounts;
import com.classet.engine.api.AssetOutcome;
import com.classet.engine.api.BacktestResult;
import com.classet.engine.api.BacktestSpec;
import com.classet.engine.api.Holding;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.scenario.model.Chapter3BacktestExecution;
import com.classet.learning.scenario.model.Chapter3ComparisonExecution;
import com.classet.learning.scenario.model.Chapter3Scenario;
import com.classet.learning.scenario.model.ResolvedChapter3Backtest;
import com.classet.learning.scenario.model.ResolvedSecurity;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.marketdata.entity.AssetMasterType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

class Chapter3BacktestResponseMapperTest {

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private final Chapter3BacktestResponseMapper mapper = new Chapter3BacktestResponseMapper();
    private Chapter3Scenario scenario;

    @BeforeEach
    void setUp() {
        scenario = new Chapter3ScenarioStore(
                objectMapper,
                new ClassPathResource("data/learning/chapter3-scenarios.json"))
                .findScenario("SCENARIO_01");
    }

    @Test
    void mapsV11OrderGraphVersionsAndOmitsPersistenceFields() throws Exception {
        BacktestSpec userSpec = new BacktestSpec(
                10_000_000L,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                List.of(new Holding("ETF-ID", 2_000_000L)),
                List.of(new Holding("STOCK-ID", 1_000_000L)),
                4_000_000L,
                1_000_000L,
                2_000_000L);
        ResolvedChapter3Backtest resolved = new ResolvedChapter3Backtest(
                scenario,
                userSpec,
                List.of(new ResolvedSecurity(
                        AssetMasterType.ETF, "ETF-ID", "069500", "KODEX 200", 2_000_000L)),
                List.of(new ResolvedSecurity(
                        AssetMasterType.STOCK, "STOCK-ID", "001200", "유진투자증권", 1_000_000L)));
        BacktestResult userResult = result(8_950_000L, -0.105, -0.124);
        List<Chapter3ComparisonExecution> comparisons = scenario.comparisonStrategies().stream()
                .map(strategy -> new Chapter3ComparisonExecution(
                        strategy,
                        comparisonAmounts(strategy.stockPercent(), strategy.bondPercent(),
                                strategy.goldPercent(), strategy.cashPercent()),
                        result(9_000_000L, -0.1, -0.12)))
                .toList();

        Chapter3BacktestResponse response = mapper.toResponse(
                resolved,
                new Chapter3BacktestExecution(userResult, comparisons, "calc-policy-v1.1"),
                "fin-v1");

        assertThat(response.result().versions().calculationPolicy().id())
                .isEqualTo(com.classet.result.dto.CalculationPolicyResponse.ENGINE_V1);
        assertThat(response.scenario().scenarioId()).isEqualTo("SCENARIO_01");
        assertThat(response.scenario().startDate()).isEqualTo(LocalDate.of(2020, 2, 19));
        assertThat(response.allocation().assets())
                .extracting("type", "amount")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("ETF", 2_000_000L),
                        org.assertj.core.groups.Tuple.tuple("STOCK", 1_000_000L),
                        org.assertj.core.groups.Tuple.tuple("BOND", 4_000_000L),
                        org.assertj.core.groups.Tuple.tuple("GOLD", 1_000_000L),
                        org.assertj.core.groups.Tuple.tuple("CASH", 2_000_000L));
        assertThat(response.allocation().assetClassAllocations())
                .extracting("type", "amount", "ratio")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("STOCK", 3_000_000L, decimal("0.30000000")),
                        org.assertj.core.groups.Tuple.tuple("BOND", 4_000_000L, decimal("0.40000000")),
                        org.assertj.core.groups.Tuple.tuple("GOLD", 1_000_000L, decimal("0.10000000")),
                        org.assertj.core.groups.Tuple.tuple("CASH", 2_000_000L, decimal("0.20000000")));
        assertThat(response.result().endAssetRatios())
                .extracting("type", "ratio")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("STOCK", decimal("0.25000000")),
                        org.assertj.core.groups.Tuple.tuple("BOND", decimal("0.43000000")),
                        org.assertj.core.groups.Tuple.tuple("GOLD", decimal("0.10000000")),
                        org.assertj.core.groups.Tuple.tuple("CASH", decimal("0.22000000")));
        assertThat(response.result().returnRate()).isEqualByComparingTo("-0.10500000");
        assertThat(response.result().maxDrawdown()).isEqualByComparingTo("-0.12400000");
        assertThat(response.result().returnRate().scale()).isEqualTo(8);
        assertThat(response.result().maxDrawdown().scale()).isEqualTo(8);
        assertThat(response.result().versions().financialDataVersion()).isEqualTo("fin-v1");
        assertThat(response.result().versions().calculationPolicyVersion()).isEqualTo("calc-policy-v1.1");
        assertThat(response.graph().points())
                .extracting("date", "value")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(LocalDate.of(2020, 2, 19), 10_000_000L),
                        org.assertj.core.groups.Tuple.tuple(LocalDate.of(2020, 3, 23), 8_950_000L));
        assertThat(response.comparisons()).extracting("comparisonType", "name")
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("CONSERVATIVE", "안정추구형"),
                        org.assertj.core.groups.Tuple.tuple("MODERATE", "위험중립형"),
                        org.assertj.core.groups.Tuple.tuple("GROWTH", "적극투자형"),
                        org.assertj.core.groups.Tuple.tuple("AGGRESSIVE", "공격투자형"));

        JsonNode json = objectMapper.valueToTree(response);
        assertThat(json.at("/allocation/assets/2").has("code")).isFalse();
        assertThat(json.at("/allocation/assets/2").has("name")).isFalse();
        assertThat(json.at("/result/versions").has("issueDataVersion")).isFalse();
        assertThat(json.at("/result/returnRate").decimalValue()).isEqualByComparingTo("-0.10500000");
        assertThat(json.toString()).doesNotContain(
                "portfolioId", "resultId", "isSaved", "savedAt", "intervals",
                "economicIssues", "comparisonGraph", "causeAnalysis");
    }

    @Test
    void derivesSecurityTypeFromResolvedSecurityInsteadOfContainerPosition() {
        BacktestSpec spec = new BacktestSpec(
                10_000_000L,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                List.of(new Holding("FIRST", 5_000_000L)),
                List.of(new Holding("SECOND", 5_000_000L)),
                0,
                0,
                0);
        ResolvedChapter3Backtest resolved = new ResolvedChapter3Backtest(
                scenario,
                spec,
                List.of(new ResolvedSecurity(
                        AssetMasterType.STOCK, "FIRST", "005930", "삼성전자", 5_000_000L)),
                List.of(new ResolvedSecurity(
                        AssetMasterType.ETF, "SECOND", "069500", "KODEX 200", 5_000_000L)));

        Chapter3BacktestResponse response = mapper.toResponse(
                resolved,
                new Chapter3BacktestExecution(result(10_000_000L, 0, 0), List.of(), "calc-policy"),
                "fin-v1");

        assertThat(response.allocation().assets())
                .extracting("type")
                .containsExactly("STOCK", "ETF", "BOND", "GOLD", "CASH");
    }

    @Test
    void serializesExactZeroWithoutExponentNotation() throws Exception {
        BacktestSpec spec = new BacktestSpec(
                10_000_000L,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                List.of(),
                List.of(),
                6_000_000L,
                1_000_000L,
                3_000_000L);
        ResolvedChapter3Backtest resolved =
                new ResolvedChapter3Backtest(scenario, spec, List.of(), List.of());

        Chapter3BacktestResponse response = mapper.toResponse(
                resolved,
                new Chapter3BacktestExecution(result(10_000_000L, 0, 0), List.of(), "calc-policy"),
                "fin-v1");
        String json = objectMapper.writeValueAsString(response);

        assertThat(response.result().returnRate()).isEqualTo(BigDecimal.ZERO);
        assertThat(response.result().maxDrawdown()).isEqualTo(BigDecimal.ZERO);
        assertThat(json).doesNotContain("0E-8");
    }

    @Test
    void rejectsNonFiniteResultMetric() {
        BacktestSpec spec = new BacktestSpec(
                10_000_000L,
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                List.of(),
                List.of(),
                6_000_000L,
                1_000_000L,
                3_000_000L);
        ResolvedChapter3Backtest resolved =
                new ResolvedChapter3Backtest(scenario, spec, List.of(), List.of());

        assertThatThrownBy(() -> mapper.toResponse(
                resolved,
                new Chapter3BacktestExecution(
                        result(10_000_000L, Double.NaN, 0), List.of(), "calc-policy"),
                "fin-v1"))
                .isInstanceOf(MarketDataUnavailableException.class)
                .hasMessageContaining("유한하지 않습니다");
    }

    private BacktestResult result(long finalValue, double returnRate, double maxDrawdown) {
        Map<AssetClass, AssetOutcome> outcomes = new EnumMap<>(AssetClass.class);
        outcomes.put(AssetClass.STOCK, new AssetOutcome(0.25, -0.1, 2_237_500L));
        outcomes.put(AssetClass.BOND, new AssetOutcome(0.43, 0.0, 3_848_500L));
        outcomes.put(AssetClass.GOLD, new AssetOutcome(0.10, 0.0, 895_000L));
        outcomes.put(AssetClass.CASH, new AssetOutcome(0.22, 0.0, 1_969_000L));
        return new BacktestResult(
                LocalDate.of(2020, 2, 19),
                LocalDate.of(2020, 3, 23),
                List.of(LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23)),
                new double[]{10_000_000.0, finalValue},
                finalValue,
                returnRate,
                maxDrawdown,
                List.of(),
                outcomes);
    }

    private AssetClassAmounts comparisonAmounts(
            int stockPercent,
            int bondPercent,
            int goldPercent,
            int cashPercent
    ) {
        return new AssetClassAmounts(
                stockPercent * 100_000L,
                bondPercent * 100_000L,
                goldPercent * 100_000L,
                cashPercent * 100_000L);
    }

    private static BigDecimal decimal(String value) {
        return new BigDecimal(value);
    }
}
