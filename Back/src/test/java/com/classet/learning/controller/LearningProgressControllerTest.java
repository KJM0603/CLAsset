package com.classet.learning.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.learning.dto.LearningProgressRequest;
import com.classet.learning.dto.LearningProgressResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.LearningProgressService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(LearningProgressController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class LearningProgressControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private LearningProgressService learningProgressService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedGetReturnsProgress() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(learningProgressService.getProgress(7L))
                .thenReturn(LearningProgressResponse.builder()
                        .chapterId(1)
                        .bundleId("C1-B03")
                        .pageId("C1-12")
                        .build());

        mvc.perform(get("/api/learning/progress")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"chapterId":1,"bundleId":"C1-B03","pageId":"C1-12"}
                        """));

        verify(learningProgressService).getProgress(7L);
    }

    @Test
    void unauthenticatedRequestIsRejectedBeforeService() throws Exception {
        mvc.perform(get("/api/learning/progress"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(learningProgressService, never()).getProgress(any());
    }

    @Test
    void authenticatedPutReturnsNoContent() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);

        mvc.perform(put("/api/learning/progress")
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"chapterId":1,"bundleId":"C1-B03","pageId":"C1-12"}
                                """))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));

        verify(learningProgressService).saveProgress(eq(7L), any(LearningProgressRequest.class));
    }

    @Test
    void invalidLocationUsesContractErrorResponse() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        org.mockito.Mockito.doThrow(new BusinessException(LearningErrorCode.INVALID_LOCATION))
                .when(learningProgressService)
                .saveProgress(eq(7L), any(LearningProgressRequest.class));

        mvc.perform(put("/api/learning/progress")
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"chapterId":4,"bundleId":"C4-B01","pageId":"C4-01"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value("유효하지 않은 학습 위치입니다."));
    }
}
