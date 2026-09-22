package com.classet.rehearsal.dto;

import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.config.CorsProperties;
import com.classet.global.exception.BusinessException;
import com.classet.global.exception.GlobalExceptionHandler;
import com.classet.global.exception.ErrorCode;
import com.classet.rehearsal.exception.PortfolioErrorCode;
import com.classet.rehearsal.exception.RehearsalErrorCode;
import com.classet.rehearsal.service.BacktestRequestValidator;
import com.classet.result.dto.SavePortfolioRequest;
import com.classet.result.exception.ResultErrorCode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@EnableConfigurationProperties(CorsProperties.class)
@WebMvcTest(controllers = RehearsalRequestContractTest.ContractProbeController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import({GlobalExceptionHandler.class, BacktestRequestValidator.class,
        RehearsalRequestContractTest.ContractProbeController.class})
class RehearsalRequestContractTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void acceptsTheV4RequestAndPreservesStringCodes() throws Exception {
        mvc.perform(post("/api/contract-probe/backtest")
                        .contentType(MediaType.APPLICATION_JSON).content(fixture("backtest-request")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.etf[0].code").value("069500"))
                .andExpect(jsonPath("$.stocks[0].code").value("005930"))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @Test
    void rebalancingDefaultsToNoneWhenOmittedAndAcceptsDocumentedValues() throws Exception {
        mvc.perform(post("/api/contract-probe/backtest")
                        .contentType(MediaType.APPLICATION_JSON).content(fixture("backtest-request")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rebalancing").value("NONE"));

        ObjectNode request = (ObjectNode) objectMapper.readTree(fixture("backtest-request"));
        request.put("rebalancing", "QUARTERLY");
        mvc.perform(post("/api/contract-probe/backtest")
                        .contentType(MediaType.APPLICATION_JSON).content(request.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rebalancing").value("QUARTERLY"));
    }

    @ParameterizedTest(name = "{0}/{1} = {2}")
    @MethodSource("invalidBacktestFields")
    void invalidRequestReturns400WithoutSilentlyCoercingValues(
            String parent, String field, String literal) throws Exception {
        ObjectNode request = (ObjectNode) objectMapper.readTree(fixture("backtest-request"));
        ObjectNode target = (ObjectNode) request.at(parent);
        if ("<missing>".equals(literal)) {
            target.remove(field);
        } else {
            target.set(field, objectMapper.readTree(literal));
        }
        mvc.perform(post("/api/contract-probe/backtest")
                        .contentType(MediaType.APPLICATION_JSON).content(request.toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").isString())
                .andExpect(jsonPath("$.details").doesNotExist());
    }

    static Stream<Arguments> invalidBacktestFields() {
        return Stream.of(
                Arguments.of("", "totalAmount", "<missing>"),
                Arguments.of("", "totalAmount", "null"),
                Arguments.of("", "totalAmount", "0"),
                Arguments.of("", "totalAmount", "-1"),
                Arguments.of("", "totalAmount", "10000000.5"),
                Arguments.of("", "totalAmount", "\"10000000\""),
                Arguments.of("", "totalAmount", "9223372036854775808"),
                Arguments.of("", "totalAmount", "10000001"),
                Arguments.of("", "startDate", "<missing>"),
                Arguments.of("", "startDate", "null"),
                Arguments.of("", "startDate", "\"2020-02-30\""),
                Arguments.of("", "startDate", "\"2020-1-1\""),
                Arguments.of("", "startDate", "[2020,1,1]"),
                Arguments.of("", "startDate", "\"2020-01-01T00:00:00\""),
                Arguments.of("", "startDate", "\"2026-01-01\""),
                Arguments.of("", "endDate", "null"),
                Arguments.of("", "etf", "<missing>"),
                Arguments.of("", "etf", "null"),
                Arguments.of("", "etf", "[null]"),
                Arguments.of("", "stocks", "null"),
                Arguments.of("", "stocks", "[null]"),
                Arguments.of("", "bondAmount", "<missing>"),
                Arguments.of("", "bondAmount", "-1"),
                Arguments.of("", "goldAmount", "null"),
                Arguments.of("", "goldAmount", "2000000.7"),
                Arguments.of("", "cashAmount", "true"),
                Arguments.of("", "rebalancing", "\"WEEKLY\""),
                Arguments.of("", "rebalancing", "\"quarterly\""),
                Arguments.of("", "rebalancing", "3"),
                Arguments.of("/etf/0", "code", "69500"),
                Arguments.of("/etf/0", "code", "null"),
                Arguments.of("/etf/0", "code", "\"  \""),
                Arguments.of("/stocks/0", "code", "5930"),
                Arguments.of("/etf/0", "amount", "<missing>"),
                Arguments.of("/stocks/0", "amount", "-1"),
                Arguments.of("/etf/0", "amount", "2000000.25"),
                Arguments.of("/stocks/0", "amount", "\"2000000\"")
        );
    }

    @Test
    void emptyAssetArraysAreAllowedForAnAllCashRequest() throws Exception {
        mvc.perform(post("/api/contract-probe/backtest").contentType(MediaType.APPLICATION_JSON).content("""
                        {"totalAmount":1,"startDate":"2020-01-01","endDate":"2020-01-01",
                         "etf":[],"stocks":[],"bondAmount":0,"goldAmount":0,"cashAmount":1}
                        """))
                .andExpect(status().isOk());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "{", "null"})
    void emptyOrMalformedBodyReturns400(String body) throws Exception {
        mvc.perform(post("/api/contract-probe/backtest").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void amountOverflowUsesTheSame400Contract() throws Exception {
        mvc.perform(post("/api/contract-probe/backtest").contentType(MediaType.APPLICATION_JSON).content("""
                        {"totalAmount":9223372036854775807,"startDate":"2020-01-01","endDate":"2025-01-01",
                         "etf":[{"code":"069500","amount":1}],"stocks":[],
                         "bondAmount":0,"goldAmount":0,"cashAmount":9223372036854775807}
                        """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{}", "{\"portfolioId\":1}", "{\"portfolioId\":null,\"title\":\"전략\"}",
            "{\"portfolioId\":1,\"title\":null}", "{\"portfolioId\":1,\"title\":\"   \"}",
            "{\"portfolioId\":1.5,\"title\":\"전략\"}", "{\"portfolioId\":1,\"title\":123}"
    })
    void saveRequestRequiresAnIdAndNonblankStringTitle(String body) throws Exception {
        mvc.perform(put("/api/contract-probe/save").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void acceptsSaveRequestWithoutTrimmingTitleOrAddingANameLimit() throws Exception {
        mvc.perform(put("/api/contract-probe/save").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"portfolioId\":1,\"title\":\"  안정형 전략  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("  안정형 전략  "));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "", "?type=ETF", "?startDate=2020-01-01&endDate=2021-01-01",
            "?type=ETF&endDate=2021-01-01", "?type=ETF&startDate=2020-01-01",
            "?type=BOND&startDate=2020-01-01&endDate=2021-01-01",
            "?type=etf&startDate=2020-01-01&endDate=2021-01-01",
            "?type=ETF&startDate=2020-02-30&endDate=2021-01-01",
            "?type=ETF&startDate=wrong&endDate=2021-01-01",
            "?type=ETF&startDate=2020-01-01&endDate=2021-02-30",
            "?type=ETF&startDate=2020-01-01&endDate=wrong"
    })
    void assetQueryValidatesRequiredFieldsAndTypes(String query) throws Exception {
        mvc.perform(get("/api/contract-probe/asset" + query))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"ETF", "STOCK"})
    void assetQueryAcceptsBothTypesAndAllowsAnEmptyList(String type) throws Exception {
        mvc.perform(get("/api/contract-probe/asset")
                        .param("type", type)
                        .param("startDate", "2020-02-29")
                        .param("endDate", "2021-02-28"))
                .andExpect(status().isOk())
                .andExpect(content().json("[]"));
    }

    @ParameterizedTest
    @MethodSource("domainErrors")
    void domainErrorsUseTheExistingV4Envelope(String domain, ErrorCode error) throws Exception {
        mvc.perform(get("/api/contract-probe/error")
                        .param("domain", domain).param("name", ((Enum<?>) error).name()))
                .andExpect(status().is(error.status().value()))
                .andExpect(jsonPath("$.status").value(error.status().value()))
                .andExpect(jsonPath("$.code").value(error.code()))
                .andExpect(jsonPath("$.message").value(error.message()))
                .andExpect(jsonPath("$.details").doesNotExist());
    }

    static Stream<Arguments> domainErrors() {
        return Stream.of(
                Arrays.stream(RehearsalErrorCode.values()).map(e -> Arguments.of("rehearsal", e)),
                Arrays.stream(PortfolioErrorCode.values()).map(e -> Arguments.of("portfolio", e)),
                Arrays.stream(ResultErrorCode.values()).map(e -> Arguments.of("result", e))
        ).flatMap(stream -> stream);
    }

    private String fixture(String name) throws Exception {
        return new ClassPathResource("fixtures/" + name + ".json")
                .getContentAsString(StandardCharsets.UTF_8);
    }

    /** DTO/HTTP 계약 검증 전용. 실제 API나 인증 우회 엔드포인트로 배포되지 않는다. */
    @RestController
    static class ContractProbeController {
        private final BacktestRequestValidator validator;

        ContractProbeController(BacktestRequestValidator validator) {
            this.validator = validator;
        }

        @PostMapping("/api/contract-probe/backtest")
        BacktestRequest backtest(@Valid @RequestBody BacktestRequest request) {
            validator.validate(request);
            return request;
        }

        @PutMapping("/api/contract-probe/save")
        SavePortfolioRequest save(@Valid @RequestBody SavePortfolioRequest request) {
            return request;
        }

        @GetMapping("/api/contract-probe/asset")
        List<AssetResponse> assets(@Valid @ModelAttribute AssetQueryRequest query) {
            return List.of();
        }

        @GetMapping("/api/contract-probe/error")
        void error(@RequestParam String domain, @RequestParam String name) {
            throw new BusinessException(switch (domain) {
                case "rehearsal" -> RehearsalErrorCode.valueOf(name);
                case "portfolio" -> PortfolioErrorCode.valueOf(name);
                case "result" -> ResultErrorCode.valueOf(name);
                default -> throw new IllegalArgumentException("Unknown test domain");
            });
        }
    }
}
