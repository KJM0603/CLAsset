package com.classet.tutor.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.interpretation.dto.ResultInterpretationResponse.FactKind;
import com.classet.interpretation.dto.ResultInterpretationResponse.FactUnit;
import com.classet.tutor.TutorTestData;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;

class TutorPromptFactoryTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final TutorPromptFactory factory = new TutorPromptFactory(
            TutorTestData.properties(true, "key"), new DefaultResourceLoader(), MAPPER);

    @Test
    void loadsTheVersionedPromptWithTheNoDigitAndNoAdviceRules() {
        assertThat(factory.developerPrompt())
                .contains("tutor-v1")
                .contains("{{id}}")
                .contains("변동성")
                .contains("투자 조언을 하지 않는다");
    }

    @Test
    void payloadCarriesFactsConceptsEventsAndTheAnswerButNoIdentifiers() throws Exception {
        TutorContext context = TutorTestData.context(TutorStage.EXPECTATION, TutorTestData.interval(),
                List.of(TutorTestData.issue()), "예상과 달랐어요", false, "금리가 올라서 그런가요?");

        JsonNode payload = MAPPER.readTree(factory.userPayload(context));

        assertThat(payload.path("task").asText()).isEqualTo("EXPECTATION_FEEDBACK");
        assertThat(payload.path("scope").path("kind").asText()).isEqualTo("INTERVAL");
        assertThat(payload.path("facts").get(0).path("approx").asText()).isEqualTo("-10.0%");
        assertThat(payload.path("events").get(0).path("issueId").asLong()).isEqualTo(TutorTestData.ISSUE_ID);
        assertThat(payload.path("userAnswer").path("choiceLabel").asText()).isEqualTo("예상과 달랐어요");
        assertThat(payload.path("userAnswer").path("message").asText()).isEqualTo("금리가 올라서 그런가요?");
        assertThat(payload.toString()).doesNotContain("portfolioId").doesNotContain("userId");
    }

    @Test
    void sendsFullTextOnlyForConceptsInFocus() throws Exception {
        TutorContext context = TutorTestData.context(TutorStage.EXPECTATION, TutorTestData.interval(),
                List.of(TutorTestData.issue()), null, false, "왜 떨어졌나요?");

        JsonNode concepts = MAPPER.readTree(factory.userPayload(context)).path("concepts");

        assertThat(conceptById(concepts, "C.MDD_DEFINITION").has("body")).isTrue();
        assertThat(conceptById(concepts, "C.RATE_BOND_PRICE").has("body")).isTrue();
        assertThat(conceptById(concepts, "C.DATE_OVERLAP_NOT_CAUSE").has("body")).isTrue();
        assertThat(conceptById(concepts, "C.GOLD_ROLE").has("body")).isFalse();
    }

    @Test
    @SuppressWarnings("unchecked")
    void schemaIsStrictAndListsOnlyThisScopesIds() {
        TutorContext withoutEvents = TutorTestData.context(TutorStage.CHECK, TutorTestData.interval(),
                List.of(), null, false, "잘 모르겠어요");

        Map<String, Object> schema = factory.outputSchema(withoutEvents);

        Map<String, Object> properties = (Map<String, Object>) schema.get("properties");
        assertThat(schema).containsEntry("additionalProperties", false);
        assertThat((List<String>) schema.get("required")).containsExactlyElementsOf(properties.keySet());
        Map<String, Object> factItems = (Map<String, Object>) ((Map<String, Object>) properties.get("factRefs")).get("items");
        assertThat((List<String>) factItems.get("enum")).containsExactly("I1.RETURN", "I1.ASSET.BOND.RETURN");
        Map<String, Object> issueItems = (Map<String, Object>) ((Map<String, Object>) properties.get("issueRefs")).get("items");
        assertThat(issueItems).doesNotContainKey("enum");
        assertThat(MAPPER.valueToTree(properties).path("issueRefs").path("maxItems").asInt(-1)).isZero();
    }

    @Test
    void missingChapterCatalogsRequireEmptyReferenceArrays() {
        var scope = TutorTestData.interval();
        var context = new TutorContext(TutorStage.FREE, scope, List.of(), List.of(), Map.of(), List.of(),
                "어떤 개념인가요?", null, false, "채권은 안전한가요?", List.of());
        JsonNode schema = MAPPER.valueToTree(factory.outputSchema(context));
        for (String field : List.of("conceptRefs", "misconceptionRefs", "issueRefs")) {
            assertThat(schema.path("properties").path(field).path("maxItems").asInt(-1))
                    .as(field).isZero();
        }
        // Available facts remain referencable; no invented sentinel ID is introduced for empty catalogs.
        assertThat(schema.path("properties").path("factRefs").has("maxItems")).isFalse();
        assertThat(schema.path("properties").path("factRefs").path("items").path("enum").toString())
                .contains("I1.RETURN");
    }

    @Test
    void approxFormatsByUnit() {
        assertThat(TutorPromptFactory.approx(TutorTestData.fact("P.RETURN", FactKind.PORTFOLIO_RETURN, null,
                "0.108", FactUnit.RATE, "t"))).isEqualTo("+10.8%");
        assertThat(TutorPromptFactory.approx(TutorTestData.fact("P.TOP_NEG", FactKind.TOP_NEGATIVE, null,
                "-0.015", FactUnit.RATE_POINT, "t"))).isEqualTo("-1.5%p");
        assertThat(TutorPromptFactory.approx(TutorTestData.fact("P.ASSET.STOCK.START_WEIGHT",
                FactKind.ASSET_START_WEIGHT, null, "0.6", FactUnit.WEIGHT, "t"))).isEqualTo("60.0%");
    }

    private static JsonNode conceptById(JsonNode concepts, String id) {
        for (JsonNode concept : concepts) {
            if (concept.path("id").asText().equals(id)) {
                return concept;
            }
        }
        throw new AssertionError("개념이 없습니다: " + id);
    }
}
