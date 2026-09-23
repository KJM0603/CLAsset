package com.classet.tutor.learning;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.*;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.Chapter3BacktestService;
import com.classet.tutor.exception.TutorErrorCode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(LearningTutorController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({SecurityConfig.class, JwtAuthenticationFilter.class, JwtAuthenticationEntryPoint.class, GlobalExceptionHandler.class})
class LearningTutorControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean LearningTutorService service;
    @MockitoBean Chapter3BacktestService backtest;
    @MockitoBean LearningTutorResultStore store;
    @MockitoBean JwtTokenProvider jwt;
    private static final String TURN = "/api/tutor/learning/turns";
    private static final String RUN = "/api/tutor/learning/backtests/SCENARIO_01";
    private static final String INPUT = """
            {"etf":[],"stocks":[],"bondAmount":0,"goldAmount":0,"cashAmount":10000000}
            """;

    @Test void unauthenticatedLearningRequestsAreRejected() throws Exception {
        mvc.perform(get("/api/tutor/learning/capabilities")).andExpect(status().isUnauthorized());
        mvc.perform(post(TURN).contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"C1\",\"pageId\":\"C1-01\",\"message\":\"채권\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post(RUN).contentType(MediaType.APPLICATION_JSON).content(INPUT)).andExpect(status().isUnauthorized());
        verifyNoInteractions(service, backtest, store);
    }

    @ParameterizedTest @ValueSource(strings = {
            "{}", "{\"mode\":\"LAB\",\"message\":\"채권\"}",
            "{\"mode\":\"C1\",\"message\":\" \"}",
            "{\"mode\":\"C1\",\"message\":\"채권\",\"prior\":[{},{},{}]}",
            "{\"mode\":\"C1\",\"message\":\"채권\",\"prior\":[null]}",
            "{\"mode\":\"C2_RESULT\",\"message\":\"채권\",\"practice\":{\"situation\":\"RATE_UP\",\"allocation\":{\"stock\":101,\"bond\":0,\"gold\":0,\"cash\":0}}}"
    })
    void malformedInputsRejectedBeforeService(String body) throws Exception {
        when(jwt.getUserId("valid")).thenReturn(7L);
        mvc.perform(post(TURN).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(service);
    }

    @Test void expiredContextReturnsActionableStatus() throws Exception {
        when(jwt.getUserId("valid")).thenReturn(7L);
        when(service.turn(eq(7L), any())).thenThrow(new BusinessException(TutorErrorCode.TUTOR_CONTEXT_EXPIRED));
        mvc.perform(post(TURN).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON)
                .content("{\"mode\":\"C3_RESULT\",\"message\":\"수익률\",\"resultToken\":\"old\"}"))
                .andExpect(status().isGone()).andExpect(jsonPath("$.code").value("TUTOR_CONTEXT_EXPIRED"));
    }

    @Test void backtestGateIsCheckedBeforeRunningEngine() throws Exception {
        when(jwt.getUserId("valid")).thenReturn(7L);
        doThrow(new BusinessException(LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED)).when(service).requireUnlocked(7L, 3);
        mvc.perform(post(RUN).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(INPUT))
                .andExpect(status().is4xxClientError());
        verifyNoInteractions(backtest, store);
    }

    @Test void backtestStillWorksWhenAiDisabledAndIssuesTokenOnlyWhenEnabled() throws Exception {
        when(jwt.getUserId("valid")).thenReturn(7L);
        var execution = LearningTutorServiceTest.execution();
        when(backtest.run(eq("SCENARIO_01"), any())).thenReturn(execution);
        mvc.perform(post(RUN).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(INPUT))
                .andExpect(status().isOk()).andExpect(jsonPath("$.execution.result.returnRate").value(0.125))
                .andExpect(jsonPath("$.tutorToken").isEmpty());
        verifyNoInteractions(store);
        when(service.available()).thenReturn(true);
        when(store.put(7L, execution)).thenReturn("server-token");
        mvc.perform(post(RUN).header("Authorization", "Bearer valid").contentType(MediaType.APPLICATION_JSON).content(INPUT))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tutorToken").value("server-token"));
    }
}
