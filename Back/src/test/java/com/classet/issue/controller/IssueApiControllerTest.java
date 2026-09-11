package com.classet.issue.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.issue.dto.IssueDetailResponse;
import com.classet.issue.dto.IssueVerificationResponse;
import com.classet.issue.exception.IssueErrorCode;
import com.classet.issue.service.IssueDetailService;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(IssueController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class IssueApiControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean IssueDetailService service;
    @MockitoBean JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void detailUsesRequestedVersionAndReturnsPublicFields() throws Exception {
        when(service.get(9L, "issues-v1")).thenReturn(new IssueDetailResponse(
                "issues-v1", 9L, "금리 발표", "MONETARY_POLICY",
                LocalDate.of(2020, 2, 1), LocalDate.of(2020, 2, 1), "DAILY",
                List.of("확인 사실"), List.of("INTEREST_RATE"), List.of(), List.of("BOND"),
                List.of(), List.of(), new IssueVerificationResponse("v2.8", true)));

        mvc.perform(get("/api/issues/9").param("issueDataVersion", "issues-v1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.issueDataVersion").value("issues-v1"))
                .andExpect(jsonPath("$.issueId").value(9))
                .andExpect(jsonPath("$.confirmedFacts[0]").value("확인 사실"))
                .andExpect(jsonPath("$.verification.semanticReviewPassed").value(true));
        verify(service).get(9L, "issues-v1");
    }

    @Test
    void missingIssueHasSpecified404Code() throws Exception {
        when(service.get(99L, "issues-v1")).thenThrow(new BusinessException(IssueErrorCode.ISSUE_NOT_FOUND));
        mvc.perform(get("/api/issues/99").param("issueDataVersion", "issues-v1"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ISSUE_NOT_FOUND"));
    }
}
