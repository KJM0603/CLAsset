package com.classet.learning.controller;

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
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.learning.dto.LearningChapterCompletionResponse;
import com.classet.learning.dto.LearningStatusResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.LearningChapterCompletionService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(LearningChapterCompletionController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class LearningChapterCompletionControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private LearningChapterCompletionService completionService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedUserCanCompleteChapter() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(completionService.complete(7L, 1))
                .thenReturn(new LearningChapterCompletionResponse(1, true));

        mvc.perform(post("/api/learning/chapters/1/complete")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"chapterId":1,"completed":true}
                        """));

        verify(completionService).complete(7L, 1);
    }

    @Test
    void authenticatedUserCanGetLearningStatus() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(completionService.getStatus(7L)).thenReturn(new LearningStatusResponse(List.of(
                new LearningStatusResponse.ChapterStatus(1, true, true),
                new LearningStatusResponse.ChapterStatus(2, false, true),
                new LearningStatusResponse.ChapterStatus(3, false, false))));

        mvc.perform(get("/api/learning/status")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chapters[0].chapterId").value(1))
                .andExpect(jsonPath("$.chapters[0].completed").value(true))
                .andExpect(jsonPath("$.chapters[1].unlocked").value(true))
                .andExpect(jsonPath("$.chapters[2].unlocked").value(false));

        verify(completionService).getStatus(7L);
    }

    @Test
    void unauthenticatedRequestsAreRejected() throws Exception {
        mvc.perform(post("/api/learning/chapters/1/complete"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        mvc.perform(get("/api/learning/status"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(completionService, never()).complete(any(), any());
        verify(completionService, never()).getStatus(any());
    }

    @Test
    void invalidChapterUsesExistingChapterNotFoundResponse() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(completionService.complete(7L, 4))
                .thenThrow(new BusinessException(LearningErrorCode.CHAPTER_NOT_FOUND));

        mvc.perform(post("/api/learning/chapters/4/complete")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.code").value("CHAPTER_NOT_FOUND"));
    }

    @Test
    void incompletePreviousChapterUsesConflictResponse() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(completionService.complete(7L, 2))
                .thenThrow(new BusinessException(
                        LearningErrorCode.PREVIOUS_CHAPTER_NOT_COMPLETED));

        mvc.perform(post("/api/learning/chapters/2/complete")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.code")
                        .value("PREVIOUS_CHAPTER_NOT_COMPLETED"));
    }
}
