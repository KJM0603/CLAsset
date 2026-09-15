package com.classet.learning.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.dto.Chapter3AssetQuery;
import com.classet.learning.dto.Chapter3AssetResponse;
import com.classet.learning.service.Chapter3AssetQueryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "학습 콘텐츠", description = "Chapter 단위 학습 콘텐츠 조회 API")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning/chapters/3/scenarios")
@RequiredArgsConstructor
public class Chapter3AssetController {

    private final Chapter3AssetQueryService chapter3AssetQueryService;

    @Operation(
            summary = "Chapter 3 투자 종목 조회",
            description = "시나리오의 전체 계산 기간에 사용할 수 있는 ETF 또는 단일종목을 반환합니다.")
    @io.swagger.v3.oas.annotations.responses.ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "200",
                    description = "조회 성공",
                    content = @Content(array = @ArraySchema(
                            schema = @Schema(implementation = Chapter3AssetResponse.class)))),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(
                    responseCode = "400",
                    description = "지원하지 않는 종목 유형",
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
                    description = "시장 데이터 또는 서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @GetMapping(value = "/{scenarioId}/assets", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<Chapter3AssetResponse>> getAssets(
            @PathVariable String scenarioId,
            @ParameterObject @ModelAttribute Chapter3AssetQuery query
    ) {
        return ResponseEntity.ok(chapter3AssetQueryService.findAssets(scenarioId, query));
    }
}
