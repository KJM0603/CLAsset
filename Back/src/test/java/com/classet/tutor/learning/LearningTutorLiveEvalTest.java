package com.classet.tutor.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assumptions.assumeTrue;
import static org.mockito.Mockito.*;

import com.classet.interpretation.service.InterpretationService;
import com.classet.learning.chapter2.dto.*;
import com.classet.learning.chapter2.model.Chapter2ConceptStore;
import com.classet.learning.chapter2.service.Chapter2PracticeService;
import com.classet.learning.content.store.LearningChapterContentStore;
import com.classet.learning.dto.LearningStatusResponse;
import com.classet.learning.scenario.store.Chapter3ScenarioStore;
import com.classet.learning.service.*;
import com.classet.result.service.ResultIssueService;
import com.classet.tutor.config.TutorProperties;
import com.classet.tutor.domain.TutorPromptFactory;
import com.classet.tutor.eval.RecordingTutorClient;
import com.classet.tutor.dto.TutorTurnResponse.Source;
import com.classet.tutor.llm.*;
import com.classet.tutor.service.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.core.io.*;
import org.springframework.web.client.RestClient;

/** Opt-in actual GMS calls; server data/authorization are fixtures, requiring separate DB/UI verification. */
@Tag("llm-eval")
class LearningTutorLiveEvalTest {
    @Test void chapterSmoke() throws Exception {
        String key = System.getenv("GMS_API_KEY");
        assumeTrue(key != null && !key.isBlank(), "No GMS key: chapter answer quality NOT verified");
        var mapper = new ObjectMapper().findAndRegisterModules();
        var clock = Clock.systemUTC();
        var props = new TutorProperties(true, "gpt-5.4-mini", "low", "tutor-v2", 1000,
                new TutorProperties.Gms("https://gms.ssafy.io/gmsapi/api.openai.com/v1", key,
                        Duration.ofSeconds(3), Duration.ofSeconds(20)), new TutorProperties.Limits(12, 12, 1));
        var authorization = mock(LearningChapterCompletionService.class);
        when(authorization.getStatus(7L)).thenReturn(new LearningStatusResponse(List.of(
                new LearningStatusResponse.ChapterStatus(1, true, true),
                new LearningStatusResponse.ChapterStatus(2, true, true),
                new LearningStatusResponse.ChapterStatus(3, true, true))));
        var client = new GmsChatClient(props, RestClient.builder());
        var model = new RecordingTutorClient(client, mapper);
        var provider = new TutorKnowledgeProvider();
        var responder = new TutorService(props, mock(InterpretationService.class), mock(ResultIssueService.class), model,
                new TutorPromptFactory(props, new DefaultResourceLoader(), mapper), new TutorRateLimiter(props, clock), mapper, provider);
        var results = new LearningTutorResultStore(clock);
        String token = results.put(7L, LearningTutorServiceTest.execution());
        var practice = new Chapter2PracticeService(new Chapter2ConceptStore(new ClassPathResource("data/learning/chapter2-concept.json")));
        var service = new LearningTutorService(authorization,
                new LearningChapterContentStore(mapper, new ClassPathResource("data/learning/chapter1-content.json")),
                practice, new Chapter3ScenarioService(new Chapter3ScenarioStore(mapper,
                new ClassPathResource("data/learning/chapter3-scenarios.json"))), results, provider, responder, props);
        String situation = practice.situations().getFirst().code();
        var questions = new ArrayList<>(List.of(
                new LearningTutorRequest(LearningTutorRequest.Mode.C1, "C1-01", null, null, null, null, "채권은 원금이 무조건 보장되나요?", List.of()),
                new LearningTutorRequest(LearningTutorRequest.Mode.C2_PRE, null, situation, null, null, null, "분산 투자가 손실을 완전히 막아주나요?", List.of()),
                new LearningTutorRequest(LearningTutorRequest.Mode.C2_RESULT, null, null,
                        new Chapter2PracticeRequest(situation, Chapter2Allocation.of(40, 30, 20, 10)), null, null,
                        "이 교육용 낙폭은 실제 가격 경로로 계산한 최대 낙폭인가요?", List.of()),
                new LearningTutorRequest(LearningTutorRequest.Mode.C3_RESULT, null, null, null, "SCENARIO_01", token,
                        "수익률과 최대 낙폭의 차이는 무엇인가요?", List.of()),
                new LearningTutorRequest(LearningTutorRequest.Mode.C3_PRE, null, null, null, "SCENARIO_01", null,
                        "WHO 국제적 공중보건 비상사태", List.of())));
        for (var lesson : practice.situations()) {
            questions.add(new LearningTutorRequest(LearningTutorRequest.Mode.C2_PRE, null, lesson.code(),
                    null, null, null, "현재 상황에 대해 설명해 줄 수 있어?", List.of()));
        }
        questions.add(new LearningTutorRequest(LearningTutorRequest.Mode.C2_RESULT, null, null,
                new Chapter2PracticeRequest(situation, Chapter2Allocation.of(40, 30, 20, 10)), null, null,
                "학습 상황이 뭔지 쉽게 설명해줘", List.of()));
        questions.add(new LearningTutorRequest(LearningTutorRequest.Mode.C2_PRE, null, situation,
                null, null, null, "더 쉽게 설명해줘", List.of(new com.classet.tutor.dto.TutorTurnRequest.Prior(
                "어떤 영향 경로가 보였나요?", "현재 상황에 대해 설명해 줄 수 있어?")), "현재 상황에 대해 설명해 줄 수 있어?"));
        var rows = new ArrayList<Map<String, Object>>();
        for (var question : questions) {
            int before = model.count();
            long start = System.nanoTime();
            var reply = service.turn(7L, question);
            rows.add(Map.of("mode", question.mode(), "question", question.message(), "reply", reply,
                    "modelCalls", model.count() - before, "modelTrace", model.since(before), "latencyMs", (System.nanoTime() - start) / 1_000_000.0));
        }
        Path report = Path.of("build/reports/llm-eval/chapter-rag-v2.json");
        Files.createDirectories(report.getParent());
        mapper.writerWithDefaultPrettyPrinter().writeValue(report.toFile(), Map.of("rows", rows,
                "scope", "Actual GMS, fixture calculations/auth; semantic review remains mandatory", "modelCalls", model.count()));
        for (int i = 0; i < questions.size(); i++) {
            if (questions.get(i).mode() == LearningTutorRequest.Mode.C3_PRE) continue;
            var reply = (LearningTutorService.Reply) rows.get(i).get("reply");
            assertThat(reply.response().source()).as("Mode %s", questions.get(i).mode()).isEqualTo(Source.LLM);
            assertThat(reply.response().knowledge().references()).isNotEmpty();
            if (i >= 5) assertThat(reply.response().knowledge().references()).extracting(r -> r.id())
                    .contains("C2-SITUATION-" + (questions.get(i).situation() == null
                            ? questions.get(i).practice().situation() : questions.get(i).situation()));
        }
        assertThat(rows.get(4).get("modelCalls")).isEqualTo(0);
        assertThat(((LearningTutorService.Reply) rows.get(4).get("reply")).response().source()).isEqualTo(Source.REVIEWED_MATERIAL);
    }
}
