package com.classet.auth.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.classet.auth.entity.User;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class JwtTokenProviderTest {

    private final JwtTokenProvider jwtTokenProvider = new JwtTokenProvider();

    @Test
    void createsAccessToken() {
        User user = new User("user@example.com", "사용자", "encoded-password");
        ReflectionTestUtils.setField(user, "id", 1L);

        String accessToken = jwtTokenProvider.createAccessToken(user);

        assertThat(accessToken).isNotBlank();
        assertThat(accessToken.split("\\.")).hasSize(3);
    }
}
