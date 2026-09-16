package com.classet.learning.chapter2.controller;

import com.classet.global.config.OpenApiConfig;
import com.classet.global.response.ApiErrorResponse;
import com.classet.learning.chapter2.dto.Chapter2PracticeRequest;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse;
import com.classet.learning.chapter2.dto.Chapter2SituationResponse;
import com.classet.learning.chapter2.service.Chapter2PracticeService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Chapter 2 자산 배분 실습(개념형). 상황 목록 조회와 배분 계산. 계산은 저장하지 않으므로 POST 이지만 200 을 돌려준다. */
@Tag(name = "학습 Chapter 2", description = "상황 프리셋(확인된 조건·영향 경로)과 개념 반응표로 자산 배분 결과를 계산하는 API. 실제 시장 데이터를 쓰지 않는다")
@SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
@RestController
@RequestMapping("/api/learning/chapters/2")
public class Chapter2PracticeController {

    private final Chapter2PracticeService practiceService;

    public Chapter2PracticeController(Chapter2PracticeService practiceService) {
        this.practiceService = practiceService;
    }

    @Operation(summary = "실습 상황 목록", description = "반응표에 있는 상황의 코드·제목·확인된 조건·영향 경로 표를 반응표 순서로 돌려준다.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "조회 성공",
                    content = @Content(array = @ArraySchema(schema = @Schema(implementation = Chapter2SituationResponse.class)))),
            @ApiResponse(responseCode = "401", description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @GetMapping(value = "/situations", produces = MediaType.APPLICATION_JSON_VALUE)
    public List<Chapter2SituationResponse> situations() {
        return practiceService.situations();
    }

    @Operation(
            summary = "자산 배분 실습 계산",
            description = "상황 코드와 네 자산군 비중(합 100)을 받아, 상황의 개념 반응표로 내 배분과 고정 비교 유형 넷(안정추구형·위험중립형·적극투자형·공격투자형)을 같은 규칙으로 계산한다. 교육용 값이며 저장하지 않는다.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "계산 성공",
                    content = @Content(schema = @Schema(implementation = Chapter2PracticeResponse.class))),
            @ApiResponse(responseCode = "400", description = "INVALID_REQUEST — 상황 코드 모름 · 비중 누락·범위 밖·합계 100 아님",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "인증 실패",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class))),
            @ApiResponse(responseCode = "500", description = "서버 오류",
                    content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping(value = "/allocation",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public Chapter2PracticeResponse calculate(@Valid @RequestBody Chapter2PracticeRequest request) {
        return practiceService.calculate(request);
    }
}
