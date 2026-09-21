package com.classet.tutor.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.tutor.dto.TutorTurnRequest;
import com.classet.tutor.dto.TutorTurnResponse;
import com.classet.tutor.exception.TutorErrorCode;
import com.classet.tutor.service.TutorService;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(TutorController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class TutorControllerTest {

    private static final String VALID = """
            {"portfolioId":1,"scopeId":"I1","questionId":"Q.EXPECTATION","choiceId":"UNEXPECTED"}
            """;

    @Autowired MockMvc mvc;
    @MockitoBean TutorService service;
    @MockitoBean JwtAuthenticationFilter jwtAuthenticationFilter;

    @BeforeEach
    void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(7L, null, List.of()));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void returnsTheTurnForTheAuthenticatedUser() throws Exception {
        when(service.turn(eq(7L), any(TutorTurnRequest.class))).thenReturn(new TutorTurnResponse("t1",
                TutorTurnResponse.Source.LLM, "I1", List.of("I1.RETURN"), List.of(),
                new TutorTurnResponse.Explanation("좋아요.", "설명할 수 있어요.", "한계예요.", List.of(), List.of()),
                new TutorTurnResponse.NextQuestion("Q.CHECK", "무엇을 알게 됐나요?", List.of("잘 모르겠어요")), null));

        mvc.perform(post("/api/tutor/turns").contentType(MediaType.APPLICATION_JSON).content(VALID))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("LLM"))
                .andExpect(jsonPath("$.next.id").value("Q.CHECK"))
                .andExpect(jsonPath("$.factIds[0]").value("I1.RETURN"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("malformedRequests")
    void rejectsMalformedRequests(String reason, String body) throws Exception {
        mvc.perform(post("/api/tutor/turns").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    static Stream<Arguments> malformedRequests() {
        String longMessage = "가".repeat(TutorTurnRequest.MAX_MESSAGE_LENGTH + 1);
        String longQuestion = "가".repeat(TutorTurnRequest.MAX_QUESTION_LENGTH + 1);
        return Stream.of(
                Arguments.of("너무 긴 질문 문장", "{\"portfolioId\":1,\"scopeId\":\"I1\",\"questionId\":\"Q.CHECK\","
                        + "\"questionText\":\"" + longQuestion + "\",\"message\":\"왜요?\"}"),
                Arguments.of("portfolioId 없음", "{\"scopeId\":\"I1\",\"questionId\":\"Q.FREE\",\"message\":\"왜요?\"}"),
                Arguments.of("범위 밖 scopeId",
                        "{\"portfolioId\":1,\"scopeId\":\"I4\",\"questionId\":\"Q.FREE\",\"message\":\"왜요?\"}"),
                Arguments.of("너무 긴 글", "{\"portfolioId\":1,\"scopeId\":\"I1\",\"questionId\":\"Q.FREE\",\"message\":\""
                        + longMessage + "\"}"),
                Arguments.of("직전 문답 세 개", "{\"portfolioId\":1,\"scopeId\":\"I1\",\"questionId\":\"Q.FREE\","
                        + "\"message\":\"왜요?\",\"prior\":[{},{},{}]}"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("tutorErrors")
    void tutorErrorsKeepTheirStatusAndCode(TutorErrorCode code, int httpStatus) throws Exception {
        when(service.turn(eq(7L), any(TutorTurnRequest.class))).thenThrow(new BusinessException(code));

        mvc.perform(post("/api/tutor/turns").contentType(MediaType.APPLICATION_JSON).content(VALID))
                .andExpect(status().is(httpStatus))
                .andExpect(jsonPath("$.code").value(code.code()));
    }

    static Stream<Arguments> tutorErrors() {
        return Stream.of(
                Arguments.of(TutorErrorCode.TUTOR_DISABLED, 404),
                Arguments.of(TutorErrorCode.TUTOR_RATE_LIMITED, 429),
                Arguments.of(TutorErrorCode.TUTOR_BUSY, 503));
    }
}
