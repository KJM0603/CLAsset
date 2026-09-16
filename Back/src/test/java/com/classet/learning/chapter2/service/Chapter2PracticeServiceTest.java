package com.classet.learning.chapter2.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.engine.api.AssetClass;
import com.classet.global.exception.BusinessException;
import com.classet.learning.chapter2.dto.Chapter2Allocation;
import com.classet.learning.chapter2.dto.Chapter2ComparisonType;
import com.classet.learning.chapter2.dto.Chapter2PracticeRequest;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Plan;
import com.classet.learning.chapter2.exception.Chapter2ErrorCode;
import com.classet.learning.chapter2.model.Chapter2ConceptModel;
import com.classet.learning.chapter2.model.Chapter2ConceptModel.AssetReaction;
import com.classet.learning.chapter2.model.Chapter2ConceptModel.InfluencePath;
import com.classet.learning.chapter2.model.Chapter2ConceptModel.Situation;
import com.classet.learning.chapter2.model.Chapter2ConceptStore;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/** 반응표 가중 계산, 다섯 배분(내 배분 + 비교 유형 넷) 구성, 기여도 선정, 상황·합계 검증을 본다. 반응표는 테스트 안에서 만든다. */
class Chapter2PracticeServiceTest {

    private static final Chapter2ConceptModel MODEL = new Chapter2ConceptModel("test.v1", List.of(
            new Situation("RATE_UP", "금리가 오른 시장",
                    List.of("시장금리가 이전보다 높은 수준에 있습니다", "주식시장의 가격 변동이 커진 상태입니다"),
                    List.of(new InfluencePath("높은 시장금리", "예적금 및 채권 수요 자금 증가"),
                            new InfluencePath("높은 차입비용", "순이익 감소 우려 및 신규 투자 위축")),
                    List.of(
                            reaction(AssetClass.STOCK, "-0.08", "-0.15", 4),
                            reaction(AssetClass.BOND, "-0.02", "-0.04", 3),
                            reaction(AssetClass.GOLD, "-0.01", "-0.06", 5),
                            reaction(AssetClass.CASH, "0.03", "0", 1)))));

    private Chapter2PracticeService service;

    @BeforeEach
    void setUp() {
        Chapter2ConceptStore store = Mockito.mock(Chapter2ConceptStore.class);
        Mockito.when(store.model()).thenReturn(MODEL);
        service = new Chapter2PracticeService(store);
    }

    private static AssetReaction reaction(AssetClass type, String returnRate, String mdd, int chainId) {
        return new AssetReaction(type, new BigDecimal(returnRate), new BigDecimal(mdd), chainId, type + " 사슬");
    }

    private static Chapter2PracticeRequest request(long stock, long bond, long gold, long cash) {
        return new Chapter2PracticeRequest("RATE_UP", Chapter2Allocation.of(stock, bond, gold, cash));
    }

    @Test
    void 상황_목록은_반응표_순서대로_코드_제목_조건_영향경로를_준다() {
        assertThat(service.situations()).hasSize(1);
        assertThat(service.situations().get(0).stage()).isEqualTo(1);
        assertThat(service.situations().get(0).code()).isEqualTo("RATE_UP");
        assertThat(service.situations().get(0).title()).isEqualTo("금리가 오른 시장");
        assertThat(service.situations().get(0).conditions()).hasSize(2);
        assertThat(service.situations().get(0).influencePaths()).extracting(p -> p.condition())
                .containsExactly("높은 시장금리", "높은 차입비용");
    }

    @Test
    void 내_배분과_비교_유형_넷을_같은_반응표로_계산해_순서대로_돌려준다() {
        Chapter2PracticeResponse response = service.calculate(request(40, 30, 10, 20));

        assertThat(response.situation().stage()).isEqualTo(1);
        assertThat(response.situation().code()).isEqualTo("RATE_UP");
        assertThat(response.situation().title()).isEqualTo("금리가 오른 시장");
        assertThat(response.situation().conditions()).containsExactly(
                "시장금리가 이전보다 높은 수준에 있습니다", "주식시장의 가격 변동이 커진 상태입니다");
        assertThat(response.situation().influencePaths().get(0).path()).isEqualTo("예적금 및 채권 수요 자금 증가");
        assertThat(response.modelVersion()).isEqualTo("test.v1");
        assertThat(response.baseValue()).isEqualTo(100);
        assertThat(response.plans()).extracting(Plan::comparisonType).containsExactly(
                Chapter2ComparisonType.MINE,
                Chapter2ComparisonType.CONSERVATIVE,
                Chapter2ComparisonType.MODERATE,
                Chapter2ComparisonType.GROWTH,
                Chapter2ComparisonType.AGGRESSIVE);
        assertThat(response.plans()).extracting(Plan::name).containsExactly(
                "내 배분", "안정추구형", "위험중립형", "적극투자형", "공격투자형");
        // 비교 비중은 명세 5.6 Chapter 3 고정 비교 전략과 같은 값이다.
        assertThat(response.plans().get(1).allocation()).isEqualTo(Chapter2Allocation.of(10, 50, 10, 30));
        assertThat(response.plans().get(2).allocation()).isEqualTo(Chapter2Allocation.of(30, 40, 10, 20));
        assertThat(response.plans().get(3).allocation()).isEqualTo(Chapter2Allocation.of(50, 30, 10, 10));
        assertThat(response.plans().get(4).allocation()).isEqualTo(Chapter2Allocation.of(70, 20, 5, 5));
    }

