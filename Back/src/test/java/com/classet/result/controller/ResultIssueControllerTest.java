package com.classet.result.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.result.dto.ResultIntervalResponse;
import com.classet.result.dto.ResultIssuesResponse;
import com.classet.result.service.ResultIssueService;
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
@WebMvcTest(ResultIssueController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class ResultIssueControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean ResultIssueService service;
    @MockitoBean JwtAuthenticationFilter jwtAuthenticationFilter;

    @BeforeEach
    void authenticate() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(7L, null, List.of()));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void returnsCoverageContractAndPassesAuthenticatedUser() throws Exception {
        ResultIssuesResponse response = new ResultIssuesResponse(1L, 11L, "issues-v1",
                ResultIssuesResponse.DataStatus.AVAILABLE, ResultIssuesResponse.MatchMode.DATE_OVERLAP,
                "DATE_OVERLAP_V1", 3,
                new ResultIssuesResponse.CoverageResponse(LocalDate.of(2020, 1, 1),
                        LocalDate.of(2020, 12, 31), false, "안내"),
                List.of(new ResultIssuesResponse.IntervalIssuesResponse(21L,
                        List.of(ResultIntervalResponse.Type.MDD), LocalDate.of(2020, 2, 1),
                        LocalDate.of(2020, 2, 10), ResultIssuesResponse.CoverageStatus.COVERED, List.of())));
        when(service.get(7L, 1L)).thenReturn(response);

        mvc.perform(get("/api/result/issues").param("portfolioId", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dataStatus").value("AVAILABLE"))
                .andExpect(jsonPath("$.matchingPolicyVersion").value("DATE_OVERLAP_V1"))
                .andExpect(jsonPath("$.coverage.startDate").value("2020-01-01"))
                .andExpect(jsonPath("$.intervals[0].coverageStatus").value("COVERED"));
        verify(service).get(7L, 1L);
    }

    @Test
    void missingPortfolioIdIsInvalidRequest() throws Exception {
        mvc.perform(get("/api/result/issues"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }
}
