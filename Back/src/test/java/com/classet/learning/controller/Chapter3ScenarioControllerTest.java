package com.classet.learning.controller;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.learning.dto.Chapter3ScenarioResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.AllocationRulesResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.EconomicIssueResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.InvestmentPeriodResponse;
import com.classet.learning.dto.Chapter3ScenarioResponse.InvestmentPolicyResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.Chapter3ScenarioService;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@ActiveProfiles("test")
@WebMvcTest(Chapter3ScenarioController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class Chapter3ScenarioControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private Chapter3ScenarioService chapter3ScenarioService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedRequestReturnsScenarioContract() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(chapter3ScenarioService.getScenario("SCENARIO_01")).thenReturn(response());

        mvc.perform(get("/api/learning/chapters/3/scenarios/SCENARIO_01")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scenarioId").value("SCENARIO_01"))
                .andExpect(jsonPath("$.decisionDate").value("2020-02-18"))
                .andExpect(jsonPath("$.decisionPoint").value("MARKET_CLOSE"))
                .andExpect(jsonPath("$.investmentPeriod.startDate").value("2020-02-19"))
                .andExpect(jsonPath("$.investmentPeriod.endDate").value("2020-03-23"))
                .andExpect(jsonPath("$.totalAmount").value(10_000_000))
                .andExpect(jsonPath("$.economicIssues[0].title").value("국제적 감염병 비상사태 선언"))
                .andExpect(jsonPath("$.investmentPolicy.investmentMethod").value("LUMP_SUM"))
                .andExpect(jsonPath("$.investmentPolicy.holdingMethod").value("BUY_AND_HOLD"))
                .andExpect(jsonPath("$.investmentPolicy.rebalancing").value(false))
                .andExpect(jsonPath("$.allocationRules.amountUnit").value(10_000))
                .andExpect(jsonPath("$.allocationRules.maximumSecurityCount").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.articleUrl").doesNotExist())
                .andExpect(jsonPath("$.source").doesNotExist())
                .andExpect(jsonPath("$.publisher").doesNotExist())
                .andExpect(jsonPath("$.comparisonResults").doesNotExist())
                .andExpect(jsonPath("$.comparisonStrategies").doesNotExist());

        verify(chapter3ScenarioService).getScenario("SCENARIO_01");
    }

    @Test
    void unknownScenarioReturnsLearningScenarioNotFound() throws Exception {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
        when(chapter3ScenarioService.getScenario("UNKNOWN"))
                .thenThrow(new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND));

        mvc.perform(get("/api/learning/chapters/3/scenarios/UNKNOWN")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.code").value("LEARNING_SCENARIO_NOT_FOUND"));
    }

    @Test
    void unauthenticatedRequestIsRejectedBeforeService() throws Exception {
        mvc.perform(get("/api/learning/chapters/3/scenarios/SCENARIO_01"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(chapter3ScenarioService, never()).getScenario("SCENARIO_01");
    }

    private Chapter3ScenarioResponse response() {
        return new Chapter3ScenarioResponse(
                "SCENARIO_01",
                "코로나 시대, 네 번의 선택",
                LocalDate.of(2020, 2, 18),
                "MARKET_CLOSE",
                "2020년 2월 18일 장 마감",
                new InvestmentPeriodResponse(
                        LocalDate.of(2020, 2, 19),
                        LocalDate.of(2020, 3, 23)),
                10_000_000L,
                "KRW",
                List.of("주식 변동성", "ETF와 단일종목", "분산", "최대 낙폭"),
                "introduction",
                List.of(new EconomicIssueResponse("국제적 감염병 비상사태 선언", "description")),
                List.of("주식시장 가격 변동 확대"),
                new InvestmentPolicyResponse(
                        "LUMP_SUM",
                        "시작일 일시 투자",
                        "BUY_AND_HOLD",
                        "매수 후 보유",
                        false,
                        List.of("ETF", "STOCK", "BOND", "GOLD", "CASH")),
                new AllocationRulesResponse(
                        10_000L,
                        10_000L,
                        null,
                        false,
                        false,
                        10_000_000L));
    }
}
