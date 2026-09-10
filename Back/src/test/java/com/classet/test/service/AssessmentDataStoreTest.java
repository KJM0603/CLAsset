package com.classet.test.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.classet.test.asset.QuestionType;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

class AssessmentDataStoreTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void loadsQuestionAndResultJsonIntoRecordsAndLookupMaps() {
        AssessmentDataStore store = actualStore();

        assertThat(store.questions()).hasSize(8);
        assertThat(store.questionMap()).hasSize(store.questions().size());
        assertThat(store.tendencyRuleMap()).hasSize(4);
        assertThat(store.knowledgeRuleMap()).hasSize(4);
        assertThat(store.tendencyResults()).hasSize(4);
        assertThat(store.knowledgeResults()).hasSize(3);
        assertThat(store.knowledgeQuestionCount()).isEqualTo(4);
        assertThat(store.questionMap().get("TQ-01").type()).isEqualTo(QuestionType.TENDENCY);
        assertThat(store.questionMap().get("TQ-03").responses())
                .extracting("id")
                .containsExactly("TQ-03-R01", "TQ-03-R02", "TQ-03-R03", "TQ-03-R04");
    }

    @Test
    void rejectsQuestionWithoutMatchingRuleAsStaticDataError() {
        String questions = """
                {"questions":[{"id":"T-1","type":"TENDENCY","situation":null,
                "question":"question","responses":[{"id":"R-1","text":"answer"}]}]}
                """;
        String results = """
                {"tendencyRules":[],"knowledgeRules":[],
                "tendencyResults":[{"minScore":1,"maxScore":1,"type":"TYPE","name":"name",
                "subtitle":"subtitle","description":"description"}],
                "knowledgeResults":[{"minCorrect":0,"maxCorrect":0,"level":"LOW",
                "text":"text","description":null}]}
                """;

        assertThatThrownBy(() -> store(questions, results))
                .isInstanceOf(AssessmentDataException.class)
                .hasMessageContaining("판별 규칙이 없습니다");
    }

    @Test
    void rejectsInternalFieldInPublicQuestionJson() {
        String questions = """
                {"questions":[{"id":"T-1","type":"TENDENCY","situation":null,
                "question":"question","correctResponseId":"R-1",
                "responses":[{"id":"R-1","text":"answer"}]}]}
                """;
        String results = """
                {"tendencyRules":[{"questionId":"T-1","scores":{"R-1":1}}],
                "knowledgeRules":[],
                "tendencyResults":[{"minScore":1,"maxScore":1,"type":"TYPE","name":"name",
                "subtitle":"subtitle","description":"description"}],
                "knowledgeResults":[{"minCorrect":0,"maxCorrect":0,"level":"LOW",
                "text":"text","description":null}]}
                """;

        assertThatThrownBy(() -> store(questions, results))
                .isInstanceOf(AssessmentDataException.class)
                .hasMessageContaining("읽을 수 없습니다");
    }

    private AssessmentDataStore actualStore() {
        return new AssessmentDataStore(
                objectMapper,
                new ClassPathResource("data/assessment/question.json"),
                new ClassPathResource("data/assessment/result.json"));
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
