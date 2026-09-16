package com.classet.learning.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.dto.LearningChapterCompletionResponse;
import com.classet.learning.dto.LearningStatusResponse;
import com.classet.learning.service.LearningChapterCompletionService;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "학습 수료", description = "Chapter 수료 저장 및 전체 학습 상태 조회 API")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning")
@RequiredArgsConstructor
public class LearningChapterCompletionController {

    private final LearningChapterCompletionService completionService;

    @Operation(summary = "Chapter 수료 저장", description = "현재 사용자의 Chapter 수료 상태를 저장합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "저장 성공",
                    content = @Content(schema = @Schema(
                            implementation = LearningChapterCompletionResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "404",
                    description = "존재하지 않는 Chapter",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "409",
                    description = "선행 Chapter 미완료",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping(
            value = "/chapters/{chapterId}/complete",
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LearningChapterCompletionResponse> completeChapter(
            @AuthenticationPrincipal Long userId,
            @PathVariable Integer chapterId
    ) {
        return ResponseEntity.ok(completionService.complete(userId, chapterId));
    }

    @Operation(summary = "전체 학습 상태 조회", description = "현재 사용자의 Chapter별 완료 및 해금 상태를 조회합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "조회 성공",
                    content = @Content(schema = @Schema(implementation = LearningStatusResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @GetMapping(value = "/status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LearningStatusResponse> getStatus(
            @AuthenticationPrincipal Long userId
    ) {
        return ResponseEntity.ok(completionService.getStatus(userId));
    }
}
