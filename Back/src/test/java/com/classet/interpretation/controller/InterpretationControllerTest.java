package com.classet.interpretation.controller;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.interpretation.dto.ResultInterpretationResponse;
import com.classet.interpretation.service.InterpretationService;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.result.dto.ResultVersionResponse;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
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
@WebMvcTest(InterpretationController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class InterpretationControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean InterpretationService service;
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
    void returnsInterpretationForTheAuthenticatedUser() throws Exception {
        when(service.interpret(1L, 7L)).thenReturn(response());

        mvc.perform(get("/api/result/interpretation").param("portfolioId", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ruleVersion").value("interp-rules.v1"))
                .andExpect(jsonPath("$.overview.scopeId").value("P"))
                .andExpect(jsonPath("$.overview.intervalId").isEmpty())
                .andExpect(jsonPath("$.overview.facts[0].text").value("전체 기간 수익률은 {{P.RETURN}}예요."))
                .andExpect(jsonPath("$.overview.facts[0].unit").value("RATE"))
                .andExpect(jsonPath("$.eventConceptLinks.INTEREST_RATE[0]").value("C.RATE_BOND_PRICE"))
                .andExpect(jsonPath("$.capabilities.tutorAvailable").value(false));
        verify(service).interpret(1L, 7L);
    }

    @Test
    void missingPortfolioIdIsInvalidRequest() throws Exception {
        mvc.perform(get("/api/result/interpretation"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void ownershipErrorsKeepTheirCodes() throws Exception {
        when(service.interpret(9L, 7L)).thenThrow(new BusinessException(PortfolioErrorCode.PORTFOLIO_ACCESS_DENIED));

        mvc.perform(get("/api/result/interpretation").param("portfolioId", "9"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("PORTFOLIO_ACCESS_DENIED"));
    }

    private static ResultInterpretationResponse response() {
        ResultInterpretationResponse.Fact returnFact = new ResultInterpretationResponse.Fact("P.RETURN",
                ResultInterpretationResponse.FactKind.PORTFOLIO_RETURN, null, new BigDecimal("0.108"),
                ResultInterpretationResponse.FactUnit.RATE, "전체 기간 수익률은 {{P.RETURN}}예요.");
        ResultInterpretationResponse.Scope overview = new ResultInterpretationResponse.Scope("P", null, List.of(),
                LocalDate.of(2023, 12, 1), LocalDate.of(2024, 12, 30), "P.RETURN", List.of(returnFact),
                List.of(), List.of(), new ResultInterpretationResponse.Question("Q.EXPECTATION", "질문", List.of()),
                List.of("과거 결과는 미래를 예측하거나 보장하지 않아요."));
        return new ResultInterpretationResponse(1L, 11L, "interp-rules.v1", "concept-catalog.v1",
                new ResultVersionResponse("krx-test.v1", "calc-policy-v1.1", null), overview, List.of(),
                List.of(), List.of(), Map.of("INTEREST_RATE", List.of("C.RATE_BOND_PRICE")),
                new ResultInterpretationResponse.Capabilities(false));
    }
}
