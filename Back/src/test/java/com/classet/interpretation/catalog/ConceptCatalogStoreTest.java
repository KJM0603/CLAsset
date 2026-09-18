package com.classet.interpretation.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.learning.content.store.LearningChapterContentStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.io.InputStream;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

class ConceptCatalogStoreTest {

    private static final String CATALOG_PATH = "data/interpretation/concept-catalog.json";
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private LearningChapterContentStore contentStore;

    @BeforeEach
    void setUp() {
        contentStore = new LearningChapterContentStore(
                new ObjectMapper(), new ClassPathResource("data/learning/chapter1-content.json"));
    }

    @Test
    void loadsTheShippedCatalogWithEveryLearningPageResolved() {
        ConceptCatalogStore store = new ConceptCatalogStore(new ClassPathResource(CATALOG_PATH), contentStore);

        ConceptCatalog catalog = store.catalog();
        assertThat(catalog.catalogVersion()).isEqualTo("concept-catalog.v1");
        assertThat(catalog.concepts()).hasSize(14);
        assertThat(catalog.misconceptions()).hasSize(8);
        assertThat(store.concept("C.RATE_BOND_PRICE")).isPresent();
        assertThat(store.concept("C.NOPE")).isEmpty();
        assertThat(catalog.eventConceptLinks()).containsKey(ConceptCatalogStore.ANY_EVENT);
    }

    @Test
    void shippedConceptTextsNeverGradeOrRecommend() {
        ConceptCatalog catalog = new ConceptCatalogStore(new ClassPathResource(CATALOG_PATH), contentStore).catalog();

        assertThat(catalog.concepts()).allSatisfy(concept -> assertThat(
                String.join(" ", concept.title(), concept.body(), concept.easierBody(), concept.limit()))
                .doesNotContainPattern("정답|최적|추천|적중|반드시 오른|반드시 내린"));
        assertThat(catalog.misconceptions()).allSatisfy(misconception ->
                assertThat(misconception.correction()).doesNotContainPattern("정답|최적|추천|적중"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("brokenCatalogs")
    void rejectsBrokenCatalogAtStartup(String reason, Consumer<ObjectNode> breaker) throws IOException {
        ObjectNode json = shippedCatalog();
        breaker.accept(json);
        ByteArrayResource resource = new ByteArrayResource(MAPPER.writeValueAsBytes(json));

        assertThatThrownBy(() -> new ConceptCatalogStore(resource, contentStore))
                .isInstanceOf(IllegalStateException.class);
    }

    static Stream<Arguments> brokenCatalogs() {
        return Stream.of(
                broken("숫자가 들어간 본문", json -> concept(json, 0).put("body", "수익률이 10% 올랐어요.")),
                broken("계산하지 않는 지표", json -> concept(json, 0).put("easierBody", "변동성이 작았어요.")),
                broken("가능성 표현 없는 경로 개념", json -> concept(json, 0)
                        .put("causal", true).put("body", "금리가 오르면 채권은 떨어져요.")),
                broken("causal 키가 빠진 개념", json -> concept(json, 0).remove("causal")),
                broken("가능성 표현 없는 쉬운 설명", json -> concept(json, 0)
                        .put("causal", true).put("easierBody", "바구니 전체를 결정해요.")),
                broken("빈 개념 항목", json -> ((ArrayNode) json.get("concepts")).addNull()),
                broken("중복 ID", json -> concept(json, 1).put("id", concept(json, 0).get("id").asText())),
                broken("없는 학습 페이지", json -> learningRef(json, 0).put("pageId", "C1-99")),
                broken("다른 묶음의 페이지", json -> learningRef(json, 0).put("bundleId", "C1-B01")),
                broken("Chapter 1이 아닌 페이지 링크", json -> learningRef(json, 0).put("chapterId", 2)),
                broken("없는 오해 참조", json -> ((ArrayNode) concept(json, 0).get("misconceptionIds")).add("M.NOPE")),
                broken("모르는 macroVariable", json -> ((ObjectNode) json.get("eventConceptLinks"))
                        .putArray("WEATHER").add("C.RETURN_VS_MDD")),
                broken("없는 개념으로 가는 이슈 연결", json -> ((ObjectNode) json.get("eventConceptLinks"))
                        .putArray("FX").add("C.NOPE")),
                broken("모르는 필드", json -> json.put("extra", true)),
                broken("빈 카탈로그 버전", json -> json.put("catalogVersion", " ")));
    }

    private static Arguments broken(String reason, Consumer<ObjectNode> breaker) {
        return Arguments.of(reason, breaker);
    }

    private static ObjectNode concept(ObjectNode json, int index) {
        return (ObjectNode) json.get("concepts").get(index);
    }

    private static ObjectNode learningRef(ObjectNode json, int index) {
        return (ObjectNode) concept(json, index).get("learningRef");
    }

    private static ObjectNode shippedCatalog() throws IOException {
        try (InputStream in = new ClassPathResource(CATALOG_PATH).getInputStream()) {
            return (ObjectNode) MAPPER.readTree(in);
        }
    }
}
