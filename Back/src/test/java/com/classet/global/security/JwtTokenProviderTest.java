package com.classet.global.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import org.junit.jupiter.api.Test;

class JwtTokenProviderTest {

    private static final String SECRET = "test-jwt-secret-value-with-at-least-32-bytes";
    private static final long ACCESS_SECONDS = 1800L;

    private final JwtTokenProvider jwtTokenProvider =
            new JwtTokenProvider(new JwtProperties(SECRET, ACCESS_SECONDS));

    @Test
    void usesInfraDefaultWhenAccessSecondsIsEmpty() {
        JwtProperties properties = new JwtProperties(SECRET, null);

        assertThat(properties.getAccessSeconds()).isEqualTo(1800L);
    }

    @Test
    void createsAccessTokenWithUserIdSubject() {
        String accessToken = jwtTokenProvider.createAccessToken(1L);

        assertThat(accessToken).isNotBlank();
        assertThat(accessToken.split("\\.")).hasSize(3);
        assertThat(jwtTokenProvider.getUserId(accessToken)).isEqualTo(1L);
    }

    @Test
    void rejectsTokenSignedWithDifferentSecret() {
        String token = createToken("1", Instant.now().plusSeconds(60),
                "different-jwt-secret-with-at-least-32-bytes");

        assertThatThrownBy(() -> jwtTokenProvider.getUserId(token))
                .isInstanceOf(io.jsonwebtoken.JwtException.class);
    }

    @Test
    void rejectsExpiredToken() {
        String token = createToken("1", Instant.now().minusSeconds(1), SECRET);

        assertThatThrownBy(() -> jwtTokenProvider.getUserId(token))
                .isInstanceOf(io.jsonwebtoken.ExpiredJwtException.class);
    }

    @Test
    void rejectsInvalidUserIdSubject() {
        String token = createToken("not-a-number", Instant.now().plusSeconds(60), SECRET);

        assertThatThrownBy(() -> jwtTokenProvider.getUserId(token))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private String createToken(String subject, Instant expiration, String secret) {
        return Jwts.builder()
                .subject(subject)
                .expiration(Date.from(expiration))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }
}
