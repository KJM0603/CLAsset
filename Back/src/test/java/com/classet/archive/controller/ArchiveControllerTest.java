package com.classet.archive.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.archive.dto.ArchiveDeleteResponse;
import com.classet.archive.dto.ArchiveDetailResponse;
import com.classet.archive.dto.ArchiveListResponse;
import com.classet.archive.dto.ArchiveLoadResponse;
import com.classet.archive.service.ArchiveService;
import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.rehearsal.dto.PortfolioAssetResponse;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.result.dto.AssetRatioResponse;
import com.classet.result.dto.ResultDetailResponse;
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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(ArchiveController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class ArchiveControllerTest {

    private static final Long USER_ID = 42L;

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private ArchiveService archiveService;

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
    void GET_list는_JWT_userId와_목록_응답을_사용한다() throws Exception {
        ArchiveListResponse response = new ArchiveListResponse(List.of(
                new ArchiveListResponse.Portfolio(
                        7L, "안정형 전략",
                        LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                        10_000_000L,
                        List.of(new AssetRatioResponse(
                                AssetRatioResponse.Type.STOCK, new BigDecimal("0.40000000"))),
                        new BigDecimal("0.32000000"), new BigDecimal("-0.18600000"))));
        when(archiveService.list(USER_ID)).thenReturn(response);

        mvc.perform(get("/api/archive/list"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.portfolios[0].portfolioId").value(7))
                .andExpect(jsonPath("$.portfolios[0].assetRatios[0].type").value("STOCK"));

        verify(archiveService).list(USER_ID);
    }

    @Test
    void GET_load는_정확한_경로와_JWT_userId를_사용한다() throws Exception {
        when(archiveService.load(7L, USER_ID)).thenReturn(loadResponse());

        mvc.perform(get("/api/archive/load").param("portfolioId", "7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.portfolioId").value(7))
                .andExpect(jsonPath("$.assets[0].code").value("069500"));

        verify(archiveService).load(7L, USER_ID);
    }

    @Test
    void GET_detail은_저장_설정과_Result를_반환한다() throws Exception {
        ArchiveDetailResponse response = new ArchiveDetailResponse(
                loadResponse(),
                new ResultDetailResponse(
                        70L,
                        LocalDate.of(2020, 1, 2), LocalDate.of(2024, 12, 30),
                        13_200_000L, new BigDecimal("0.32000000"), new BigDecimal("-0.18600000"),
                        List.of(), new ResultVersionResponse("financial-v1", "policy-v1", "issue-v1")),
                List.of());
        when(archiveService.detail(7L, USER_ID)).thenReturn(response);

        mvc.perform(get("/api/archive/detail").param("portfolioId", "7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.portfolio.portfolioId").value(7))
                .andExpect(jsonPath("$.result.resultId").value(70))
                .andExpect(jsonPath("$.result.versions.issueDataVersion").value("issue-v1"));

        verify(archiveService).detail(7L, USER_ID);
    }

    @Test
    void PUT_delete는_물리삭제_없이_isSaved_false를_반환한다() throws Exception {
        when(archiveService.delete(7L, USER_ID)).thenReturn(new ArchiveDeleteResponse(7L, false));

        mvc.perform(put("/api/archive/delete").param("portfolioId", "7"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"portfolioId\":7,\"isSaved\":false}"));

        verify(archiveService).delete(7L, USER_ID);
    }

    @Test
    void portfolioId가_누락되거나_Long이_아니면_400_INVALID_REQUEST다() throws Exception {
        mvc.perform(get("/api/archive/load"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/archive/detail").param("portfolioId", "invalid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(put("/api/archive/delete"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verifyNoInteractions(archiveService);
    }

    @Test
    void Portfolio_오류는_명세의_404_403_409로_반환한다() throws Exception {
        when(archiveService.load(404L, USER_ID))
                .thenThrow(new BusinessException(PortfolioErrorCode.PORTFOLIO_NOT_FOUND));
        when(archiveService.detail(403L, USER_ID))
                .thenThrow(new BusinessException(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));
        when(archiveService.delete(409L, USER_ID))
                .thenThrow(new BusinessException(PortfolioErrorCode.PORTFOLIO_ALREADY_REMOVED));

        mvc.perform(get("/api/archive/load").param("portfolioId", "404"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("PORTFOLIO_NOT_FOUND"));
        mvc.perform(get("/api/archive/detail").param("portfolioId", "403"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("PORTFOLIO_ACCESS_DENIED"));
        mvc.perform(put("/api/archive/delete").param("portfolioId", "409"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PORTFOLIO_NOT_SAVED"));
    }

    private static ArchiveLoadResponse loadResponse() {
        return new ArchiveLoadResponse(
                7L, "안정형 전략", 10_000_000L,
                LocalDate.of(2020, 1, 1), LocalDate.of(2025, 1, 1),
                List.of(new PortfolioAssetResponse(
                        PortfolioAssetResponse.Type.ETF, "069500", "KODEX 200", 10_000_000L)));
    }
}
