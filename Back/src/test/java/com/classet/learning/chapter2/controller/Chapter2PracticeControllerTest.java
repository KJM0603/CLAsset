package com.classet.learning.chapter2.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.engine.api.AssetClass;
import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.learning.chapter2.dto.Chapter2Allocation;
import com.classet.learning.chapter2.dto.Chapter2ComparisonType;
import com.classet.learning.chapter2.dto.Chapter2PracticeRequest;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.AssetPerformance;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Contribution;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.InfluencePath;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Plan;
import com.classet.learning.chapter2.dto.Chapter2PracticeResponse.Situation;
import com.classet.learning.chapter2.dto.Chapter2SituationResponse;
import com.classet.learning.chapter2.exception.Chapter2ErrorCode;
import com.classet.learning.chapter2.service.Chapter2PracticeService;
import java.math.BigDecimal;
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

/** HTTP 계약: 상황 목록 200, 계산 200 JSON 형태, 바인딩·상황·합계 400 의 공통 오류 본문. 필터는 끄고 서비스는 목으로 둔다. */
@ActiveProfiles("test")
@WebMvcTest(Chapter2PracticeController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class Chapter2PracticeControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private Chapter2PracticeService practiceService;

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
    void 상황_목록은_200과_코드_제목_조건_영향경로_배열이다() throws Exception {
        when(practiceService.situations()).thenReturn(List.of(
                new Chapter2SituationResponse(1, "RATE_UP", "금리가 오른 시장",
                        List.of("시장금리가 이전보다 높은 수준에 있습니다"),
                        List.of(new InfluencePath("높은 시장금리", "예적금 및 채권 수요 자금 증가"))),
                new Chapter2SituationResponse(2, "SLOWDOWN", "경기가 식는 시장", List.of("기업 이익 전망이 나빠지고 있습니다"),
                        List.of(new InfluencePath("이익 전망 악화", "투자와 고용 감소")))));

        mvc.perform(get("/api/learning/chapters/2/situations"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        [{"stage":1,"code":"RATE_UP","title":"금리가 오른 시장",
                          "conditions":["시장금리가 이전보다 높은 수준에 있습니다"],
                          "influencePaths":[{"condition":"높은 시장금리","path":"예적금 및 채권 수요 자금 증가"}]},
                         {"stage":2,"code":"SLOWDOWN","title":"경기가 식는 시장",
                          "conditions":["기업 이익 전망이 나빠지고 있습니다"],
                          "influencePaths":[{"condition":"이익 전망 악화","path":"투자와 고용 감소"}]}]
                        """));
    }

    @Test
    void 계산_성공은_200과_내_배분_더하기_비교_유형_넷이다() throws Exception {
        when(practiceService.calculate(new Chapter2PracticeRequest("RATE_UP", Chapter2Allocation.of(40, 30, 10, 20))))
                .thenReturn(sampleResponse());

        mvc.perform(post("/api/learning/chapters/2/allocation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"situation":"RATE_UP","allocation":{"stock":40,"bond":30,"gold":10,"cash":20}}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.situation.stage").value(1))
                .andExpect(jsonPath("$.situation.code").value("RATE_UP"))
                .andExpect(jsonPath("$.situation.title").value("금리가 오른 시장"))
                .andExpect(jsonPath("$.situation.conditions.length()").value(2))
                .andExpect(jsonPath("$.situation.influencePaths[0].condition").value("높은 시장금리"))
                .andExpect(jsonPath("$.modelVersion").value("chapter2-concept.v3"))
                .andExpect(jsonPath("$.baseValue").value(100))
                .andExpect(jsonPath("$.plans.length()").value(5))
                .andExpect(jsonPath("$.plans[0].comparisonType").value("MINE"))
                .andExpect(jsonPath("$.plans[0].name").value("내 배분"))
                .andExpect(jsonPath("$.plans[0].allocation.stock").value(40))
                .andExpect(jsonPath("$.plans[0].endValue").value(96.70))
                .andExpect(jsonPath("$.plans[0].returnRate").value(-0.033))
                .andExpect(jsonPath("$.plans[0].maxDrawdown").value(-0.078))
                .andExpect(jsonPath("$.plans[0].assets[0].type").value("STOCK"))
                .andExpect(jsonPath("$.plans[0].assets[0].chainId").value(4))
                .andExpect(jsonPath("$.plans[0].assets[0].chain").value("주식 사슬"))
                .andExpect(jsonPath("$.plans[0].topContribution.type").value("CASH"))
                .andExpect(jsonPath("$.plans[0].worstContribution.type").value("STOCK"))
                .andExpect(jsonPath("$.plans[1].comparisonType").value("CONSERVATIVE"))
                .andExpect(jsonPath("$.plans[1].name").value("안정추구형"))
                .andExpect(jsonPath("$.plans[1].allocation.bond").value(50))
                .andExpect(jsonPath("$.plans[2].comparisonType").value("MODERATE"))
                .andExpect(jsonPath("$.plans[3].comparisonType").value("GROWTH"))
                .andExpect(jsonPath("$.plans[4].comparisonType").value("AGGRESSIVE"))
                .andExpect(jsonPath("$.plans[4].name").value("공격투자형"))
                .andExpect(jsonPath("$.plans[4].topContribution").doesNotExist())
                .andExpect(jsonPath("$.plans[0].key").doesNotExist())
                .andExpect(jsonPath("$.condition").doesNotExist())
                .andExpect(jsonPath("$.period").doesNotExist());
    }

    @Test
    void 상황이_빠지거나_비중이_빠지면_400_INVALID_REQUEST이고_서비스를_부르지_않는다() throws Exception {
        mvc.perform(post("/api/learning/chapters/2/allocation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"allocation":{"stock":40,"bond":30,"gold":10,"cash":20}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mvc.perform(post("/api/learning/chapters/2/allocation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"situation":"RATE_UP","allocation":{"stock":40,"bond":30,"gold":10}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verify(practiceService, never()).calculate(any());
    }

    @Test
    void 비중이_100을_넘거나_소수면_400이다() throws Exception {
        mvc.perform(post("/api/learning/chapters/2/allocation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"situation":"RATE_UP","allocation":{"stock":140,"bond":-30,"gold":10,"cash":20}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        mvc.perform(post("/api/learning/chapters/2/allocation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"situation":"RATE_UP","allocation":{"stock":40.5,"bond":29.5,"gold":10,"cash":20}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

        verify(practiceService, never()).calculate(any());
    }

    @Test
    void 서비스_오류는_공통_형식으로_돌려준다() throws Exception {
        when(practiceService.calculate(any()))
                .thenThrow(new BusinessException(Chapter2ErrorCode.UNKNOWN_SITUATION));

        mvc.perform(post("/api/learning/chapters/2/allocation")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"situation":"BOOM","allocation":{"stock":40,"bond":30,"gold":10,"cash":20}}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(content().json("""
                        {"status":400,"code":"INVALID_REQUEST","message":"지원하지 않는 학습 상황입니다."}
                        """));
    }

    private static Chapter2PracticeResponse sampleResponse() {
        List<AssetPerformance> assets = List.of(
                new AssetPerformance(AssetClass.STOCK, bd("0.4"), bd("-0.08"), bd("-0.032"), bd("-0.15"), bd("-0.06"), 4, "주식 사슬"),
                new AssetPerformance(AssetClass.BOND, bd("0.3"), bd("-0.02"), bd("-0.006"), bd("-0.04"), bd("-0.012"), 3, "채권 사슬"),
                new AssetPerformance(AssetClass.GOLD, bd("0.1"), bd("-0.01"), bd("-0.001"), bd("-0.06"), bd("-0.006"), 5, "금 사슬"),
                new AssetPerformance(AssetClass.CASH, bd("0.2"), bd("0.03"), bd("0.006"), bd("0"), bd("0"), 1, "현금 사슬"));
        Plan mine = plan(Chapter2ComparisonType.MINE, Chapter2Allocation.of(40, 30, 10, 20), "96.70", "-0.033", "-0.078",
                assets, new Contribution(AssetClass.CASH, bd("0.006"), 1));
        Plan conservative = plan(Chapter2ComparisonType.CONSERVATIVE, Chapter2ComparisonType.CONSERVATIVE.allocation(),
                "99.00", "-0.01", "-0.041", assets, new Contribution(AssetClass.CASH, bd("0.009"), 1));
        Plan moderate = plan(Chapter2ComparisonType.MODERATE, Chapter2ComparisonType.MODERATE.allocation(),
                "97.30", "-0.027", "-0.067", assets, new Contribution(AssetClass.CASH, bd("0.006"), 1));
        Plan growth = plan(Chapter2ComparisonType.GROWTH, Chapter2ComparisonType.GROWTH.allocation(),
                "95.60", "-0.044", "-0.093", assets, new Contribution(AssetClass.CASH, bd("0.003"), 1));
        // 공격투자형은 플러스 기여가 있어도 이 표본에서는 top 을 비워 null 직렬화를 확인한다.
        Plan aggressive = plan(Chapter2ComparisonType.AGGRESSIVE, Chapter2ComparisonType.AGGRESSIVE.allocation(),
                "94.10", "-0.059", "-0.116", assets, null);
        return new Chapter2PracticeResponse(
                new Situation(1, "RATE_UP", "금리가 오른 시장",
                        List.of("시장금리가 이전보다 높은 수준에 있습니다", "주식시장의 가격 변동이 커진 상태입니다"),
                        List.of(new InfluencePath("높은 시장금리", "예적금 및 채권 수요 자금 증가"))),
                "chapter2-concept.v3",
                100,
                List.of(mine, conservative, moderate, growth, aggressive));
    }

    private static Plan plan(Chapter2ComparisonType type, Chapter2Allocation allocation, String endValue,
                             String returnRate, String maxDrawdown, List<AssetPerformance> assets, Contribution top) {
        return new Plan(type, type.label(), allocation, bd(endValue), bd(returnRate), bd(maxDrawdown),
                assets, top, new Contribution(AssetClass.STOCK, bd("-0.032"), 4));
    }

    private static BigDecimal bd(String value) {
        return new BigDecimal(value);
    }
}
