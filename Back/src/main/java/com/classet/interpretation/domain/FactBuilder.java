package com.classet.interpretation.domain;

import com.classet.interpretation.domain.ScopeFacts.AssetFacts;
import com.classet.interpretation.dto.ResultInterpretationResponse.Fact;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactKind;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactUnit;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.entity.AssetType;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 저장된 계산값을 사실 목록으로 만든다.
 *
 * <p>문장에는 숫자 대신 {@code {{factId}}} 자리표시자를 넣는다. 숫자 표시는 화면 한 곳에서 맡아 서버와
 * 화면의 반올림이 어긋나지 않게 한다. 전체 기간 자산군 기여도는 엔진의 구간 기여와 같은 정의
 * (시작 비중 × 자산군 누적 수익률)로 계산하고, 합이 누적 수익률과 맞지 않으면 내보내지 않는다.
 */
public final class FactBuilder {

    public static final String OVERVIEW_SCOPE = "P";
    /** 무시해도 될 만큼 작은 기여·수익률(0.1%p). TOP 선택과 규칙 판단에 같이 쓴다. */
    public static final BigDecimal EPS = new BigDecimal("0.001");
    static final BigDecimal INVARIANT_TOLERANCE = new BigDecimal("0.0000001");
    private static final int SCALE = 8;
    private static final Logger log = LoggerFactory.getLogger(FactBuilder.class);

    public ScopeFacts overview(ResultSnapshot snapshot) {
        List<Fact> head = List.of(
                fact("P.RETURN", FactKind.PORTFOLIO_RETURN, null, snapshot.returnRate(), FactUnit.RATE,
                        "전체 기간 수익률은 {{P.RETURN}}예요."),
                fact("P.MDD", FactKind.MAX_DRAWDOWN, null, snapshot.maxDrawdown(), FactUnit.RATE,
                        "기간 중 최대 낙폭은 {{P.MDD}}예요."));
        return assemble(OVERVIEW_SCOPE, snapshot.returnRate(), snapshot.maxDrawdown(), overviewAssets(snapshot), head);
    }

    public ScopeFacts interval(String scopeId, ResultSnapshot.Interval interval) {
        Map<AssetType, AssetFacts> assets = new EnumMap<>(AssetType.class);
        for (AssetType type : AssetType.values()) {
            ResultSnapshot.IntervalAsset asset = interval.assets().get(type);
            if (asset != null && asset.returnRate() != null) {
                assets.put(type, new AssetFacts(asset.startRatio(), null, asset.returnRate(), asset.contribution()));
            }
        }
        String returnId = scopeId + ".RETURN";
        List<Fact> head = List.of(fact(returnId, FactKind.PORTFOLIO_RETURN, null, interval.returnRate(),
                FactUnit.RATE, "이 구간의 포트폴리오 수익률은 {{" + returnId + "}}예요."));
        return assemble(scopeId, interval.returnRate(), null, assets, head);
    }

    /** 화면 번호 순서의 구간 범위 ID. 0부터 세면 I1, I2, I3이다. */
    public static String intervalScopeId(int index) {
        return "I" + (index + 1);
    }

    public static String assetName(AssetType type) {
        return switch (type) {
            case STOCK -> "주식";
            case BOND -> "채권";
            case GOLD -> "금";
            case CASH -> "현금";
        };
    }

    private static ScopeFacts assemble(String scopeId, BigDecimal scopeReturn, BigDecimal maxDrawdown,
                                       Map<AssetType, AssetFacts> assets, List<Fact> head) {
        boolean overview = OVERVIEW_SCOPE.equals(scopeId);
        AssetType topPositive = top(assets, true);
        AssetType topNegative = top(assets, false);
        String subject = overview ? "전체 수익률" : "이 구간 수익률";

        List<Fact> facts = new ArrayList<>(head);
        if (topPositive != null) {
            String id = scopeId + ".TOP_POS";
            facts.add(fact(id, FactKind.TOP_POSITIVE, topPositive, assets.get(topPositive).contribution(),
                    FactUnit.RATE_POINT, subject + "을 가장 크게 끌어올린 자산은 "
                            + assetName(topPositive) + "이에요({{" + id + "}})."));
        }
        if (topNegative != null) {
            String id = scopeId + ".TOP_NEG";
            facts.add(fact(id, FactKind.TOP_NEGATIVE, topNegative, assets.get(topNegative).contribution(),
                    FactUnit.RATE_POINT, subject + "을 가장 크게 끌어내린 자산은 "
                            + assetName(topNegative) + "이에요({{" + id + "}})."));
        }
        assets.forEach((type, asset) -> facts.addAll(assetFacts(scopeId, overview, type, asset)));
        return new ScopeFacts(scopeId, scopeReturn, maxDrawdown, Collections.unmodifiableMap(assets),
                topPositive, topNegative, List.copyOf(facts));
    }

