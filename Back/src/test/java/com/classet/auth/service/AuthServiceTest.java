package com.classet.auth.service;

import com.classet.auth.AuthErrorCode;
import com.classet.auth.AuthException;
import com.classet.auth.dto.AuthResponse;
import com.classet.auth.dto.LoginRequest;
import com.classet.auth.dto.SignupRequest;
import com.classet.auth.entity.User;
import com.classet.auth.repository.UserRepository;
import com.classet.global.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtTokenProvider jwtTokenProvider;

    private AuthService authService;

    @BeforeEach
    void setUp() {
        authService = new AuthService(userRepository, passwordEncoder, jwtTokenProvider);
    }

    @Test
    void signupEncryptsPasswordAndReturnsAccessToken() {
        SignupRequest request = new SignupRequest("user@example.com", "사용자", "password");
        when(userRepository.existsByEmail(request.getEmail())).thenReturn(false);
        when(passwordEncoder.encode(request.getPassword())).thenReturn("encoded-password");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "id", 1L);
            return saved;
        });
        when(jwtTokenProvider.createAccessToken(1L)).thenReturn("access-token");

        AuthResponse response = authService.signup(request);

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(userCaptor.capture());
        assertThat(userCaptor.getValue().getPassword())
                .isEqualTo("encoded-password")
                .isNotEqualTo(request.getPassword());
        assertThat(response.getUserId()).isEqualTo(1L);
        assertThat(response.getNickname()).isEqualTo("사용자");
        assertThat(response.getAccessToken()).isEqualTo("access-token");
    }

    @Test
    void duplicateEmailDoesNotSaveAnotherUser() {
        SignupRequest request = new SignupRequest("user@example.com", "사용자", "password");
        when(userRepository.existsByEmail(request.getEmail())).thenReturn(true);

        assertThatThrownBy(() -> authService.signup(request))
                .isInstanceOf(AuthException.class)
                .satisfies(exception -> assertThat(((AuthException) exception).getErrorCode())
                        .isEqualTo(AuthErrorCode.EMAIL_ALREADY_EXISTS));
        verify(userRepository, never()).save(any(User.class));
        verify(passwordEncoder, never()).encode(any());
    }

    @Test
    void loginReturnsAccessTokenWhenPasswordMatches() {
        User user = persistedUser();
        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("password", "encoded-password")).thenReturn(true);
        when(jwtTokenProvider.createAccessToken(1L)).thenReturn("access-token");

        AuthResponse response = authService.login(new LoginRequest("user@example.com", "password"));

        assertThat(response.getUserId()).isEqualTo(1L);
        assertThat(response.getNickname()).isEqualTo("사용자");
        assertThat(response.getAccessToken()).isEqualTo("access-token");
    }

    @Test
    void successfulLoginUpdatesLastLoginAt() {
        User user = persistedUser();
        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("password", "encoded-password")).thenReturn(true);
        Instant beforeLogin = Instant.now();

        authService.login(new LoginRequest("user@example.com", "password"));

        assertThat(user.getLastLoginAt())
                .isNotNull()
                .isAfterOrEqualTo(beforeLogin);
    }

    @Test
    void unknownEmailAndWrongPasswordUseSameError() {
        when(userRepository.findByEmail("unknown@example.com")).thenReturn(Optional.empty());
        User user = persistedUser();
        when(userRepository.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("wrong-password", "encoded-password")).thenReturn(false);

        assertInvalidCredentials(() -> authService.login(
                new LoginRequest("unknown@example.com", "password")));
        assertInvalidCredentials(() -> authService.login(
                new LoginRequest("user@example.com", "wrong-password")));
        verify(jwtTokenProvider, never()).createAccessToken(any());
    }

    private User persistedUser() {
        User user = new User("user@example.com", "사용자", "encoded-password");
        ReflectionTestUtils.setField(user, "id", 1L);
        return user;
    }

    private void assertInvalidCredentials(Runnable action) {
        assertThatThrownBy(action::run)
                .isInstanceOf(AuthException.class)
                .satisfies(exception -> assertThat(((AuthException) exception).getErrorCode())
                        .isEqualTo(AuthErrorCode.INVALID_CREDENTIALS));
    }
}
