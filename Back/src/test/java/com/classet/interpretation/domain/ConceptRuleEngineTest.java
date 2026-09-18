package com.classet.interpretation.domain;

import static com.classet.result.entity.AssetType.BOND;
import static com.classet.result.entity.AssetType.CASH;
import static com.classet.result.entity.AssetType.GOLD;
import static com.classet.result.entity.AssetType.STOCK;
import static com.classet.result.entity.IntervalType.DOWN20;
import static com.classet.result.entity.IntervalType.MDD;
import static com.classet.result.entity.IntervalType.UP20;
import static org.assertj.core.api.Assertions.assertThat;

import com.classet.interpretation.domain.ConceptRuleEngine.ScopeExplanation;
import com.classet.interpretation.dto.ResultInterpretationResponse.Explanation;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ConceptRuleEngineTest {

    private static final long TOTAL = 10_000_000L;
    private static final LocalDate DAY = LocalDate.of(2024, 12, 2);

    private final FactBuilder factBuilder = new FactBuilder();
    private final ConceptRuleEngine engine = new ConceptRuleEngine();

    @Test
    void overviewAlwaysLeadsWithReturnAndMaxDrawdown() {
        ScopeExplanation result = engine.overview(overview("-0.08",
                holding(STOCK, "0.6", "0.10"), holding(CASH, "0.4", "0.02")));

        assertThat(conceptIds(result)).first().isEqualTo("C.RETURN_VS_MDD");
        assertThat(result.explanations().getFirst().reasonFactIds()).containsExactly("P.RETURN", "P.MDD");
    }

    @Test
    void positiveReturnWithDeepDrawdownAddsPathDependence() {
        assertThat(conceptIds(engine.overview(overview("-0.10", holding(STOCK, "1.0", "0.30")))))
                .contains("C.PATH_DEPENDENCE");
        assertThat(conceptIds(engine.overview(overview("-0.09", holding(STOCK, "1.0", "0.30")))))
                .doesNotContain("C.PATH_DEPENDENCE");
    }

    @Test
    void smallDrawdownFlagsTheLowSwingMisconception() {
        assertThat(engine.overview(overview("-0.04", holding(STOCK, "1.0", "0.05"))).misconceptionIds())
                .contains("M.SMALL_MDD_LOW_VOLATILITY");
        assertThat(engine.overview(overview("-0.05", holding(STOCK, "1.0", "0.05"))).misconceptionIds())
                .doesNotContain("M.SMALL_MDD_LOW_VOLATILITY");
    }

    @Test
    void cashHeavyOverviewExplainsCashRole() {
        ScopeExplanation result = engine.overview(overview("-0.05",
                holding(STOCK, "0.6", "0.10"), holding(CASH, "0.4", "0.02")));

        assertThat(conceptIds(result)).containsExactly("C.RETURN_VS_MDD", "C.CONTRIBUTION", "C.CASH_ROLE");
        assertThat(result.misconceptionIds()).containsExactly("M.CASH_NO_LOSS");
    }

    @Test
    void weightDriftIsExplainedWhenAWeightMovedByFivePointsOrMore() {
        ScopeExplanation result = engine.overview(overview("-0.06",
                holding(STOCK, "0.8", "0.50"), holding(BOND, "0.2", "0.00")));

        assertThat(conceptIds(result)).containsExactly("C.RETURN_VS_MDD", "C.CONTRIBUTION", "C.BUY_AND_HOLD_DRIFT");
        Explanation drift = result.explanations().getLast();
        assertThat(drift.reasonFactIds()).containsExactly("P.ASSET.STOCK.START_WEIGHT", "P.ASSET.STOCK.END_WEIGHT");
    }

    @Test
    void mddIntervalExplainsMaxDrawdownFirst() {
        ScopeExplanation result = engine.interval(interval(List.of(MDD, DOWN20),
                holding(STOCK, "0.4", "-0.10"), holding(CASH, "0.6", "0.001")), List.of(MDD, DOWN20));

        assertThat(conceptIds(result)).containsExactly("C.MDD_DEFINITION", "C.CASH_ROLE");
    }

    @ParameterizedTest(name = "주식 비중 {0}, 주식 {1}, 채권 {2} → {3}")
    @CsvSource({
            "0.50, -0.12, -0.08, true",
            "0.49, -0.15, -0.08, false",
            "0.50, -0.11, -0.08, false"
    })
    void concentratedLossNeedsHeavyWeightAndDominantShare(
            String stockWeight, String stockReturn, String bondReturn, boolean expected) {
        String bondWeight = BigDecimal.ONE.subtract(new BigDecimal(stockWeight)).toPlainString();
        ScopeExplanation result = engine.interval(interval(List.of(DOWN20),
                holding(STOCK, stockWeight, stockReturn), holding(BOND, bondWeight, bondReturn)), List.of(DOWN20));

        assertThat(conceptIds(result).contains("C.WEIGHT_AMPLIFIES")).isEqualTo(expected);
        assertThat(conceptIds(result).contains("C.STOCK_ROLE")).isEqualTo(expected);
    }

    @Test
    void capsAtThreeConceptsAndDropsMisconceptionsOfConceptsThatWereCut() {
        ScopeExplanation result = engine.interval(interval(List.of(DOWN20),
                holding(STOCK, "0.5", "-0.12"), holding(BOND, "0.5", "-0.08")), List.of(DOWN20));

        assertThat(conceptIds(result))
                .containsExactly("C.WEIGHT_AMPLIFIES", "C.STOCK_ROLE", "C.CORRELATION_UNSTABLE");
        assertThat(result.misconceptionIds()).isEmpty();
    }

    @Test
    void downIntervalWithAHoldingThatRoseExplainsOffsetAndGoldRole() {
        ScopeExplanation result = engine.interval(interval(List.of(DOWN20),
                holding(STOCK, "0.4", "-0.20"), holding(GOLD, "0.3", "0.05"), holding(CASH, "0.3", "0.001")),
                List.of(DOWN20));

        assertThat(conceptIds(result))
                .containsExactly("C.DIVERSIFICATION_OFFSET", "C.GOLD_ROLE", "C.CASH_ROLE");
        assertThat(result.misconceptionIds())
                .containsExactly("M.ONE_PERIOD_GENERALIZES", "M.GOLD_ALWAYS_UP_IN_CRISIS");
    }

    @Test
    void fellTogetherIgnoresCashAndNeedsTwoPricedAssets() {
        ScopeExplanation both = engine.interval(interval(List.of(DOWN20),
                holding(STOCK, "0.4", "-0.10"), holding(BOND, "0.3", "-0.02"), holding(CASH, "0.3", "0.001")),
                List.of(DOWN20));
        ScopeExplanation single = engine.interval(interval(List.of(DOWN20),
                holding(STOCK, "0.7", "-0.10"), holding(CASH, "0.3", "0.001")), List.of(DOWN20));

        assertThat(conceptIds(both)).containsExactly("C.CORRELATION_UNSTABLE", "C.RATE_BOND_PRICE", "C.CASH_ROLE");
        assertThat(conceptIds(single)).doesNotContain("C.CORRELATION_UNSTABLE");
    }

    @Test
    void bondDeclineIsExplainedEvenInARisingInterval() {
        ScopeExplanation result = engine.interval(interval(List.of(UP20),
                holding(STOCK, "0.7", "0.10"), holding(BOND, "0.3", "-0.01")), List.of(UP20));

        assertThat(conceptIds(result)).containsExactly("C.RATE_BOND_PRICE", "C.WEIGHT_AMPLIFIES");
        assertThat(result.misconceptionIds())
                .containsExactly("M.BOND_SAFE_PRINCIPAL", "M.HINDSIGHT_BEST_ALLOCATION");
    }

    @Test
    void mergedIntervalUsesTheReturnSignRatherThanTypeNames() {
        ScopeExplanation result = engine.interval(interval(List.of(MDD, UP20),
                holding(STOCK, "0.8", "-0.10"), holding(CASH, "0.2", "0.001")), List.of(MDD, UP20));

        assertThat(conceptIds(result)).containsExactly("C.MDD_DEFINITION", "C.WEIGHT_AMPLIFIES", "C.STOCK_ROLE");
        assertThat(result.misconceptionIds()).doesNotContain("M.HINDSIGHT_BEST_ALLOCATION");
    }

    @Test
    void fallsBackToContributionWhenNoOtherRuleApplies() {
        ScopeExplanation result = engine.interval(interval(List.of(UP20),
                holding(STOCK, "0.4", "0.05"), holding(GOLD, "0.4", "0.02"), holding(CASH, "0.2", "0.001")),
                List.of(UP20));

        assertThat(result.explanations()).singleElement().satisfies(explanation -> {
            assertThat(explanation.ruleId()).isEqualTo("I9");
            assertThat(explanation.conceptId()).isEqualTo("C.CONTRIBUTION");
            assertThat(explanation.reasonFactIds()).startsWith("I1.RETURN");
        });
    }

    private record Holding(AssetType type, BigDecimal weight, BigDecimal returnRate) {
    }

    private static Holding holding(AssetType type, String weight, String returnRate) {
        return new Holding(type, new BigDecimal(weight), new BigDecimal(returnRate));
    }

    /** 원금 비중과 자산 수익률로 기여 합이 누적 수익률과 맞는 전체 기간 스냅샷을 만든다. */
    private ScopeFacts overview(String maxDrawdown, Holding... holdings) {
        Map<AssetType, Long> amounts = new EnumMap<>(AssetType.class);
        Map<AssetType, ResultSnapshot.EndAsset> end = new EnumMap<>(AssetType.class);
        for (AssetType type : AssetType.values()) {
            amounts.put(type, 0L);
            end.put(type, new ResultSnapshot.EndAsset(BigDecimal.ZERO, null));
        }
        BigDecimal returnRate = BigDecimal.ZERO;
        for (Holding holding : holdings) {
            returnRate = returnRate.add(holding.weight().multiply(holding.returnRate()));
        }
        BigDecimal growth = BigDecimal.ONE.add(returnRate);
        for (Holding holding : holdings) {
            amounts.put(holding.type(), holding.weight().multiply(BigDecimal.valueOf(TOTAL)).longValueExact());
            BigDecimal endRatio = holding.weight().multiply(BigDecimal.ONE.add(holding.returnRate()))
                    .divide(growth, 8, RoundingMode.HALF_UP);
            end.put(holding.type(), new ResultSnapshot.EndAsset(endRatio, holding.returnRate()));
        }
        return factBuilder.overview(new ResultSnapshot(TOTAL, amounts, returnRate.setScale(8, RoundingMode.HALF_UP),
                new BigDecimal(maxDrawdown), end, List.of()));
    }

    /** 구간 시작 비중과 자산 수익률로 기여(비중 × 수익률)와 구간 수익률을 채운 구간 I1을 만든다. */
    private ScopeFacts interval(List<IntervalType> types, Holding... holdings) {
        Map<AssetType, ResultSnapshot.IntervalAsset> assets = new EnumMap<>(AssetType.class);
        BigDecimal returnRate = BigDecimal.ZERO;
        for (Holding holding : holdings) {
            BigDecimal contribution = holding.weight().multiply(holding.returnRate());
            assets.put(holding.type(), new ResultSnapshot.IntervalAsset(
                    holding.weight(), holding.returnRate(), contribution));
            returnRate = returnRate.add(contribution);
        }
        return factBuilder.interval("I1", new ResultSnapshot.Interval(1L, types, DAY, DAY, returnRate, assets));
    }

    private static List<String> conceptIds(ScopeExplanation result) {
        return result.explanations().stream().map(Explanation::conceptId).toList();
    }
}