    private static List<Fact> assetFacts(String scopeId, boolean overview, AssetType type, AssetFacts asset) {
        String name = assetName(type);
        String prefix = scopeId + ".ASSET." + type.name() + ".";
        List<Fact> facts = new ArrayList<>();
        if (asset.startWeight() != null) {
            String id = prefix + "START_WEIGHT";
            String lead = overview ? name + "의 시작 비중은 " : "구간 시작 때 " + name + "의 비중은 ";
            facts.add(fact(id, FactKind.ASSET_START_WEIGHT, type, asset.startWeight(), FactUnit.WEIGHT,
                    lead + "{{" + id + "}}였어요."));
        }
        if (asset.endWeight() != null) {
            String id = prefix + "END_WEIGHT";
            facts.add(fact(id, FactKind.ASSET_END_WEIGHT, type, asset.endWeight(), FactUnit.WEIGHT,
                    name + "의 마지막 비중은 {{" + id + "}}였어요."));
        }
        String returnId = prefix + "RETURN";
        String returnLead = overview ? name + " 자체의 수익률은 " : "이 구간 " + name + " 자체의 수익률은 ";
        facts.add(fact(returnId, FactKind.ASSET_RETURN, type, asset.returnRate(), FactUnit.RATE,
                returnLead + "{{" + returnId + "}}였어요."));
        if (asset.contribution() != null) {
            String id = prefix + "CONTRIB";
            String lead = overview ? name + "의 기여도는 " : "이 구간 " + name + "의 기여도는 ";
            facts.add(fact(id, FactKind.ASSET_CONTRIBUTION, type, asset.contribution(), FactUnit.RATE_POINT,
                    lead + "{{" + id + "}}예요."));
        }
        return facts;
    }

    private static Map<AssetType, AssetFacts> overviewAssets(ResultSnapshot snapshot) {
        boolean amountsValid = snapshot.totalAmount() > 0 && snapshot.startAmounts().values().stream()
                .allMatch(amount -> amount != null && amount >= 0);
        BigDecimal total = BigDecimal.valueOf(snapshot.totalAmount());
        Map<AssetType, AssetFacts> assets = new EnumMap<>(AssetType.class);
        for (AssetType type : AssetType.values()) {
            ResultSnapshot.EndAsset end = snapshot.endAssets().get(type);
            if (end == null || end.returnRate() == null) {
                continue;
            }
            BigDecimal weight = amountsValid
                    ? BigDecimal.valueOf(snapshot.startAmounts().getOrDefault(type, 0L))
                            .divide(total, MathContext.DECIMAL64)
                    : null;
            BigDecimal contribution = weight == null ? null : weight.multiply(end.returnRate(), MathContext.DECIMAL64);
            assets.put(type, new AssetFacts(scale(weight), end.ratio(), end.returnRate(), scale(contribution)));
        }
        if (!amountsValid) {
            log.warn("결과 해석: 자산군 원금이 맞지 않아 전체 기간 시작 비중과 기여도를 생략한다 total={}",
                    snapshot.totalAmount());
        } else if (!contributionsMatch(assets, snapshot.returnRate())) {
            log.warn("결과 해석: 전체 기간 기여도 합이 누적 수익률과 달라 기여도를 생략한다 returnRate={}",
                    snapshot.returnRate());
            assets.replaceAll((type, asset) ->
                    new AssetFacts(asset.startWeight(), asset.endWeight(), asset.returnRate(), null));
        }
        return assets;
    }

    private static boolean contributionsMatch(Map<AssetType, AssetFacts> assets, BigDecimal returnRate) {
        BigDecimal sum = assets.values().stream()
                .map(AssetFacts::contribution)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return sum.subtract(returnRate).abs().compareTo(INVARIANT_TOLERANCE) <= 0;
    }

    private static AssetType top(Map<AssetType, AssetFacts> assets, boolean positive) {
        AssetType best = null;
        BigDecimal bestValue = null;
        for (Map.Entry<AssetType, AssetFacts> entry : assets.entrySet()) {
            BigDecimal contribution = entry.getValue().contribution();
            if (contribution == null) {
                continue;
            }
            boolean candidate = positive
                    ? contribution.compareTo(EPS) >= 0
                    : contribution.compareTo(EPS.negate()) <= 0;
            boolean better = bestValue == null
                    || (positive ? contribution.compareTo(bestValue) > 0 : contribution.compareTo(bestValue) < 0);
            if (candidate && better) {
                best = entry.getKey();
                bestValue = contribution;
            }
        }
        return best;
    }

    private static BigDecimal scale(BigDecimal value) {
        return value == null ? null : value.setScale(SCALE, RoundingMode.HALF_UP);
    }

    private static Fact fact(String id, FactKind kind, AssetType asset, BigDecimal value, FactUnit unit, String text) {
        AssetRatioResponse.Type apiAsset = asset == null ? null : AssetRatioResponse.Type.valueOf(asset.name());
        return new Fact(id, kind, apiAsset, value, unit, text);
    }
}
