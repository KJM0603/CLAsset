package com.classet.test.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import com.classet.test.asset.QuestionType;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

class AssessmentDataStoreTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void loadsV4QuestionAndResultData() {
        AssessmentDataStore store = actualStore();

        assertThat(store.contentVersion()).isEqualTo("v4");
        assertThat(store.questions()).hasSize(12);
        assertThat(store.questionMap()).hasSize(12);
        assertThat(store.tendencyRuleMap()).hasSize(8);
        assertThat(store.knowledgeRuleMap()).hasSize(4);
        assertThat(store.tendencyResults()).hasSize(4);
        assertThat(store.tendencyResults())
                .extracting("minScore", "maxScore", "type", "name")
                .containsExactly(
                        tuple(0, 2, "CONSERVATIVE", "안정추구형 거북이"),
                        tuple(3, 4, "MODERATE", "위험중립형 햄스터"),
                        tuple(5, 6, "GROWTH", "적극투자형 유인원"),
                        tuple(7, 8, "AGGRESSIVE", "공격투자형 황소"));
        assertThat(store.journeySummaryRules()).hasSize(4);
        assertThat(store.knowledgeQuestionCount()).isEqualTo(4);
        assertThat(store.questionMap().get("TQ-01").type()).isEqualTo(QuestionType.TENDENCY);
        assertThat(store.questionMap().get("KQ-01").responses())
                .extracting("id")
                .containsExactly("KQ-01-R01", "KQ-01-R02", "KQ-01-R03", "KQ-01-R04");
        assertThat(store.questionMap().get("KQ-01").responses().getLast().pinnedLast()).isTrue();
    }

    @Test
    void rejectsDifferentQuestionAndResultVersions() throws IOException {
        String resultJson = resultJson().replaceFirst(
                "\\\"contentVersion\\\": \\\"v4\\\"",
                "\\\"contentVersion\\\": \\\"v3\\\"");

        assertThatThrownBy(() -> store(questionJson(), resultJson))
                .isInstanceOf(AssessmentDataException.class)
                .hasMessageContaining("버전이 일치하지 않습니다");
    }

    @Test
    void rejectsKnowledgeQuestionWithoutPinnedLastResponse() throws IOException {
        String questionJson = questionJson().replaceFirst(
                "\\\"pinnedLast\\\": true",
                "\\\"pinnedLast\\\": false");

        assertThatThrownBy(() -> store(questionJson, resultJson()))
                .isInstanceOf(AssessmentDataException.class)
                .hasMessageContaining("마지막 고정 응답");
    }

    @Test
    void rejectsInternalFieldInPublicQuestionJson() throws IOException {
        String questionJson = questionJson().replaceFirst(
                "\\\"scene\\\": \\\"100만 원의 두 가지 미래\\\"",
                "\\\"correctResponseId\\\": \\\"TQ-01-R01\\\"");

        assertThatThrownBy(() -> store(questionJson, resultJson()))
                .isInstanceOf(AssessmentDataException.class)
                .hasMessageContaining("읽을 수 없습니다");
    }

    private AssessmentDataStore actualStore() {
        return new AssessmentDataStore(
                objectMapper,
                new ClassPathResource("data/assessment/question.json"),
                new ClassPathResource("data/assessment/result.json"));
    }

    private String questionJson() throws IOException {
        return new ClassPathResource("data/assessment/question.json")
                .getContentAsString(StandardCharsets.UTF_8);
    }

    private String resultJson() throws IOException {
        return new ClassPathResource("data/assessment/result.json")
                .getContentAsString(StandardCharsets.UTF_8);
    }

    private AssessmentDataStore store(String questions, String results) {
        return new AssessmentDataStore(
                objectMapper,
                resource(questions, "questions.json"),
                resource(results, "results.json"));
    }

    private ByteArrayResource resource(String json, String filename) {
        return new ByteArrayResource(json.getBytes(StandardCharsets.UTF_8), filename);
    }
}
