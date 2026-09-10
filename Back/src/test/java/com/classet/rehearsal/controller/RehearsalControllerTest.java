package com.classet.rehearsal.controller;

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
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.rehearsal.dto.AssetQueryRequest;
import com.classet.rehearsal.dto.AssetResponse;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import com.classet.rehearsal.service.AssetQueryService;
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
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void 종목_조회는_명세_예시_형태의_배열을_반환한다() throws Exception {
        when(assetQueryService.findSelectable(new AssetQueryRequest(AssetQueryRequest.Type.ETF, LocalDate.of(2018, 1, 1))))
                .thenReturn(List.of(new AssetResponse("069500", "KODEX 200"), new AssetResponse("102110", "TIGER 200")));

        mvc.perform(get("/api/rehearsal/asset").param("type", "ETF").param("startDate", "2018-01-01"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        [{"code":"069500","name":"KODEX 200"},{"code":"102110","name":"TIGER 200"}]
                        """));
    }

    @Test
    void 조건에_맞는_종목이_없으면_200과_빈_배열이다() throws Exception {
        when(assetQueryService.findSelectable(any())).thenReturn(List.of());

        mvc.perform(get("/api/rehearsal/asset").param("type", "STOCK").param("startDate", "2015-03-02"))
                .andExpect(status().isOk())
                .andExpect(content().json("[]"));
    }

    @Test
    void startDate_누락이나_잘못된_유형은_서비스를_거치지_않고_400_INVALID_REQUEST다() throws Exception {
        mvc.perform(get("/api/rehearsal/asset").param("type", "ETF"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/rehearsal/asset").param("type", "BOND").param("startDate", "2018-01-01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/rehearsal/asset").param("type", "ETF").param("startDate", "2018/01/01"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verify(assetQueryService, never()).findSelectable(any());
    }

    @Test
    void 지원_기간_밖_시작일은_400_INVALID_REQUEST_본문으로_내려간다() throws Exception {
        when(assetQueryService.findSelectable(any()))
                .thenThrow(new BusinessException(RehearsalErrorCode.START_DATE_OUT_OF_SUPPORT));

        mvc.perform(get("/api/rehearsal/asset").param("type", "ETF").param("startDate", "2010-01-01"))
                .andExpect(status().isBadRequest())
                .andExpect(content().json("""
                        {"status":400,"code":"INVALID_REQUEST","message":"startDate가 지원 기간을 벗어났습니다."}
                        """));
    }
}
