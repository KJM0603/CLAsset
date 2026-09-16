package com.classet.learning.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.dto.LearningProgressRequest;
import com.classet.learning.dto.LearningProgressResponse;
import com.classet.learning.service.LearningProgressService;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "학습 진도", description = "인증 사용자의 마지막 학습 위치 조회 및 저장 API")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning")
@RequiredArgsConstructor
public class LearningProgressController {

    private final LearningProgressService learningProgressService;

    @Operation(summary = "학습 진도 조회", description = "현재 사용자의 마지막 Chapter, Bundle, Page를 조회합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "조회 성공",
                    content = @Content(schema = @Schema(implementation = LearningProgressResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "500",
                    description = "서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @GetMapping(value = "/progress", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LearningProgressResponse> getProgress(
            @AuthenticationPrincipal Long userId
    ) {
        return ResponseEntity.ok(learningProgressService.getProgress(userId));
    }

    @Operation(summary = "학습 진도 저장", description = "현재 사용자의 마지막 Chapter, Bundle, Page를 저장합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "204",
                    description = "저장 성공"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "400",
                    description = "INVALID_REQUEST",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "500",
                    description = "서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PutMapping(
            value = "/progress",
            consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> saveProgress(
            @AuthenticationPrincipal Long userId,
            @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    description = "저장할 마지막 학습 위치",
                    content = @Content(schema = @Schema(implementation = LearningProgressRequest.class)))
            @RequestBody LearningProgressRequest request
    ) {
        learningProgressService.saveProgress(userId, request);
        return ResponseEntity.noContent().build();
    }
}
