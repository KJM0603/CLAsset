package com.classet.learning.controller;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.learning.dto.LearningResponseSaveRequest;
import com.classet.learning.dto.LearningResponseSaveResponse;
import com.classet.learning.entity.LearningResponseType;
import com.classet.learning.service.LearningResponseService;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(LearningResponseController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class LearningResponseControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private LearningResponseService learningResponseService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedUserCanSaveQuizResponse() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        LearningResponseSaveRequest request = new LearningResponseSaveRequest(
                LearningResponseType.QUIZ, "C1-04-Q01-O02", null);
        when(learningResponseService.save(7L, 1, "C1-04-Q01", request))
                .thenReturn(new LearningResponseSaveResponse.Quiz(
                        "C1-04-Q01", "C1-04-Q01-O02"));

        mvc.perform(put("/api/learning/chapters/1/responses/C1-04-Q01")
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"type":"QUIZ","selectedOptionId":"C1-04-Q01-O02"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.type").value("QUIZ"))
                .andExpect(jsonPath("$.questionId").value("C1-04-Q01"))
                .andExpect(jsonPath("$.selectedOptionId").value("C1-04-Q01-O02"));

        verify(learningResponseService).save(7L, 1, "C1-04-Q01", request);
    }

    @Test
    void authenticatedUserCanSavePartialMatchingResponse() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        LearningResponseSaveRequest request = new LearningResponseSaveRequest(
                LearningResponseType.MATCHING,
                null,
                Map.of("C1-14-M01-I01", "C1-14-M01-O02"));
        when(learningResponseService.save(7L, 1, "C1-14-M01", request))
                .thenReturn(new LearningResponseSaveResponse.Matching(
                        "C1-14-M01", request.selections()));

        mvc.perform(put("/api/learning/chapters/1/responses/C1-14-M01")
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "type":"MATCHING",
                                  "selections":{"C1-14-M01-I01":"C1-14-M01-O02"}
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.type").value("MATCHING"))
                .andExpect(jsonPath("$.matchingId").value("C1-14-M01"))
                .andExpect(jsonPath("$.selections.C1-14-M01-I01")
                        .value("C1-14-M01-O02"));
    }

    @Test
    void unauthenticatedRequestIsRejectedBeforeService() throws Exception {
        mvc.perform(put("/api/learning/chapters/1/responses/C1-04-Q01")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"type":"QUIZ","selectedOptionId":"C1-04-Q01-O02"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(learningResponseService, never()).save(
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any());
    }
}
