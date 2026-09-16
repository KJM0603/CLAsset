package com.classet.learning.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.calculation.spi.MarketDataUnavailableException;
import com.classet.learning.dto.Chapter3BacktestRequest;
import com.classet.learning.dto.Chapter3BacktestResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AllocationResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AssetClassAllocationResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AssetClassRatioResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.AssetResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ComparisonResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ComparisonResultResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.GraphPointResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.GraphResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ResultResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.ScenarioResponse;
import com.classet.learning.dto.Chapter3BacktestResponse.VersionResponse;
import com.classet.learning.exception.Chapter3BacktestErrorCode;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.Chapter3BacktestService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@ActiveProfiles("test")
@WebMvcTest(Chapter3BacktestController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class Chapter3BacktestControllerTest {

    private static final String ENDPOINT =
            "/api/learning/chapters/3/scenarios/SCENARIO_01/backtest";
    private static final String VALID_REQUEST = """
            {
              "etf":[{"code":"069500","amount":2000000}],
              "stocks":[{"code":"001200","amount":1000000}],
              "bondAmount":4000000,
              "goldAmount":1000000,
              "cashAmount":2000000
            }
            """;

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private Chapter3BacktestService backtestService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedRequestReturnsExactV11TopLevelStructure() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(backtestService.run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class)))
                .thenReturn(response());

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(VALID_REQUEST))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scenario.scenarioId").value("SCENARIO_01"))
                .andExpect(jsonPath("$.allocation.assets[0].type").value("ETF"))
                .andExpect(jsonPath("$.allocation.assets[1].type").value("STOCK"))
                .andExpect(jsonPath("$.allocation.assets[2].type").value("BOND"))
                .andExpect(jsonPath("$.allocation.assetClassAllocations[0].type").value("STOCK"))
                .andExpect(jsonPath("$.result.actualStartDate").value("2020-02-19"))
                .andExpect(content().string(containsString("\"returnRate\":-0.10500000")))
                .andExpect(jsonPath("$.result.versions.financialDataVersion").value("fin-v1"))
                .andExpect(jsonPath("$.result.versions.calculationPolicyVersion").value("calc-v1"))
                .andExpect(jsonPath("$.result.versions.issueDataVersion").doesNotExist())
                .andExpect(jsonPath("$.graph.points[1].value").value(8_950_000))
                .andExpect(jsonPath("$.comparisons.length()").value(4))
                .andExpect(jsonPath("$.comparisons[0].comparisonType").value("CONSERVATIVE"))
                .andExpect(jsonPath("$.comparisons[3].comparisonType").value("AGGRESSIVE"))
                .andExpect(jsonPath("$.comparisons[0].graph").doesNotExist())
                .andExpect(jsonPath("$.portfolioId").doesNotExist())
                .andExpect(jsonPath("$.resultId").doesNotExist())
                .andExpect(jsonPath("$.intervals").doesNotExist())
                .andExpect(jsonPath("$.isSaved").doesNotExist());

        verify(backtestService).run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class));
    }

    @Test
    void unknownScenarioReturnsDedicatedNotFoundCode() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(backtestService.run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class)))
                .thenThrow(new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND));

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(VALID_REQUEST))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("LEARNING_SCENARIO_NOT_FOUND"));
    }

    @Test
    void allocationErrorUsesChapter3ValidationCode() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(backtestService.run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class)))
                .thenThrow(new BusinessException(Chapter3BacktestErrorCode.AMOUNT_SUM_MISMATCH));

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(VALID_REQUEST))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("AMOUNT_SUM_MISMATCH"));
    }

    @Test
    void zeroStockAllocationWithEmptyArraysIsAcceptedByHttpContract() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(backtestService.run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class)))
                .thenReturn(response());

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"etf":[],"stocks":[],
                                 "bondAmount":6000000,"goldAmount":1000000,"cashAmount":3000000}
                                """))
                .andExpect(status().isOk());

        verify(backtestService).run(
                "SCENARIO_01",
                new Chapter3BacktestRequest(List.of(), List.of(), 6_000_000L, 1_000_000L, 3_000_000L));
    }

    @Test
    void negativeSecurityAmountIsDelegatedToBusinessValidation() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(backtestService.run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class)))
                .thenThrow(new BusinessException(Chapter3BacktestErrorCode.AMOUNT_UNIT_VIOLATION));

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"etf":[{"code":"069500","amount":-5000}],"stocks":[],
                                 "bondAmount":0,"goldAmount":0,"cashAmount":10005000}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("AMOUNT_UNIT_VIOLATION"));

        verify(backtestService).run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class));
    }

    @Test
    void validationMessageDoesNotDependOnAcceptLanguage() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        String missingEtf = """
                {"stocks":[],"bondAmount":0,"goldAmount":0,"cashAmount":10000000}
                """;

        MvcResult korean = mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .header("Accept-Language", "ko-KR")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(missingEtf))
                .andExpect(status().isBadRequest())
                .andReturn();
        MvcResult english = mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .header("Accept-Language", "en-US")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(missingEtf))
                .andExpect(status().isBadRequest())
                .andReturn();

        assertThat(english.getResponse().getContentAsString())
                .isEqualTo(korean.getResponse().getContentAsString())
                .contains("ETF 배분 목록은 필수입니다.");
        verify(backtestService, never()).run(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void unacceptableResponseTypeUsesJsonErrorContract() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .accept(MediaType.TEXT_HTML)
                        .content(VALID_REQUEST))
                .andExpect(status().isNotAcceptable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(406))
                .andExpect(jsonPath("$.code").value("NOT_ACCEPTABLE"))
                .andExpect(jsonPath("$.message").value("지원하지 않는 응답 형식입니다."));

        verify(backtestService, never()).run(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void serverOwnedMarketDataFailureReturnsInternalServerError() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(backtestService.run(
                org.mockito.ArgumentMatchers.eq("SCENARIO_01"),
                org.mockito.ArgumentMatchers.any(Chapter3BacktestRequest.class)))
                .thenThrow(new MarketDataUnavailableException("기본 비교 종목 데이터 누락"));

        mvc.perform(post(ENDPOINT)
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(VALID_REQUEST))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_SERVER_ERROR"));
    }

    @Test
    void unauthenticatedRequestIsRejectedBeforeService() throws Exception {
        mvc.perform(post(ENDPOINT)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(VALID_REQUEST))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(backtestService, never()).run(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void requestDtoDoesNotExposeScenarioOwnedExecutionConditions() {
        assertThat(Arrays.stream(Chapter3BacktestRequest.class.getRecordComponents())
                .map(component -> component.getName()))
                .containsExactly("etf", "stocks", "bondAmount", "goldAmount", "cashAmount");
    }

    private Chapter3BacktestResponse response() {
        List<AssetClassAllocationResponse> allocations = List.of(
                new AssetClassAllocationResponse("STOCK", 3_000_000L, decimal("0.30000000")),
                new AssetClassAllocationResponse("BOND", 4_000_000L, decimal("0.40000000")),
                new AssetClassAllocationResponse("GOLD", 1_000_000L, decimal("0.10000000")),
                new AssetClassAllocationResponse("CASH", 2_000_000L, decimal("0.20000000")));
        return new Chapter3BacktestResponse(
                new ScenarioResponse(
                        "SCENARIO_01", "코로나 시대, 네 번의 선택",
                        LocalDate.of(2020, 2, 18), "2020년 2월 18일 장 마감",
                        LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23),
                        10_000_000L, "KRW"),
                new AllocationResponse(
                        List.of(
                                new AssetResponse("ETF", "069500", "KODEX 200", 2_000_000L),
                                new AssetResponse("STOCK", "001200", "유진투자증권", 1_000_000L),
                                new AssetResponse("BOND", null, null, 4_000_000L),
                                new AssetResponse("GOLD", null, null, 1_000_000L),
                                new AssetResponse("CASH", null, null, 2_000_000L)),
                        allocations),
                new ResultResponse(
                        LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23),
                        8_950_000L, decimal("-0.10500000"), decimal("-0.12400000"),
                        List.of(
                                new AssetClassRatioResponse("STOCK", decimal("0.25000000")),
                                new AssetClassRatioResponse("BOND", decimal("0.43000000")),
                                new AssetClassRatioResponse("GOLD", decimal("0.10000000")),
                                new AssetClassRatioResponse("CASH", decimal("0.22000000"))),
                        new VersionResponse("fin-v1", "calc-v1")),
                new GraphResponse(
                        "KRW", LocalDate.of(2020, 2, 19), LocalDate.of(2020, 3, 23),
                        List.of(
                                new GraphPointResponse(LocalDate.of(2020, 2, 19), 10_000_000L),
                                new GraphPointResponse(LocalDate.of(2020, 3, 23), 8_950_000L))),
                List.of(
                        comparison("CONSERVATIVE", "안정추구형"),
                        comparison("MODERATE", "위험중립형"),
                        comparison("GROWTH", "적극투자형"),
                        comparison("AGGRESSIVE", "공격투자형")));
    }

    private ComparisonResponse comparison(String type, String name) {
        return new ComparisonResponse(
                type,
                name,
                List.of(
                        new AssetClassAllocationResponse("STOCK", 1_000_000L, decimal("0.10000000")),
                        new AssetClassAllocationResponse("BOND", 5_000_000L, decimal("0.50000000")),
                        new AssetClassAllocationResponse("GOLD", 1_000_000L, decimal("0.10000000")),
                        new AssetClassAllocationResponse("CASH", 3_000_000L, decimal("0.30000000"))),
                new ComparisonResultResponse(
                        9_750_000L, decimal("-0.02500000"), decimal("-0.04500000")));
    }

    private BigDecimal decimal(String value) {
        return new BigDecimal(value);
    }
}
