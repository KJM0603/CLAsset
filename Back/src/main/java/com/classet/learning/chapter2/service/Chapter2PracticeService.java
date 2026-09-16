package com.classet.learning.chapter2.service;

import com.classet.engine.api.AssetClass;
import com.classet.global.exception.BusinessException;
import com.classet.learning.chapter2.dto.Chapter2Allocation;
import com.classet.learning.chapter2.dto.Chapter2ComparisonType;
import com.classet.learning.chapter2.dto.Chapter2PracticeRequest;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.AssetPerformance;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Contribution;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.InfluencePath;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Plan;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Situation;
import com.classet.learning.chapter2.dto.Chapter2SituationResponse;
import com.classet.learning.chapter2.exception.Chapter2ErrorCode;
import com.classet.learning.chapter2.model.Chapter2ConceptModel;
import com.classet.learning.chapter2.model.Chapter2ConceptStore;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;

/**
 * Chapter 2 자산 배분 실습 계산 (개념형).
 *
 * <p>실제 시장 데이터를 쓰지 않는다. 제시된 상황의 개념 반응표(자산군별 기대 수익률·낙폭)에 사용자 비중을 가중해
 * 결과를 만든다. 내 배분과 비교 유형 넷을 같은 표로 계산해 한 응답에 담고, 저장하지 않는다.
 */
@Service
public class Chapter2PracticeService {

    private static final int RATE_SCALE = 8;
    private static final int VALUE_SCALE = 2;
    private static final BigDecimal BASE_VALUE = BigDecimal.valueOf(100);
    private static final BigDecimal PERCENT = BigDecimal.valueOf(Chapter2Allocation.TOTAL_PERCENT);
    private static final List<AssetClass> ASSET_ORDER =
            List.of(AssetClass.STOCK, AssetClass.BOND, AssetClass.GOLD, AssetClass.CASH);

    private final Chapter2ConceptStore conceptStore;

    public Chapter2PracticeService(Chapter2ConceptStore conceptStore) {
        this.conceptStore = conceptStore;
    }

    /** 반응표에 있는 상황 목록. 단계 순서(JSON 순서)대로 주며, 프론트가 상황 카드와 영향 경로 표를 이 목록으로 그린다. */
    public List<Chapter2SituationResponse> situations() {
        Chapter2ConceptModel model = conceptStore.model();
        return model.situations().stream()
                .map(s -> new Chapter2SituationResponse(model.stageOf(s), s.code(), s.title(), s.conditions(), influencePaths(s)))
                .toList();
    }

    public Chapter2PracticeResponse calculate(Chapter2PracticeRequest request) {
        Chapter2ConceptModel model = conceptStore.model();
        Chapter2ConceptModel.Situation situation = model.situation(request.situation())
                .orElseThrow(() -> new BusinessException(Chapter2ErrorCode.UNKNOWN_SITUATION));
        Chapter2Allocation mine = request.allocation();
        mine.requireTotal();

        List<Plan> plans = new ArrayList<>(1 + Chapter2ComparisonType.comparisons().size());
        plans.add(toPlan(Chapter2ComparisonType.MINE, mine, situation));
        for (Chapter2ComparisonType type : Chapter2ComparisonType.comparisons()) {
            plans.add(toPlan(type, type.allocation(), situation));
        }
        return new Chapter2PracticeResponse(
                new Situation(model.stageOf(situation), situation.code(), situation.title(), situation.conditions(), influencePaths(situation)),
                model.modelVersion(),
                BASE_VALUE.intValue(),
                List.copyOf(plans));
    }

    private static List<InfluencePath> influencePaths(Chapter2ConceptModel.Situation situation) {
        return situation.influencePaths().stream()
                .map(p -> new InfluencePath(p.condition(), p.path()))
                .toList();
    }

    /** 배분 결과 = Σ(비중 × 자산군 개념 수익률), 낙폭 = Σ(비중 × 자산군 개념 낙폭). 단순 가중이며 교육용이다. */
    Plan toPlan(Chapter2ComparisonType comparisonType, Chapter2Allocation allocation,
                Chapter2ConceptModel.Situation situation) {
        List<AssetPerformance> assets = new ArrayList<>(ASSET_ORDER.size());
        BigDecimal returnRate = BigDecimal.ZERO;
        BigDecimal maxDrawdown = BigDecimal.ZERO;
        for (AssetClass type : ASSET_ORDER) {
            Chapter2ConceptModel.AssetReaction reaction = situation.asset(type);
            BigDecimal ratio = BigDecimal.valueOf(percent(allocation, type)).divide(PERCENT);
            BigDecimal contribution = scale(ratio.multiply(reaction.returnRate()));
            BigDecimal drawdownContribution = scale(ratio.multiply(reaction.maxDrawdown()));
            returnRate = returnRate.add(contribution);
            maxDrawdown = maxDrawdown.add(drawdownContribution);
            assets.add(new AssetPerformance(
                    type,
                    scale(ratio),
                    scale(reaction.returnRate()),
                    contribution,
                    scale(reaction.maxDrawdown()),
                    drawdownContribution,
                    reaction.chainId(),
                    reaction.chain()));
        }
        return new Plan(
                comparisonType,
                comparisonType.label(),
                allocation,
                endValue(returnRate),
                scale(returnRate),
                scale(maxDrawdown),
                List.copyOf(assets),
                topContribution(assets),
                worstContribution(assets));
    }

    private static long percent(Chapter2Allocation allocation, AssetClass type) {
        return switch (type) {
            case STOCK -> allocation.stock();
            case BOND -> allocation.bond();
            case GOLD -> allocation.gold();
            case CASH -> allocation.cash();
        };
    }

    private static Contribution topContribution(List<AssetPerformance> assets) {
        AssetPerformance best = null;
        for (AssetPerformance asset : assets) {
            if (asset.contribution().signum() > 0
                    && (best == null || asset.contribution().compareTo(best.contribution()) > 0)) {
                best = asset;
            }
        }
        return best == null ? null : new Contribution(best.type(), best.contribution(), best.chainId());
    }

    private static Contribution worstContribution(List<AssetPerformance> assets) {
        AssetPerformance worst = null;
        for (AssetPerformance asset : assets) {
            if (asset.contribution().signum() < 0
                    && (worst == null || asset.contribution().compareTo(worst.contribution()) < 0)) {
                worst = asset;
            }
        }
        return worst == null ? null : new Contribution(worst.type(), worst.contribution(), worst.chainId());
    }

    private static BigDecimal endValue(BigDecimal returnRate) {
        return BASE_VALUE.multiply(BigDecimal.ONE.add(returnRate)).setScale(VALUE_SCALE, RoundingMode.HALF_UP);
    }

    private static BigDecimal scale(BigDecimal value) {
        return value.setScale(RATE_SCALE, RoundingMode.HALF_UP);
    }
}
