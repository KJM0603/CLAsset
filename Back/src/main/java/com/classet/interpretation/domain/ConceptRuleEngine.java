package com.classet.interpretation.domain;

import com.classet.interpretation.domain.ScopeFacts.AssetFacts;
import com.classet.interpretation.dto.ResultInterpretationResponse.Explanation;
import com.classet.result.entity.AssetType;
import com.classet.result.entity.IntervalType;
import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 계산 사실을 보고 함께 읽을 개념·흔한 오해를 규칙으로 고른다(interp-rules.v1).
 *
 * <p>규칙은 무엇을 함께 읽으면 좋은지만 고른다. 사건이 원인이라거나 어떤 비중이 더 낫다는 판단은 하지 않는다.
 * 병합된 구간은 유형 이름이 아니라 구간 수익률의 부호로 상승·하락을 가른다. 규칙은 우선순위 순서로
 * 적용하고 개념은 {@value #MAX_CONCEPTS}개, 오해는 {@value #MAX_MISCONCEPTIONS}개까지만 고른다.
 */
public final class ConceptRuleEngine {

    public static final String RULE_VERSION = "interp-rules.v1";
    static final BigDecimal HEAVY = new BigDecimal("0.50");
    static final BigDecimal DOMINANT = new BigDecimal("0.60");
    static final BigDecimal SMALL_MDD = new BigDecimal("-0.05");
    static final BigDecimal DEEP_MDD = new BigDecimal("-0.10");
    static final BigDecimal CASH_HEAVY = new BigDecimal("0.30");
    static final BigDecimal DRIFT = new BigDecimal("0.05");
    static final int MAX_CONCEPTS = 3;
    static final int MAX_MISCONCEPTIONS = 2;
    /** 함께 떨어졌는지 볼 때 현금은 뺀다. 현금은 콜금리로 거의 늘 조금씩 늘어나기 때문이다. */
    private static final Set<AssetType> PRICED_ASSETS = Set.of(AssetType.STOCK, AssetType.BOND, AssetType.GOLD);

    /** 한 범위의 설명 결과. */
    public record ScopeExplanation(List<Explanation> explanations, List<String> misconceptionIds) {
    }

    public ScopeExplanation overview(ScopeFacts facts) {
        Picks picks = new Picks();
        List<String> returnAndMdd = List.of(facts.factId("RETURN"), facts.factId("MDD"));
        picks.concept("O1", "C.RETURN_VS_MDD", returnAndMdd);
        if (facts.scopeReturn().signum() > 0 && facts.maxDrawdown().compareTo(DEEP_MDD) <= 0) {
            picks.concept("O2", "C.PATH_DEPENDENCE", returnAndMdd);
        }
        if (facts.maxDrawdown().compareTo(SMALL_MDD) > 0) {
            picks.misconception("M.SMALL_MDD_LOW_VOLATILITY");
        }
        List<String> tops = topFactIds(facts);
        if (!tops.isEmpty()) {
            picks.concept("O5", "C.CONTRIBUTION", tops);
        }
        cashHeavy(facts, "O6", picks);
        drift(facts, picks);
        return picks.build();
    }

    public ScopeExplanation interval(ScopeFacts facts, Collection<IntervalType> types) {
        Picks picks = new Picks();
        int direction = facts.scopeReturn().signum();
        if (types.contains(IntervalType.MDD)) {
            picks.concept("I1", "C.MDD_DEFINITION", List.of(facts.factId("RETURN")));
        }
        if (direction < 0) {
            concentratedLoss(facts, picks);
            offset(facts, picks);
            fellTogether(facts, picks);
        }
        bondFell(facts, picks);
        if (direction < 0) {
            goldInDownturn(facts, picks);
        }
        cashHeavy(facts, "I7", picks);
        if (direction > 0) {
            concentratedGain(facts, picks);
        }
        if (picks.isEmpty()) {
            List<String> reasons = new ArrayList<>(List.of(facts.factId("RETURN")));
            reasons.addAll(topFactIds(facts));
            picks.concept("I9", "C.CONTRIBUTION", reasons);
        }
        return picks.build();
    }

    /** I2: 비중이 큰 한 자산이 구간 손실 대부분을 만들었다. */
    private static void concentratedLoss(ScopeFacts facts, Picks picks) {
        AssetType loser = facts.topNegative();
        if (loser == null) {
            return;
        }
        AssetFacts asset = facts.assets().get(loser);
        if (asset.startWeight() == null || asset.startWeight().compareTo(HEAVY) < 0) {
            return;
        }
        BigDecimal share = asset.contribution().abs().divide(facts.scopeReturn().abs(), MathContext.DECIMAL64);
        if (share.compareTo(DOMINANT) < 0) {
            return;
        }
        picks.concept("I2", "C.WEIGHT_AMPLIFIES",
                List.of(facts.factId("TOP_NEG"), facts.assetFactId(loser, "START_WEIGHT")));
        if (loser == AssetType.STOCK) {
            picks.concept("I2", "C.STOCK_ROLE", List.of(facts.assetFactId(loser, "RETURN")));
        }
    }

    /** I3: 하락 구간에 버텨 준 자산이 있었다. */
    private static void offset(ScopeFacts facts, Picks picks) {
        if (facts.topPositive() == null) {
            return;
        }
        if (picks.concept("I3", "C.DIVERSIFICATION_OFFSET", List.of(facts.factId("TOP_POS")))) {
            picks.misconception("M.ONE_PERIOD_GENERALIZES");
        }
    }

    /** I4: 가격이 움직이는 자산 두 개 이상이 함께 떨어졌다. */
    private static void fellTogether(ScopeFacts facts, Picks picks) {
        List<AssetType> priced = facts.assets().keySet().stream().filter(PRICED_ASSETS::contains).toList();
        if (priced.size() < 2) {
            return;
        }
        boolean allFell = priced.stream()
                .allMatch(type -> facts.assets().get(type).returnRate().compareTo(FactBuilder.EPS.negate()) <= 0);
        if (allFell) {
            picks.concept("I4", "C.CORRELATION_UNSTABLE",
                    priced.stream().map(type -> facts.assetFactId(type, "RETURN")).toList());
        }
    }

    /** I5: 채권이 떨어졌다. */
    private static void bondFell(ScopeFacts facts, Picks picks) {
        AssetFacts bond = facts.assets().get(AssetType.BOND);
        if (bond == null || bond.returnRate().compareTo(FactBuilder.EPS.negate()) > 0) {
            return;
        }
        if (picks.concept("I5", "C.RATE_BOND_PRICE", List.of(facts.assetFactId(AssetType.BOND, "RETURN")))) {
            picks.misconception("M.BOND_SAFE_PRINCIPAL");
        }
    }

    /** I6: 하락 구간에 금을 들고 있었다. 금이 올랐든 내렸든 금의 역할을 함께 읽는다. */
    private static void goldInDownturn(ScopeFacts facts, Picks picks) {
        if (!facts.assets().containsKey(AssetType.GOLD)) {
            return;
        }
        if (picks.concept("I6", "C.GOLD_ROLE", List.of(facts.assetFactId(AssetType.GOLD, "RETURN")))) {
            picks.misconception("M.GOLD_ALWAYS_UP_IN_CRISIS");
        }
    }

    /** O6·I7: 현금 비중이 컸다. */
    private static void cashHeavy(ScopeFacts facts, String ruleId, Picks picks) {
        AssetFacts cash = facts.assets().get(AssetType.CASH);
        if (cash == null || cash.startWeight() == null || cash.startWeight().compareTo(CASH_HEAVY) < 0) {
            return;
        }
        if (picks.concept(ruleId, "C.CASH_ROLE", List.of(facts.assetFactId(AssetType.CASH, "START_WEIGHT")))) {
            picks.misconception("M.CASH_NO_LOSS");
        }
    }

    /** I8: 비중이 큰 한 자산이 구간 상승을 이끌었다. */
    private static void concentratedGain(ScopeFacts facts, Picks picks) {
        AssetType winner = facts.topPositive();
        if (winner == null) {
            return;
        }
        AssetFacts asset = facts.assets().get(winner);
        if (asset.startWeight() == null || asset.startWeight().compareTo(HEAVY) < 0) {
            return;
        }
        if (picks.concept("I8", "C.WEIGHT_AMPLIFIES",
                List.of(facts.factId("TOP_POS"), facts.assetFactId(winner, "START_WEIGHT")))) {
            picks.misconception("M.HINDSIGHT_BEST_ALLOCATION");
        }
    }

    /** O4: 사서 두는 동안 한 자산의 비중이 크게 바뀌었다. */
    private static void drift(ScopeFacts facts, Picks picks) {
        AssetType maxType = null;
        BigDecimal maxDrift = BigDecimal.ZERO;
        for (Map.Entry<AssetType, AssetFacts> entry : facts.assets().entrySet()) {
            AssetFacts asset = entry.getValue();
            if (asset.startWeight() == null || asset.endWeight() == null) {
                continue;
            }
            BigDecimal drift = asset.endWeight().subtract(asset.startWeight()).abs();
            if (drift.compareTo(maxDrift) > 0) {
                maxDrift = drift;
                maxType = entry.getKey();
            }
        }
        if (maxType != null && maxDrift.compareTo(DRIFT) >= 0) {
            picks.concept("O4", "C.BUY_AND_HOLD_DRIFT", List.of(
                    facts.assetFactId(maxType, "START_WEIGHT"), facts.assetFactId(maxType, "END_WEIGHT")));
        }
    }

    private static List<String> topFactIds(ScopeFacts facts) {
        List<String> ids = new ArrayList<>();
        if (facts.topPositive() != null) {
            ids.add(facts.factId("TOP_POS"));
        }
        if (facts.topNegative() != null) {
            ids.add(facts.factId("TOP_NEG"));
        }
        return ids;
    }

    /** 규칙이 고른 개념·오해를 우선순위대로 모으고 상한을 지킨다. */
    private static final class Picks {

        private final List<Explanation> explanations = new ArrayList<>();
        private final Set<String> misconceptions = new LinkedHashSet<>();

        /** 개념을 담았으면 true. 상한이 찼거나 이미 있으면 false이고, 규칙에 딸린 오해도 붙이지 않는다. */
        boolean concept(String ruleId, String conceptId, List<String> reasonFactIds) {
            boolean duplicate = explanations.stream().anyMatch(explanation -> explanation.conceptId().equals(conceptId));
            if (duplicate || explanations.size() >= MAX_CONCEPTS) {
                return false;
            }
            explanations.add(new Explanation(ruleId, conceptId, List.copyOf(reasonFactIds)));
            return true;
        }

        void misconception(String id) {
            if (misconceptions.size() < MAX_MISCONCEPTIONS) {
                misconceptions.add(id);
            }
        }

        boolean isEmpty() {
            return explanations.isEmpty();
        }

        ScopeExplanation build() {
            return new ScopeExplanation(List.copyOf(explanations), List.copyOf(misconceptions));
        }
    }
}
