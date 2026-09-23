package com.classet.rehearsal.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.dto.PortfolioResponse;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import com.classet.rehearsal.service.AssetQueryService;
import com.classet.rehearsal.service.BacktestService;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.ResultSummaryResponse;
import com.classet.result.dto.ResultVersionResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/** 6.1 HTTP 계약: 200 배열·빈 배열, 바인딩 400, 서비스 오류의 v6 오류 본문. 필터는 끄고 서비스는 목으로 둔다 */
@ActiveProfiles("test")
@WebMvcTest(RehearsalController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class RehearsalControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private AssetQueryService assetQueryService;

    @MockitoBean
    private BacktestService backtestService;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @BeforeEach
    void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(7L, null, List.of()));
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void 종목_조회는_명세_예시_형태의_배열을_반환한다() throws Exception {
        when(assetQueryService.findSelectable(new AssetQueryRequest(
                AssetQueryRequest.Type.ETF, LocalDate.of(2018, 1, 1), LocalDate.of(2020, 12, 31))))
                .thenReturn(List.of(
                        new AssetResponse("069500", "KODEX 200", "국내 시장지수", null),
                        new AssetResponse("102110", "TIGER 200", "국내 시장지수", null)));

        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "ETF")
                        .param("startDate", "2018-01-01")
                        .param("endDate", "2020-12-31"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        [{"code":"069500","name":"KODEX 200","category":"국내 시장지수","industry":null},
                         {"code":"102110","name":"TIGER 200","category":"국내 시장지수","industry":null}]
                        """));
    }

    @Test
    void 조건에_맞는_종목이_없으면_200과_빈_배열이다() throws Exception {
        when(assetQueryService.findSelectable(any())).thenReturn(List.of());

        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "STOCK")
                        .param("startDate", "2015-03-02")
                        .param("endDate", "2020-12-31"))
                .andExpect(status().isOk())
                .andExpect(content().json("[]"));
    }

    @Test
    void 필수_조회값_누락이나_잘못된_유형과_날짜는_서비스_호출_없이_400이다() throws Exception {
        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "ETF")
                        .param("endDate", "2020-12-31"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "ETF")
                        .param("startDate", "2018-01-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "BOND")
                        .param("startDate", "2018-01-01")
                        .param("endDate", "2020-12-31"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "ETF")
                        .param("startDate", "2018/01/01")
                        .param("endDate", "2020-12-31"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "ETF")
                        .param("startDate", "2018-01-01")
                        .param("endDate", "2020/12/31"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verify(assetQueryService, never()).findSelectable(any());
    }

    @Test
    void 지원_기간_밖_시작일은_400_INVALID_REQUEST_본문으로_내려간다() throws Exception {
        when(assetQueryService.findSelectable(any()))
                .thenThrow(new BusinessException(RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT));

        mvc.perform(get("/api/rehearsal/asset")
                        .param("type", "ETF")
                        .param("startDate", "2010-01-01")
                        .param("endDate", "2020-12-31"))
                .andExpect(status().isBadRequest())
                .andExpect(content().json("""
                        {"status":400,"code":"INVALID_REQUEST","message":"startDate가 지원 기간을 벗어났습니다."}
                        """));
    }

    @Test
    void 백테스트_실행은_인증_사용자를_서비스에_전달하고_201을_반환한다() throws Exception {
        ExecutionResultResponse response = new ExecutionResultResponse(
                1L,
                2L,
                new PortfolioResponse(1_000_000L, LocalDate.of(2020, 1, 1),
                        LocalDate.of(2025, 1, 1), List.of()),
                new ResultSummaryResponse(
                        LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                        1_100_000L, new BigDecimal("0.10000000"), new BigDecimal("-0.05000000"),
                        List.of(), new ResultVersionResponse("financial-v1", "policy-v1", null)),
                List.of());
        when(backtestService.run(eq(7L), any())).thenReturn(response);

        mvc.perform(post("/api/rehearsal/backtest")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "totalAmount": 1000000,
                                  "startDate": "2020-01-01",
                                  "endDate": "2025-01-01",
                                  "etf": [],
                                  "stocks": [],
                                  "bondAmount": 0,
                                  "goldAmount": 0,
                                  "cashAmount": 1000000
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.portfolioId").value(1))
                .andExpect(jsonPath("$.resultId").value(2))
                .andExpect(jsonPath("$.result.versions.financialDataVersion").value("financial-v1"))
                .andExpect(jsonPath("$.result.versions.calculationPolicyVersion").value("policy-v1"))
                .andExpect(jsonPath("$.result.versions.issueDataVersion").isEmpty());

        verify(backtestService).run(eq(7L), any());
    }

    @Test
    void 백테스트_요청의_필수_배열이_없으면_서비스_호출_없이_400이다() throws Exception {
        mvc.perform(post("/api/rehearsal/backtest")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "totalAmount": 1000000,
                                  "startDate": "2020-01-01",
                                  "endDate": "2025-01-01",
                                  "stocks": [],
                                  "bondAmount": 0,
                                  "goldAmount": 0,
                                  "cashAmount": 1000000
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verify(backtestService, never()).run(any(), any());
    }
}
