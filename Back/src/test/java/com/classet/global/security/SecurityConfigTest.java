package com.classet.global.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.classet.global.config.CorsProperties;
import com.classet.global.config.OpenApiConfig;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.jsonwebtoken.JwtBuilder;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@ActiveProfiles("test")
@WebMvcTest(SecurityConfigTest.ProbeController.class)
@EnableConfigurationProperties(CorsProperties.class)
@Import({
        SecurityConfig.class,
        JwtAuthenticationFilter.class,
        JwtAuthenticationEntryPoint.class,
        JwtTokenProvider.class,
        SecurityConfigTest.ProbeController.class
})
class SecurityConfigTest {

    private static final String SECRET = "test-jwt-secret-value-with-at-least-32-bytes";
    private static final String DIFFERENT_SECRET =
            "different-jwt-secret-with-at-least-32-bytes";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @Test
    void allowsAuthAndTestApisWithoutToken() throws Exception {
        mvc.perform(post("/api/auth/login"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/test/content"))
                .andExpect(status().isOk());
    }

    @Test
    void rejectsProtectedApiWithoutTokenUsingCommonErrorResponse() throws Exception {
        mvc.perform(get("/api/protected"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("인증이 필요합니다."));
    }

    @Test
    void exposesUserIdPrincipalForValidToken() throws Exception {
        String accessToken = jwtTokenProvider.createAccessToken(7L);

        mvc.perform(get("/api/protected")
                        .header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isOk())
                .andExpect(content().string("7"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidJwtTokens")
    void rejectsInvalidJwtUsingSameUnauthorizedResponse(String caseName, String token)
            throws Exception {
        mvc.perform(get("/api/protected")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"))
                .andExpect(jsonPath("$.message").value("인증이 필요합니다."));
    }

    @Test
    void rejectsInvalidAuthorizationFormatUsingSameUnauthorizedResponse() throws Exception {
        mvc.perform(get("/api/protected")
                        .header("Authorization", "Basic token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
    }

    private static Stream<Arguments> invalidJwtTokens() {
        Instant future = Instant.now().plusSeconds(300);
        return Stream.of(
                Arguments.of("malformed JWT", "malformed-token"),
                Arguments.of("expired JWT", createToken("1", Instant.now().minusSeconds(1), SECRET)),
                Arguments.of("invalid signature", createToken("1", future, DIFFERENT_SECRET)),
                Arguments.of("missing subject", createToken(null, future, SECRET)),
                Arguments.of("non-numeric subject", createToken("not-a-number", future, SECRET)),
                Arguments.of("zero subject", createToken("0", future, SECRET)),
                Arguments.of("negative subject", createToken("-1", future, SECRET)));
    }

    private static String createToken(String subject, Instant expiration, String secret) {
        JwtBuilder builder = Jwts.builder().expiration(Date.from(expiration));
        if (subject != null) {
            builder.subject(subject);
        }
        return builder
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }

    @RestController
    static class ProbeController {

        @PostMapping("/api/auth/login")
        void login() {
        }

        @GetMapping("/api/test/content")
        void testContent() {
        }

        @GetMapping("/api/protected")
        @SecurityRequirement(name = OpenApiConfig.BEARER_AUTH_SCHEME)
        String protectedApi(@AuthenticationPrincipal Long userId) {
            return String.valueOf(userId);
        }
    }
}
