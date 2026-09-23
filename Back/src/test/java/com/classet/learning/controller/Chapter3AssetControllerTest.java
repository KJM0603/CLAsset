package com.classet.learning.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationEntryPoint;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.security.JwtTokenProvider;
import com.classet.global.security.SecurityConfig;
import com.classet.learning.dto.Chapter3AssetQuery;
import com.classet.learning.dto.Chapter3AssetResponse;
import com.classet.learning.exception.LearningErrorCode;
import com.classet.learning.service.Chapter3AssetQueryService;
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
@WebMvcTest(Chapter3AssetController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        GlobalExceptionHandler.class
})
class Chapter3AssetControllerTest {

    private static final String PATH = "/api/learning/chapters/3/scenarios/SCENARIO_01/assets";

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private Chapter3AssetQueryService chapter3AssetQueryService;

    @MockitoBean
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void authenticatedEtfQueryReturnsContractAndPreservesLeadingZero() throws Exception {
        authenticate();
        when(chapter3AssetQueryService.findAssets(
                "SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .thenReturn(List.of(
                        new Chapter3AssetResponse("069500", "KODEX 200", "국내 시장지수", null),
                        new Chapter3AssetResponse("102110", "TIGER 200", "국내 시장지수", null)));

        mvc.perform(get(PATH)
                        .param("type", "ETF")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        [{"code":"069500","name":"KODEX 200"},
                         {"code":"102110","name":"TIGER 200"}]
                        """));
    }

    @Test
    void authenticatedStockQueryReturnsStockResultWithoutDateParameters() throws Exception {
        authenticate();
        when(chapter3AssetQueryService.findAssets(
                "SCENARIO_01", new Chapter3AssetQuery("STOCK")))
                .thenReturn(List.of(new Chapter3AssetResponse("005930", "삼성전자", "IT", "반도체와반도체장비")));

        mvc.perform(get(PATH)
                        .param("type", "STOCK")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].code").value("005930"))
                .andExpect(jsonPath("$[0].name").value("삼성전자"));
    }

    @Test
    void noAvailableAssetReturnsOkWithEmptyArray() throws Exception {
        authenticate();
        when(chapter3AssetQueryService.findAssets("SCENARIO_01", new Chapter3AssetQuery("ETF")))
                .thenReturn(List.of());

        mvc.perform(get(PATH)
                        .param("type", "ETF")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isOk())
                .andExpect(content().json("[]"));
    }

    @Test
    void missingOrUnsupportedTypeReturnsExactInvalidRequest() throws Exception {
        authenticate();
        when(chapter3AssetQueryService.findAssets(any(), any()))
                .thenThrow(new BusinessException(LearningErrorCode.INVALID_SCENARIO_ASSET_TYPE));

        mvc.perform(get(PATH).header("Authorization", "Bearer valid-token"))
                .andExpect(status().isBadRequest())
                .andExpect(content().json("""
                        {"status":400,"code":"INVALID_REQUEST",
                         "message":"type은 ETF 또는 STOCK이어야 합니다."}
                        """));
        mvc.perform(get(PATH)
                        .param("type", "BOND")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get(PATH)
                        .param("type", "etf")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void unknownScenarioReturnsLearningScenarioNotFound() throws Exception {
        authenticate();
        when(chapter3AssetQueryService.findAssets("UNKNOWN", new Chapter3AssetQuery("ETF")))
                .thenThrow(new BusinessException(LearningErrorCode.LEARNING_SCENARIO_NOT_FOUND));

        mvc.perform(get("/api/learning/chapters/3/scenarios/UNKNOWN/assets")
                        .param("type", "ETF")
                        .header("Authorization", "Bearer valid-token"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.code").value("LEARNING_SCENARIO_NOT_FOUND"));
    }

    @Test
    void unauthenticatedRequestIsRejectedBeforeService() throws Exception {
        mvc.perform(get(PATH).param("type", "ETF"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        verify(chapter3AssetQueryService, never()).findAssets(any(), any());
    }

    private void authenticate() {
        when(jwtTokenProvider.getUserId("valid-token")).thenReturn(7L);
    }
}
