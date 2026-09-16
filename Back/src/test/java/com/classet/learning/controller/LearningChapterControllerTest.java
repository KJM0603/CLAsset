package com.classet.learning.controller;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.learning.content.model.LearningCompletionContent;
import com.classet.learning.dto.LearningChapterResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.LearningChapterContentService;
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
@WebMvcTest(LearningChapterController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class LearningChapterControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private LearningChapterContentService learningChapterContentService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedRequestReturnsChapterContent() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(learningChapterContentService.getChapter(7L, 1)).thenReturn(
                LearningChapterResponse.builder()
                        .chapterId(1)
                        .title("Chapter 1")
                        .bundles(List.of())
                        .completion(new LearningCompletionContent("완료", List.of("복습")))
                        .build());

        mvc.perform(get("/api/learning/chapters/1")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chapterId").value(1))
                .andExpect(jsonPath("$.title").value("Chapter 1"))
                .andExpect(jsonPath("$.locations").doesNotExist());

        verify(learningChapterContentService).getChapter(7L, 1);
    }

    @Test
    void unsupportedChapterUsesNotFoundResponse() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(learningChapterContentService.getChapter(7L, 2))
                .thenThrow(new BusinessException(LearningErrorCode.CHAPTER_NOT_FOUND));

        mvc.perform(get("/api/learning/chapters/2")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.code").value("CHAPTER_NOT_FOUND"))
                .andExpect(jsonPath("$.message").value("학습 챕터를 찾을 수 없습니다."));
    }

    @Test
    void unauthenticatedRequestIsRejectedBeforeService() throws Exception {
        mvc.perform(get("/api/learning/chapters/1"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(learningChapterContentService, never()).getChapter(7L, 1);
    }
}
