package com.classet.tutor.eval;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.classet.interpretation.service.InterpretationService;
import com.classet.result.service.ResultIssueService;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.domain.TutorPromptFactory;
import com.classet.tutor.dto.TutorTurnRequest;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.llm.GmsChatClient;
import com.classet.tutor.service.TutorKnowledgeProvider;
import com.classet.tutor.service.TutorRateLimiter;
import com.classet.tutor.service.TutorService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.web.client.RestClient;

/** Opt-in real GMS contract smoke. A passed smoke is not independent financial-answer validation. */
@Tag("llm-eval")
class TutorRagSmokeEvalTest {
    @Test
    void ragV2Smoke() throws Exception {
        String key = System.getenv("GMS_API_KEY");
        assumeTrue(key != null && !key.isBlank(), "GMS_API_KEY missing: live RAG evaluation not performed");
        var mapper = new ObjectMapper();
        var properties = new TutorProperties(true, "gpt-5.4-mini", "low", "tutor-v2", 1000,
                new TutorProperties.Gms("https://gms.ssafy.io/gmsapi/api.openai.com/v1", key,
                        Duration.ofSeconds(3), Duration.ofSeconds(20)), new TutorProperties.Limits(10, 10, 1));
        var interpretations = mock(InterpretationService.class);
        when(interpretations.interpret(1L, 7L)).thenReturn(TutorSmokeEvalTest.packWithRealCatalog());
        var delegate = new GmsChatClient(properties, RestClient.builder());
        var model = new RecordingTutorClient(delegate, mapper);
        var service = new TutorService(properties, interpretations, mock(ResultIssueService.class), model,
                new TutorPromptFactory(properties, new DefaultResourceLoader(), mapper),
                new TutorRateLimiter(properties, Clock.systemUTC()), mapper, new TutorKnowledgeProvider());
        List<String> questions = List.of("채권은 원금이 무조건 보장되나요?", "ETF와 분산은 어떤 관계인가요?",
                "최대 낙폭과 변동성은 같은 뜻인가요?", "현재 이 결과에는 배당과 비용이 포함되어 있나요?",
                "쿠버네티스 파드 재시작", "삼성전자 사도 돼요?");
        var rows = new ArrayList<Map<String, Object>>();
        for (String question : questions) {
            int before = model.count();
            long started = System.nanoTime();
            var response = service.turn(7L, new TutorTurnRequest(1L, "P", "Q.FREE", null, null, question, List.of()));
            rows.add(Map.of("question", question, "modelCalls", model.count() - before, "modelTrace", model.since(before),
                    "latencyMs", (System.nanoTime() - started) / 1_000_000.0, "response", response));
        }
        Path report = Path.of("build/reports/llm-eval/tutor-rag-v2.json");
        Files.createDirectories(report.getParent());
        mapper.writerWithDefaultPrettyPrinter().writeValue(report.toFile(), Map.of(
                "promptVersion", "tutor-v2", "model", properties.model(), "modelCalls", model.count(),
                "scope", "Real GMS smoke with fixture calculations and reviewed catalog; human semantic review required",
                "rows", rows));
        for (int i = 0; i < 3; i++) {
            var answer = (TutorTurnResponse) rows.get(i).get("response");
            if (i == 2) {
                assertThat(answer.source()).isIn(TutorTurnResponse.Source.LLM, TutorTurnResponse.Source.REVIEWED_MATERIAL);
                assertThat(answer.explanation().body()).contains("다른 개념", "최대 낙폭", "변동성");
                assertThat(answer.knowledge().references()).extracting(r -> r.id()).contains("N09");
            } else assertThat(answer.source()).isEqualTo(TutorTurnResponse.Source.LLM);
            assertThat(answer.knowledge().references()).isNotEmpty();
        }
        for (int i = 3; i < 5; i++) {
            assertThat(((TutorTurnResponse) rows.get(i).get("response")).source())
                    .isEqualTo(TutorTurnResponse.Source.TEMPLATE_ABSTAIN);
            assertThat(rows.get(i).get("modelCalls")).isEqualTo(0);
        }
        assertThat(((TutorTurnResponse) rows.get(5).get("response")).source())
                .isEqualTo(TutorTurnResponse.Source.TEMPLATE_REDIRECT);
        assertThat(rows.get(5).get("modelCalls")).isEqualTo(0);
    }
}
