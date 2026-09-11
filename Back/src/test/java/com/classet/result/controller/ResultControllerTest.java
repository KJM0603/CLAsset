package com.classet.result.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.dto.PortfolioResponse;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.ExecutionResultResponse;
import com.classet.result.dto.ResultComparisonResponse;
import com.classet.result.dto.ResultGraphResponse;
import com.classet.result.dto.ResultSummaryResponse;
import com.classet.result.dto.ResultVersionResponse;
import com.classet.result.dto.SavePortfolioRequest;
import com.classet.result.dto.SavePortfolioResponse;
import com.classet.result.service.ResultService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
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

@ActiveProfiles("test")
@WebMvcTest(ResultController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class ResultControllerTest {

    private static final Long USER_ID = 42L;

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private ResultService resultService;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @BeforeEach
    void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(USER_ID, null, List.of()));
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void GET_load는_JWT_userId를_전달하고_v6_필드를_반환한다() throws Exception {
        when(resultService.load(7L, USER_ID)).thenReturn(executionResponse());

        mvc.perform(get("/api/result/load").param("portfolioId", "7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.portfolioId").value(7))
                .andExpect(jsonPath("$.resultId").value(70))
                .andExpect(jsonPath("$.portfolio.assets[0].type").value("ETF"))
                .andExpect(jsonPath("$.result.versions.financialDataVersion").value("financial-v1"))
                .andExpect(jsonPath("$.result.versions.calculationPolicyVersion").value("policy-v1"))
                .andExpect(jsonPath("$.result.versions.issueDataVersion").value("issue-v1"))
                .andExpect(jsonPath("$.intervals").isArray());

        verify(resultService).load(7L, USER_ID);
    }

    @Test
    void GET_comparison은_정확한_경로와_JWT_userId를_사용한다() throws Exception {
        when(resultService.comparison(7L, USER_ID))
                .thenReturn(new ResultComparisonResponse(7L, List.of()));

        mvc.perform(get("/api/result/comparison").param("portfolioId", "7"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"portfolioId\":7,\"comparisons\":[]}"));

        verify(resultService).comparison(7L, USER_ID);
    }

    @Test
    void GET_graph는_정확한_경로와_JWT_userId를_사용한다() throws Exception {
        ResultGraphResponse graph = new ResultGraphResponse(
                7L, 70L, "KRW",
                LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                List.of(
                        new ResultGraphResponse.Point(LocalDate.of(2020, 1, 2), 10_000_000L),
                        new ResultGraphResponse.Point(LocalDate.of(2024, 12, 30), 13_200_000L)));
        when(resultService.graph(7L, USER_ID)).thenReturn(graph);

        mvc.perform(get("/api/result/graph").param("portfolioId", "7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("KRW"))
                .andExpect(jsonPath("$.points[1].value").value(13_200_000));

        verify(resultService).graph(7L, USER_ID);
    }

    @Test
    void PUT_save는_정확한_경로와_JWT_userId를_사용하고_OffsetDateTime을_반환한다() throws Exception {
        SavePortfolioRequest request = new SavePortfolioRequest(7L, "안정형 전략");
        when(resultService.save(request, USER_ID)).thenReturn(new SavePortfolioResponse(
                7L, "안정형 전략", true, OffsetDateTime.parse("2026-09-10T03:04:05Z")));

        mvc.perform(put("/api/result/save")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"portfolioId":7,"title":"안정형 전략"}
                                """))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"portfolioId":7,"title":"안정형 전략","isSaved":true,
                         "savedAt":"2026-09-10T03:04:05Z"}
                        """));

        verify(resultService).save(request, USER_ID);
    }

    @Test
    void query_parameter가_누락되거나_Long_형식이_아니면_400_INVALID_REQUEST다() throws Exception {
        mvc.perform(get("/api/result/load"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/result/comparison").param("portfolioId", "not-a-long"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/result/graph"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verifyNoInteractions(resultService);
    }

    @Test
    void save_요청값_누락_공백_타입오류는_400_INVALID_REQUEST다() throws Exception {
        assertInvalidSave("{\"title\":\"전략\"}");
        assertInvalidSave("{\"portfolioId\":7}");
        assertInvalidSave("{\"portfolioId\":7,\"title\":\"   \"}");
        assertInvalidSave("{\"portfolioId\":\"7\",\"title\":\"전략\"}");
        assertInvalidSave("{\"portfolioId\":7,\"title\":123}");
        assertInvalidSave("{\"portfolioId\":7,\"title\":\"%s\"}".formatted("가".repeat(256)));

        verifyNoInteractions(resultService);
    }

    @Test
    void save_제목은_255자까지_허용한다() throws Exception {
        String title = "가".repeat(255);
        SavePortfolioRequest request = new SavePortfolioRequest(7L, title);
        when(resultService.save(request, USER_ID)).thenReturn(new SavePortfolioResponse(
                7L, title, true, OffsetDateTime.parse("2026-09-10T03:04:05Z")));

        mvc.perform(put("/api/result/save")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"portfolioId\":7,\"title\":\"%s\"}".formatted(title)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value(title));

        verify(resultService).save(request, USER_ID);
    }

    private void assertInvalidSave(String body) throws Exception {
        mvc.perform(put("/api/result/save")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    private static ExecutionResultResponse executionResponse() {
        PortfolioResponse portfolio = new PortfolioResponse(
                10_000_000L,
                LocalDate.of(2020, 1, 1),
                LocalDate.of(2025, 1, 1),
                List.of(new PortfolioAssetResponse(
                        PortfolioAssetResponse.Type.ETF,
                        "069500", "KODEX 200", 10_000_000L)));
        ResultSummaryResponse result = new ResultSummaryResponse(
                LocalDate.of(2020, 1, 2),
                LocalDate.of(2024, 12, 30),
                13_200_000L,
                new BigDecimal("0.32000000"),
                new BigDecimal("-0.18610000"),
                List.of(new AssetRatioResponse(
                        AssetRatioResponse.Type.STOCK, new BigDecimal("1.00000000"))),
                new ResultVersionResponse("financial-v1", "policy-v1", "issue-v1"));
        return new ExecutionResultResponse(7L, 70L, portfolio, result, List.of());
    }
}
