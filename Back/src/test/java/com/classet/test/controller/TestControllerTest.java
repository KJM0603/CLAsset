package com.classet.test.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.test.asset.QuestionType;
import com.classet.test.dto.TestContentResponse;
import com.classet.test.dto.TestResultRequest;
import com.classet.test.dto.TestResultResponse;
import com.classet.test.exception.TestErrorCode;
import com.classet.test.service.AssessmentDataException;
import com.classet.test.service.TestService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(TestController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class TestControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private TestService testService;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void getContentReturnsV4PublicQuestionFields() throws Exception {
        when(testService.getContent()).thenReturn(contentResponse());

        mvc.perform(get("/api/test/content"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"contentVersion":"v4","questions":[{"id":"TQ-01",
                        "type":"TENDENCY","scene":"장면","situation":"상황",
                        "question":"질문","responses":[{"id":"TQ-01-R01",
                        "text":"선택지","pinnedLast":false}]}]}
                        """));
    }

    @Test
    void calculateReturnsV4ResultContract() throws Exception {
        when(testService.calculateResult(any(TestResultRequest.class))).thenReturn(resultResponse());

        mvc.perform(post("/api/test/result")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"contentVersion":"v4","answers":[
                                {"questionId":"TQ-01","responseId":"TQ-01-R01"}]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contentVersion").value("v4"))
                .andExpect(jsonPath("$.tendency.type").value("MODERATE"))
                .andExpect(jsonPath("$.tendency.subtitle").doesNotExist())
                .andExpect(jsonPath("$.journeySummaries[0].questionId").value("TQ-01"))
                .andExpect(jsonPath("$.knowledge.correctCount").value(0))
                .andExpect(jsonPath("$.knowledge.totalCount").value(4))
                .andExpect(jsonPath("$.knowledge.level").doesNotExist())
                .andExpect(jsonPath("$.unfamiliarConcepts[0].conceptTag").value("분산 투자"))
                .andExpect(jsonPath("$.unfamiliarConcepts[0].chapter").value(1))
                .andExpect(jsonPath("$.unfamiliarConcepts[0].bundle").value(1))
                .andExpect(jsonPath("$.unfamiliarConcepts[0].pageId").value("C1-01"));
    }

    @Test
    void malformedRequestReturnsInvalidRequestWithoutCallingService() throws Exception {
        mvc.perform(post("/api/test/result")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contentVersion\":\"v4\",\"answers\":null}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verify(testService, never()).calculateResult(any());
    }

    @Test
    void versionMismatchReturnsConflict() throws Exception {
        when(testService.calculateResult(any(TestResultRequest.class)))
                .thenThrow(new BusinessException(TestErrorCode.CONTENT_VERSION_MISMATCH));

        mvc.perform(post("/api/test/result")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"contentVersion":"v3","answers":[
                                {"questionId":"TQ-01","responseId":"TQ-01-R01"}]}
                                """))
                .andExpect(status().isConflict())
                .andExpect(content().json("""
                        {"status":409,"code":"TEST_CONTENT_VERSION_MISMATCH",
                        "message":"테스트가 업데이트되었습니다. 처음부터 다시 진행해 주세요."}
                        """));
    }

    @Test
    void staticDataFailureReturnsServerError() throws Exception {
        when(testService.getContent()).thenThrow(new AssessmentDataException("broken data"));

        mvc.perform(get("/api/test/content"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500))
                .andExpect(jsonPath("$.code").value("INTERNAL_SERVER_ERROR"));
    }

    private TestContentResponse contentResponse() {
        return TestContentResponse.builder()
                .contentVersion("v4")
                .questions(List.of(TestContentResponse.Question.builder()
                        .id("TQ-01")
                        .type(QuestionType.TENDENCY)
                        .scene("장면")
                        .situation("상황")
                        .question("질문")
                        .responses(List.of(TestContentResponse.Choice.builder()
                                .id("TQ-01-R01")
                                .text("선택지")
                                .pinnedLast(false)
                                .build()))
                        .build()))
                .build();
    }

    private TestResultResponse resultResponse() {
        return TestResultResponse.builder()
                .contentVersion("v4")
                .tendency(TestResultResponse.Tendency.builder()
                        .type("MODERATE")
                        .name("위험중립형 햄스터")
                        .description("설명")
                        .build())
                .journeySummaries(List.of(TestResultResponse.JourneySummary.builder()
                        .questionId("TQ-01")
                        .text("첫 선택 요약")
                        .build()))
                .knowledge(TestResultResponse.Knowledge.builder()
                        .correctCount(0)
                        .totalCount(4)
                        .build())
                .unfamiliarConcepts(List.of(TestResultResponse.UnfamiliarConcept.builder()
                        .conceptTag("분산 투자")
                        .chapter(1)
                        .bundle(1)
                        .pageId("C1-01")
                        .build()))
                .build();
    }
}
