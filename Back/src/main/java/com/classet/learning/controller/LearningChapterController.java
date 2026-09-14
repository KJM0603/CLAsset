package com.classet.learning.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.dto.LearningChapterResponse;
import com.classet.learning.service.LearningChapterContentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "학습 콘텐츠", description = "Chapter 단위 학습 콘텐츠 조회 API")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning/chapters")
@RequiredArgsConstructor
public class LearningChapterController {

    private final LearningChapterContentService learningChapterContentService;

    @Operation(summary = "Chapter 학습 콘텐츠 조회", description = "Chapter의 전체 Bundle, Page, Element를 반환합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "조회 성공",
                    content = @Content(schema = @Schema(implementation = LearningChapterResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "404",
                    description = "지원하지 않는 Chapter",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "500",
                    description = "정적 데이터 또는 서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @GetMapping(value = "/{chapterId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LearningChapterResponse> getChapter(
            @AuthenticationPrincipal Long userId,
            @PathVariable Integer chapterId
    ) {
        return ResponseEntity.ok(learningChapterContentService.getChapter(userId, chapterId));
    }
}
