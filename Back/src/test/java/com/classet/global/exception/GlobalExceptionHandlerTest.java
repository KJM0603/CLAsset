package com.classet.global.exception;

import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.global.config.CorsProperties;
import com.classet.global.config.WebConfig;
import jakarta.servlet.RequestDispatcher;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@WebMvcTest(controllers = {GlobalExceptionHandlerTest.ProbeController.class, ApiErrorController.class})
@AutoConfigureMockMvc(addFilters = false)
@Import({GlobalExceptionHandler.class, WebConfig.class, GlobalExceptionHandlerTest.ProbeController.class})
@EnableConfigurationProperties(CorsProperties.class)
class GlobalExceptionHandlerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void invalidBodyReturnsV4ErrorWithoutRejectedValue() throws Exception {
        mvc.perform(post("/api/probe").contentType(MediaType.APPLICATION_JSON).content("{\"amount\":-1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value(containsString("amount")))
                .andExpect(jsonPath("$.details").doesNotExist());
    }

    @Test
    void malformedJsonReturns400InsteadOf500() throws Exception {
        mvc.perform(post("/api/probe").contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
    }

    @Test
    void unacceptableResponseTypeStillReturnsJsonErrorEnvelope() throws Exception {
        mvc.perform(get("/api/probe")
                        .param("amount", "10000")
                        .accept(MediaType.TEXT_HTML))
                .andExpect(status().isNotAcceptable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(content().json("""
                        {"status":406,"code":"NOT_ACCEPTABLE","message":"지원하지 않는 응답 형식입니다."}
                        """));
    }

    @Test
    void missingAndMalformedQueryReturn400() throws Exception {
        mvc.perform(get("/api/probe"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));
        mvc.perform(get("/api/probe").param("amount", "invalid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void domainExceptionPreservesStatusAndCode() throws Exception {
        mvc.perform(get("/api/probe/conflict"))
                .andExpect(status().isConflict())
                .andExpect(content().json("""
                        {"status":409,"code":"PORTFOLIO_ALREADY_SAVED","message":"이미 저장된 포트폴리오입니다."}
                        """));
    }

    @Test
    void internalFailureDoesNotExposeExceptionMessage() throws Exception {
        mvc.perform(get("/api/probe/failure"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_SERVER_ERROR"))
                .andExpect(content().string(not(containsString("internal-only-detail"))));
    }

    @Test
    void unknownPathAndUnsupportedMethodPreserveHttpSemantics() throws Exception {
        mvc.perform(get("/api/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
        mvc.perform(put("/api/probe"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().string("Allow", containsString("GET")))
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
    }

    @Test
    void servletErrorsUseSameEnvelope() throws Exception {
        mvc.perform(get("/error").requestAttr(RequestDispatcher.ERROR_STATUS_CODE, 404))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void localFrontendMaySendAuthorizationButUnknownOriginIsRejected() throws Exception {
        mvc.perform(options("/api/probe")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "authorization,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
        mvc.perform(options("/api/probe")
                        .header("Origin", "https://untrusted.example")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    @Test
    void successResponseIsNotWrapped() throws Exception {
        mvc.perform(post("/api/probe").contentType(MediaType.APPLICATION_JSON).content("{\"amount\":10000}"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"amount\":10000}"))
                .andExpect(jsonPath("$.data").doesNotExist());
    }

    @RestController
    static class ProbeController {
        @PostMapping("/api/probe")
        AmountRequest post(@Valid @RequestBody AmountRequest request) {
            return request;
        }

        @GetMapping("/api/probe")
        Map<String, Long> get(@RequestParam long amount) {
            return Map.of("amount", amount);
        }

        @GetMapping("/api/probe/conflict")
        void conflict() {
            throw new BusinessException(new ErrorCode() {
                public HttpStatus status() { return HttpStatus.CONFLICT; }
                public String code() { return "PORTFOLIO_ALREADY_SAVED"; }
                public String message() { return "이미 저장된 포트폴리오입니다."; }
            });
        }

        @GetMapping("/api/probe/failure")
        void failure() {
            throw new IllegalStateException("internal-only-detail");
        }
    }

    record AmountRequest(@Positive long amount) {
    }
}
