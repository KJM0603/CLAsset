package com.classet.test.controller;

import com.classet.global.response.ApiErrorResponse;
import com.classet.test.dto.TestContentResponse;
import com.classet.test.dto.TestResultRequest;
import com.classet.test.dto.TestResultResponse;
import com.classet.test.service.TestService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "성향·지식 테스트", description = "정적 문항 조회 및 테스트 결과 판별 API")
@RestController
@RequestMapping("/api/test")
@RequiredArgsConstructor
public class TestController {

    private final TestService testService;

    @Operation(
            summary = "전체 테스트 문항 조회",
            description = "v4 성향 8문항과 금융지식 4문항을 정해진 순서로 반환합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "문항 조회 성공",
                    content = @Content(schema = @Schema(implementation = TestContentResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "500",
                    description = "정적 데이터 또는 서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @GetMapping(value = "/content", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<TestContentResponse> getContent() {
        return ResponseEntity.ok(testService.getContent());
    }

    @Operation(
            summary = "테스트 결과 판별",
            description = "전체 12개 문항의 응답을 검증하고 성향·금융지식 결과를 판별합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "결과 판별 성공",
                    content = @Content(schema = @Schema(implementation = TestResultResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "400",
                    description = "INVALID_REQUEST",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "409",
                    description = "TEST_CONTENT_VERSION_MISMATCH",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "500",
                    description = "정적 데이터 또는 서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping(
            value = "/result",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<TestResultResponse> calculateResult(
            @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    description = "콘텐츠 버전과 전체 12개 문항의 사용자 응답",
                    content = @Content(schema = @Schema(implementation = TestResultRequest.class)))
            @Valid @RequestBody TestResultRequest request
    ) {
        return ResponseEntity.ok(testService.calculateResult(request));
    }
}
