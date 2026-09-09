package com.classet.auth.controller;

import com.classet.auth.AuthErrorCode;
import com.classet.auth.AuthException;
import com.classet.auth.dto.AuthResponse;
import com.classet.auth.dto.LoginRequest;
import com.classet.auth.dto.SignupRequest;
import com.classet.global.security.JwtAuthenticationFilter;
import com.classet.auth.service.AuthService;
import com.classet.global.config.CorsProperties;
import com.classet.global.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@WebMvcTest(AuthController.class)
@AutoConfigureMockMvc(addFilters = false)
@Import(GlobalExceptionHandler.class)
@EnableConfigurationProperties(CorsProperties.class)
class AuthControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private JwtAuthenticationFilter jwtAuthenticationFilter;

    @Test
    void signupReturnsAuthResponse() throws Exception {
        when(authService.signup(any(SignupRequest.class)))
                .thenReturn(authResponse());

        mvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(signupJson("user@example.com", "사용자", "password")))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"userId":1,"nickname":"사용자","accessToken":"access-token"}
                        """));
    }

    @Test
    void signupRejectsMalformedEmail() throws Exception {
        expectInvalidSignup(signupJson("invalid-email", "사용자", "password"), "email");
    }

    @Test
    void signupRejectsOneCharacterNickname() throws Exception {
        expectInvalidSignup(signupJson("user@example.com", "가", "password"), "nickname");
    }

    @Test
    void signupRejectsElevenCharacterNickname() throws Exception {
        expectInvalidSignup(signupJson("user@example.com", "12345678901", "password"), "nickname");
    }

    @Test
    void signupRejectsSevenCharacterPassword() throws Exception {
        expectInvalidSignup(signupJson("user@example.com", "사용자", "1234567"), "password");
    }

    @Test
    void duplicateEmailReturnsConflict() throws Exception {
        when(authService.signup(any(SignupRequest.class)))
                .thenThrow(new AuthException(AuthErrorCode.EMAIL_ALREADY_EXISTS));

        mvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(signupJson("user@example.com", "사용자", "password")))
                .andExpect(status().isConflict())
                .andExpect(content().json("""
                        {"status":409,"code":"AUTH_EMAIL_ALREADY_EXISTS",
                         "message":"이미 사용 중인 이메일입니다."}
                        """));
    }

    @Test
    void loginReturnsAuthResponse() throws Exception {
        when(authService.login(any(LoginRequest.class)))
                .thenReturn(authResponse());

        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson("user@example.com", "password")))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"userId":1,"nickname":"사용자","accessToken":"access-token"}
                        """));
    }

    @Test
    void unknownEmailAndWrongPasswordReturnSameUnauthorizedResponse() throws Exception {
        when(authService.login(any(LoginRequest.class)))
                .thenThrow(new AuthException(AuthErrorCode.INVALID_CREDENTIALS));

        String expected = """
                {"status":401,"code":"AUTH_INVALID_CREDENTIALS",
                 "message":"이메일 또는 비밀번호가 올바르지 않습니다."}
                """;
        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson("unknown@example.com", "password")))
                .andExpect(status().isUnauthorized())
                .andExpect(content().json(expected));
        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginJson("user@example.com", "wrong-password")))
                .andExpect(status().isUnauthorized())
                .andExpect(content().json(expected));
    }

    private void expectInvalidSignup(String content, String field) throws Exception {
        mvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(content))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_REQUEST"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString(field)));
        verify(authService, never()).signup(any());
    }

    private String signupJson(String email, String nickname, String password) {
        return """
                {"email":"%s","nickname":"%s","password":"%s"}
                """.formatted(email, nickname, password);
    }

    private String loginJson(String email, String password) {
        return """
                {"email":"%s","password":"%s"}
                """.formatted(email, password);
    }

    private AuthResponse authResponse() {
        return AuthResponse.builder()
                .userId(1L)
                .nickname("사용자")
                .accessToken("access-token")
                .build();
    }
}
