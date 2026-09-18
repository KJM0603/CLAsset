package com.classet.interpretation.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.interpretation.dto.ResultInterpretationResponse.Fact;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactKind;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactUnit;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class FactBuilderTest {

    private static final long TOTAL = 10_000_000L;
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{\\{[^}]+}}");
    private static final Pattern FACT_ID = Pattern.compile("^(P|I[1-3])\\.(RETURN|MDD|TOP_POS|TOP_NEG|"
            + "ASSET\\.(STOCK|BOND|GOLD|CASH)\\.(START_WEIGHT|END_WEIGHT|RETURN|CONTRIB))$");

    private final FactBuilder builder = new FactBuilder();

    @Test
    void overviewContributionIsStartWeightTimesAssetReturnAndSumsToReturnRate() {
        ScopeFacts facts = builder.overview(snapshot(new BigDecimal("0.10800000")));

        Map<String, Fact> byId = byId(facts);
        assertThat(byId.get("P.ASSET.STOCK.CONTRIB").value()).isEqualByComparingTo("0.12");
        assertThat(byId.get("P.ASSET.BOND.CONTRIB").value()).isEqualByComparingTo("-0.015");
        assertThat(byId.get("P.ASSET.CASH.CONTRIB").value()).isEqualByComparingTo("0.003");
        BigDecimal sum = facts.assets().values().stream()
                .map(ScopeFacts.AssetFacts::contribution)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(sum.subtract(new BigDecimal("0.108")).abs()).isLessThanOrEqualTo(new BigDecimal("0.0000001"));
    }

    @Test
    void overviewContributionAgreesWithTheFinalValueDefinitionWithinWonRounding() {
        ScopeFacts facts = builder.overview(snapshot(new BigDecimal("0.10800000")));

        // 주식 원금 6,000,000원이 7,200,000원이 됐다. 원 단위 반올림 잔차는 최대 몇 원이다
        BigDecimal viaFinalValue = BigDecimal.valueOf(7_200_000L - 6_000_000L).divide(BigDecimal.valueOf(TOTAL));
        BigDecimal tolerance = BigDecimal.valueOf(3).divide(BigDecimal.valueOf(TOTAL));
        assertThat(facts.assets().get(AssetType.STOCK).contribution().subtract(viaFinalValue).abs())
                .isLessThanOrEqualTo(tolerance);
    }

    @Test
    void uninvestedAssetProducesNoFacts() {
        ScopeFacts facts = builder.overview(snapshot(new BigDecimal("0.10800000")));

        assertThat(facts.assets()).doesNotContainKey(AssetType.GOLD);
        assertThat(facts.facts()).noneMatch(fact -> fact.asset() == AssetRatioResponse.Type.GOLD);
    }

    @Test
    void omitsOnlyContributionsWhenTheyDoNotSumToTheReturnRate() {
        ScopeFacts facts = builder.overview(snapshot(new BigDecimal("0.20000000")));

        assertThat(ids(facts))
                .contains("P.RETURN", "P.MDD", "P.ASSET.STOCK.START_WEIGHT", "P.ASSET.STOCK.RETURN")
                .doesNotContain("P.ASSET.STOCK.CONTRIB", "P.TOP_POS", "P.TOP_NEG");
    }

    @Test
    void omitsStartWeightsWhenStoredAmountsDoNotAddUp() {
        ResultSnapshot snapshot = new ResultSnapshot(TOTAL, amounts(-1_000_000L, 9_000_000L, 0L, 2_000_000L),
                new BigDecimal("0.108"), new BigDecimal("-0.15"), endAssets(), List.of());

        ScopeFacts facts = builder.overview(snapshot);

        assertThat(ids(facts))
                .contains("P.ASSET.STOCK.RETURN", "P.ASSET.STOCK.END_WEIGHT")
                .doesNotContain("P.ASSET.STOCK.START_WEIGHT", "P.ASSET.STOCK.CONTRIB");
    }

    @Test
    void picksTopContributorsAndIgnoresNegligibleOnes() {
        ScopeFacts facts = builder.overview(snapshot(new BigDecimal("0.10800000")));

        assertThat(facts.topPositive()).isEqualTo(AssetType.STOCK);
        assertThat(facts.topNegative()).isEqualTo(AssetType.BOND);
        Fact topNegative = byId(facts).get("P.TOP_NEG");
        assertThat(topNegative.kind()).isEqualTo(FactKind.TOP_NEGATIVE);
        assertThat(topNegative.unit()).isEqualTo(FactUnit.RATE_POINT);
        assertThat(topNegative.text()).contains("채권").contains("{{P.TOP_NEG}}");

        ScopeFacts flat = builder.interval("I1", interval(new BigDecimal("0.0005"), Map.of(
                AssetType.STOCK, asset("0.5", "0.0006", "0.0003"),
                AssetType.BOND, asset("0.5", "0.0004", "0.0002"))));
        assertThat(flat.topPositive()).isNull();
        assertThat(flat.topNegative()).isNull();
    }

    @Test
    void tiesGoToTheEarlierAssetInEnumOrder() {
        ScopeFacts facts = builder.interval("I2", interval(new BigDecimal("-0.04"), Map.of(
                AssetType.BOND, asset("0.5", "-0.04", "-0.02"),
                AssetType.STOCK, asset("0.5", "-0.04", "-0.02"))));

        assertThat(facts.topNegative()).isEqualTo(AssetType.STOCK);
    }

    @Test
    void intervalFactsUseIntervalScopeIdsAndSkipUninvestedAssets() {
        Map<AssetType, ResultSnapshot.IntervalAsset> assets = new EnumMap<>(AssetType.class);
        assets.put(AssetType.STOCK, asset("0.6", "-0.2", "-0.12"));
        assets.put(AssetType.GOLD, new ResultSnapshot.IntervalAsset(BigDecimal.ZERO, null, BigDecimal.ZERO));
        assets.put(AssetType.CASH, asset("0.4", "0.001", "0.0004"));

        ScopeFacts facts = builder.interval("I3", interval(new BigDecimal("-0.1196"), assets));

        assertThat(ids(facts)).containsExactly("I3.RETURN", "I3.TOP_NEG",
                "I3.ASSET.STOCK.START_WEIGHT", "I3.ASSET.STOCK.RETURN", "I3.ASSET.STOCK.CONTRIB",
                "I3.ASSET.CASH.START_WEIGHT", "I3.ASSET.CASH.RETURN", "I3.ASSET.CASH.CONTRIB");
        assertThat(facts.maxDrawdown()).isNull();
    }

    @Test
    void factTextsCarryNumbersOnlyThroughTheirOwnPlaceholder() {
        ScopeFacts overview = builder.overview(snapshot(new BigDecimal("0.10800000")));
        ScopeFacts interval = builder.interval("I1", interval(new BigDecimal("-0.1"), Map.of(
                AssetType.STOCK, asset("0.8", "-0.15", "-0.12"),
                AssetType.GOLD, asset("0.2", "0.1", "0.02"))));

        assertThat(List.of(overview, interval)).flatMap(ScopeFacts::facts).allSatisfy(fact -> {
            assertThat(fact.id()).matches(FACT_ID);
            assertThat(fact.text()).contains("{{" + fact.id() + "}}");
            assertThat(PLACEHOLDER.matcher(fact.text()).replaceAll("")).doesNotContainPattern("[0-9]");
        });
    }

    @Test
    void intervalScopeIdsFollowScreenNumbering() {
        assertThat(FactBuilder.intervalScopeId(0)).isEqualTo("I1");
        assertThat(FactBuilder.intervalScopeId(2)).isEqualTo("I3");
    }

    private static ResultSnapshot snapshot(BigDecimal returnRate) {
        return new ResultSnapshot(TOTAL, amounts(6_000_000L, 3_000_000L, 0L, 1_000_000L), returnRate,
                new BigDecimal("-0.15"), endAssets(), List.of());
    }

    private static Map<AssetType, Long> amounts(long stock, long bond, long gold, long cash) {
        Map<AssetType, Long> amounts = new EnumMap<>(AssetType.class);
        amounts.put(AssetType.STOCK, stock);
        amounts.put(AssetType.BOND, bond);
        amounts.put(AssetType.GOLD, gold);
        amounts.put(AssetType.CASH, cash);
        return amounts;
    }

    /** 주식 6백만→7.2백만, 채권 3백만→2.85백만, 금 미투자, 현금 1백만→1.03백만. 합계 11.08백만. */
    private static Map<AssetType, ResultSnapshot.EndAsset> endAssets() {
        Map<AssetType, ResultSnapshot.EndAsset> end = new EnumMap<>(AssetType.class);
        end.put(AssetType.STOCK, new ResultSnapshot.EndAsset(new BigDecimal("0.64981949"), new BigDecimal("0.20000000")));
        end.put(AssetType.BOND, new ResultSnapshot.EndAsset(new BigDecimal("0.25722022"), new BigDecimal("-0.05000000")));
        end.put(AssetType.GOLD, new ResultSnapshot.EndAsset(BigDecimal.ZERO, null));
        end.put(AssetType.CASH, new ResultSnapshot.EndAsset(new BigDecimal("0.09296029"), new BigDecimal("0.03000000")));
        return end;
    }

    private static ResultSnapshot.Interval interval(
            BigDecimal returnRate, Map<AssetType, ResultSnapshot.IntervalAsset> assets) {
        return new ResultSnapshot.Interval(1L, List.of(IntervalType.DOWN20),
                LocalDate.of(2024, 12, 2), LocalDate.of(2024, 12, 30), returnRate, assets);
    }

    private static ResultSnapshot.IntervalAsset asset(String startRatio, String returnRate, String contribution) {
        return new ResultSnapshot.IntervalAsset(
                new BigDecimal(startRatio), new BigDecimal(returnRate), new BigDecimal(contribution));
    }

    private static Map<String, Fact> byId(ScopeFacts facts) {
        return facts.facts().stream().collect(Collectors.toMap(Fact::id, Function.identity()));
    }

    private static List<String> ids(ScopeFacts facts) {
        return facts.facts().stream().map(Fact::id).toList();
    }
}
