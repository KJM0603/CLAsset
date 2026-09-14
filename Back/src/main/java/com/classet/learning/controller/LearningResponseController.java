package com.classet.learning.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.dto.LearningResponseSaveRequest;
import com.classet.learning.dto.LearningResponseSaveResponse;
import com.classet.learning.service.LearningResponseService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "학습 응답", description = "인증 사용자의 확인 문제 답안 저장 API")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning/chapters")
@RequiredArgsConstructor
public class LearningResponseController {

    private final LearningResponseService learningResponseService;

    @Operation(summary = "확인 문제 답안 저장", description = "QUIZ 또는 MATCHING의 현재 답안을 저장하거나 갱신합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "저장 성공",
                    content = @Content(schema = @Schema(implementation = LearningResponseSaveResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "400",
                    description = "INVALID_REQUEST",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "404",
                    description = "지원하지 않는 Chapter",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PutMapping(
            value = "/{chapterId}/responses/{elementId}",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LearningResponseSaveResponse> saveResponse(
            @AuthenticationPrincipal Long userId,
            @PathVariable Integer chapterId,
            @PathVariable String elementId,
            @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    description = "저장할 확인 문제의 현재 답안",
                    content = @Content(
                            schema = @Schema(implementation = LearningResponseSaveRequest.class),
                            examples = {
                                    @ExampleObject(
                                            name = "QUIZ",
                                            value = "{\"type\":\"QUIZ\",\"selectedOptionId\":\"C1-04-Q01-O02\"}"),
                                    @ExampleObject(
                                            name = "MATCHING",
                                            value = "{\"type\":\"MATCHING\",\"selections\":{\"C1-14-M01-I01\":\"C1-14-M01-O02\"}}")
                            }))
            @Valid @RequestBody LearningResponseSaveRequest request
    ) {
        return ResponseEntity.ok(
                learningResponseService.save(userId, chapterId, elementId, request));
    }
}
