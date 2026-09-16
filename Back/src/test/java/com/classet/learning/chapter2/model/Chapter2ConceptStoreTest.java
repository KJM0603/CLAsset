package com.classet.learning.chapter2.model;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.engine.api.AssetClass;
import com.classet.learning.chapter2.model.Chapter2ConceptModel.AssetReaction;
import com.classet.learning.chapter2.model.Chapter2ConceptModel.InfluencePath;
import com.classet.learning.chapter2.model.Chapter2ConceptModel.Situation;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

/** 실제 리소스 JSON 이 읽히고, 표 형식 위반은 기동 실패로 드러나는지 본다. */
class Chapter2ConceptStoreTest {

    @Test
    void 리소스_반응표를_읽어_상황_4개와_자산군_4종을_제공한다() {
        Chapter2ConceptModel model = new Chapter2ConceptStore(
                new ClassPathResource("data/learning/chapter2-concept.json")).model();

        assertThat(model.modelVersion()).isEqualTo("chapter2-concept.v3");
        // 금리 상승 · 경기 둔화 · 물가 급등 · 원화 약세. Chapter 1 요인 지도의 네 변수를 하나씩 다룬다
        assertThat(model.situations()).extracting(Situation::code)
                .containsExactly("RATE_UP", "SLOWDOWN", "INFLATION", "WEAK_KRW");
        assertThat(model.stageOf(model.situation("WEAK_KRW").orElseThrow())).isEqualTo(4);
        assertThat(model.situations()).allSatisfy(s -> {
            assertThat(s.title()).isNotBlank();
            assertThat(s.conditions()).hasSizeBetween(1, 3);
            assertThat(s.influencePaths()).hasSizeBetween(1, 4);
            assertThat(s.assets()).hasSize(4);
            assertThat(s.assets()).allSatisfy(a -> assertThat(a.maxDrawdown().signum()).isLessThanOrEqualTo(0));
            assertThat(s.assets()).allSatisfy(a -> assertThat(a.chain()).isNotBlank());
        });

        // 개념 방향: 금리 상승 → 현금 이자 ↑, 주식·채권은 부담. 크기는 기획이 정하므로 부호만 본다
        Situation rateUp = model.situation("RATE_UP").orElseThrow();
        assertThat(rateUp.conditions()).contains("시장금리가 이전보다 높은 수준에 있습니다");
        assertThat(rateUp.influencePaths()).extracting(InfluencePath::condition).contains("높은 시장금리");
        assertThat(rateUp.asset(AssetClass.CASH).returnRate().signum()).isPositive();
        assertThat(rateUp.asset(AssetClass.STOCK).returnRate().signum()).isNegative();
        assertThat(rateUp.asset(AssetClass.BOND).returnRate().signum()).isNegative();
        // 경기 둔화 → 주식 부담, 국채는 우호적
        Situation slowdown = model.situation("SLOWDOWN").orElseThrow();
        assertThat(slowdown.asset(AssetClass.STOCK).returnRate().signum()).isNegative();
        assertThat(slowdown.asset(AssetClass.BOND).returnRate().signum()).isPositive();
        // 물가 급등 → 금은 우호적, 채권은 부담
        Situation inflation = model.situation("INFLATION").orElseThrow();
        assertThat(inflation.asset(AssetClass.GOLD).returnRate().signum()).isPositive();
        assertThat(inflation.asset(AssetClass.BOND).returnRate().signum()).isNegative();
        // 원화 약세 → 원화 금가격 ↑
        assertThat(model.situation("WEAK_KRW").orElseThrow().asset(AssetClass.GOLD).returnRate().signum()).isPositive();
    }

    @Test
    void 자산군이_빠진_상황은_읽기_단계에서_실패한다() {
        String json = """
                {"modelVersion":"x","situations":[{"code":"RATE_UP","title":"t","conditions":["c"],
                  "influencePaths":[{"condition":"c","path":"p"}],
                  "assets":[{"type":"STOCK","returnRate":-0.08,"maxDrawdown":-0.15,"chainId":4,"chain":"c"}]}]}
                """;

        assertThatThrownBy(() -> new Chapter2ConceptStore(new ByteArrayResource(json.getBytes(StandardCharsets.UTF_8))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Chapter 2 개념 반응표");
    }

    @Test
    void 낙폭이_양수이거나_조건이_없거나_코드가_중복되면_모델_생성이_거절된다() {
        assertThatThrownBy(() -> new AssetReaction(AssetClass.CASH, new BigDecimal("0.03"), new BigDecimal("0.01"), 1, "c"))
                .isInstanceOf(IllegalArgumentException.class);

        List<AssetReaction> assets = List.of(
                new AssetReaction(AssetClass.STOCK, new BigDecimal("-0.08"), new BigDecimal("-0.15"), 4, "c"),
                new AssetReaction(AssetClass.BOND, new BigDecimal("-0.02"), new BigDecimal("-0.04"), 3, "c"),
                new AssetReaction(AssetClass.GOLD, new BigDecimal("-0.01"), new BigDecimal("-0.06"), 5, "c"),
                new AssetReaction(AssetClass.CASH, new BigDecimal("0.03"), BigDecimal.ZERO, 1, "c"));
        List<InfluencePath> paths = List.of(new InfluencePath("c", "p"));

        assertThatThrownBy(() -> new Situation("RATE_UP", "t", List.of(), paths, assets))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("확인된 조건");

        Situation s = new Situation("RATE_UP", "t", List.of("c"), paths, assets);
        assertThatThrownBy(() -> new Chapter2ConceptModel("x", List.of(s, s)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("중복");
    }
}
