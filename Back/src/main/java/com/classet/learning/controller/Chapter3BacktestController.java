package com.classet.learning.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.service.Chapter3BacktestService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "학습 콘텐츠", description = "Chapter 단위 학습 콘텐츠 조회 및 실행 API")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning/chapters/3/scenarios")
public class Chapter3BacktestController {

    private final Chapter3BacktestService backtestService;

    public Chapter3BacktestController(Chapter3BacktestService backtestService) {
        this.backtestService = backtestService;
    }

    @Operation(
            summary = "Chapter 3 비저장 백테스트 실행",
            description = "시나리오 조건과 사용자 자산 배분으로 사용자 결과와 고정 비교 전략 4개를 계산합니다. 결과는 저장하지 않습니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "실행 성공",
                    content = @Content(schema = @Schema(implementation = Chapter3BacktestResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "400",
                    description = "요청 형식, 배분 또는 종목 데이터 검증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "401",
                    description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "404",
                    description = "등록되지 않은 Chapter 3 시나리오",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "500",
                    description = "금융 데이터 또는 엔진 실행 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping(
            value = "/{scenarioId}/backtest",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Chapter3BacktestResponse> run(
            @PathVariable String scenarioId,
            @Valid @RequestBody Chapter3BacktestRequest request
    ) {
        return ResponseEntity.ok(backtestService.run(scenarioId, request));
    }
}