    @Test
    void 수익률과_낙폭은_비중_가중합이고_기간_끝_가치는_100원_기준이다() {
        // 40×(−8%) + 30×(−2%) + 10×(−1%) + 20×(+3%) = −3.3% ; 낙폭 40×(−15%) + 30×(−4%) + 10×(−6%) = −7.8%
        Plan mine = service.calculate(request(40, 30, 10, 20)).plans().get(0);

        assertThat(mine.returnRate()).isEqualByComparingTo("-0.033");
        assertThat(mine.maxDrawdown()).isEqualByComparingTo("-0.078");
        assertThat(mine.endValue()).isEqualByComparingTo("96.70");
        assertThat(mine.assets()).extracting(a -> a.type())
                .containsExactly(AssetClass.STOCK, AssetClass.BOND, AssetClass.GOLD, AssetClass.CASH);
        assertThat(mine.assets().get(0).ratio()).isEqualByComparingTo("0.4");
        assertThat(mine.assets().get(0).returnRate()).isEqualByComparingTo("-0.08");
        assertThat(mine.assets().get(0).contribution()).isEqualByComparingTo("-0.032");
        assertThat(mine.assets().get(0).drawdownContribution()).isEqualByComparingTo("-0.06");
        assertThat(mine.assets().get(0).chainId()).isEqualTo(4);
        assertThat(mine.assets().get(3).contribution()).isEqualByComparingTo("0.006");
    }

    @Test
    void 비교_유형_넷의_결과도_같은_표로_나온다() {
        List<Plan> plans = service.calculate(request(40, 30, 10, 20)).plans();

        // 안정추구형 10/50/10/30 → 10×(−8%) + 50×(−2%) + 10×(−1%) + 30×(+3%) = −1.0%
        assertThat(plans.get(1).returnRate()).isEqualByComparingTo("-0.01");
        assertThat(plans.get(1).maxDrawdown()).isEqualByComparingTo("-0.041");
        assertThat(plans.get(2).returnRate()).isEqualByComparingTo("-0.027");
        assertThat(plans.get(2).maxDrawdown()).isEqualByComparingTo("-0.067");
        assertThat(plans.get(3).returnRate()).isEqualByComparingTo("-0.044");
        assertThat(plans.get(3).maxDrawdown()).isEqualByComparingTo("-0.093");
        // 공격투자형 70/20/5/5 → 주식 비중이 가장 커 넷 중 가장 많이 내려간다
        assertThat(plans.get(4).returnRate()).isEqualByComparingTo("-0.059");
        assertThat(plans.get(4).maxDrawdown()).isEqualByComparingTo("-0.116");
    }

    @Test
    void 가장_큰_성과_기여와_하락_기여를_사슬_번호와_함께_고른다() {
        Plan mine = service.calculate(request(40, 30, 10, 20)).plans().get(0);

        assertThat(mine.topContribution().type()).isEqualTo(AssetClass.CASH);
        assertThat(mine.topContribution().contribution()).isEqualByComparingTo("0.006");
        assertThat(mine.topContribution().chainId()).isEqualTo(1);
        assertThat(mine.worstContribution().type()).isEqualTo(AssetClass.STOCK);
        assertThat(mine.worstContribution().contribution()).isEqualByComparingTo("-0.032");
        assertThat(mine.worstContribution().chainId()).isEqualTo(4);
    }

    @Test
    void 비중_0인_자산군은_기여_0이고_반응표_값은_해설용으로_그대로_실린다() {
        Plan mine = service.calculate(request(0, 0, 0, 100)).plans().get(0);

        assertThat(mine.returnRate()).isEqualByComparingTo("0.03");
        assertThat(mine.maxDrawdown()).isEqualByComparingTo("0");
        assertThat(mine.endValue()).isEqualByComparingTo("103.00");
        assertThat(mine.assets().get(0).contribution()).isEqualByComparingTo("0");
        assertThat(mine.assets().get(0).returnRate()).isEqualByComparingTo("-0.08");
        assertThat(mine.worstContribution()).isNull();
        assertThat(mine.topContribution().type()).isEqualTo(AssetClass.CASH);
    }

    @Test
    void 주식_100이면_양의_기여가_없어_top이_null이다() {
        Plan mine = service.calculate(request(100, 0, 0, 0)).plans().get(0);

        assertThat(mine.returnRate()).isEqualByComparingTo("-0.08");
        assertThat(mine.endValue()).isEqualByComparingTo("92.00");
        assertThat(mine.topContribution()).isNull();
        assertThat(mine.worstContribution().type()).isEqualTo(AssetClass.STOCK);
    }

    @Test
    void 합계가_100이_아니면_INVALID_REQUEST이다() {
        assertThatThrownBy(() -> service.calculate(request(50, 30, 10, 20)))
                .isInstanceOf(BusinessException.class)
                .satisfies(e -> assertThat(((BusinessException) e).getErrorCode())
                        .isEqualTo(Chapter2ErrorCode.ALLOCATION_SUM_MISMATCH));
    }

    @Test
    void 모르는_상황_코드는_INVALID_REQUEST이다() {
        assertThatThrownBy(() -> service.calculate(
                new Chapter2PracticeRequest("BOOM", Chapter2Allocation.of(40, 30, 10, 20))))
                .isInstanceOf(BusinessException.class)
                .satisfies(e -> assertThat(((BusinessException) e).getErrorCode())
                        .isEqualTo(Chapter2ErrorCode.UNKNOWN_SITUATION));
    }
}
